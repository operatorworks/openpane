import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createSqliteShellStore } from '@openpane/shell-server/sqlite';
import { serviceFixture } from '../support/shell-server.mjs';
import { experienceBundle } from '../application/experience-test-support.mjs';
async function fixture(t) {
 const dir=await mkdtemp(join(tmpdir(),'round3-storage-')), path=join(dir,'ui.sqlite');
 const f=await serviceFixture({}, {storeFactory:a=>createSqliteShellStore(path,a)});
 t.after(async()=>{await f.close();await rm(dir,{recursive:true,force:true});});
 return {f,path};
}
test('content enumeration uses the independent key even when JSON aliases a kept row',async t=>{
 const {f,path}=await fixture(t), older=experienceBundle({id:'older'}), newer=experienceBundle({id:'newer'});
 let now=1000;f.options.clock.now=()=>now++;
 for(const [i,bundle] of [older,newer].entries()) await f.service.select({identity:f.identity(),expectedSequence:i,candidate:f.candidate(bundle)});
 await f.service.restoreBuiltin({identity:{...f.identity(),operationId:'recovery:1:12345678-1234-4234-8234-123456789abc'},expectedSequence:2,expectedBuiltinRecoveryGeneration:1});
 const db=new DatabaseSync(path), row=JSON.parse(db.prepare('SELECT value FROM shell_content WHERE id=?').get(older.digest).value);
 row.hash=newer.digest;db.prepare('UPDATE shell_content SET value=? WHERE id=?').run(JSON.stringify(row),older.digest);db.close();
 const result=await f.service.prune({identity:f.identity(),keep:1});
 assert.ok(!result.removed.includes(newer.digest));assert.ok(result.removed.includes(older.digest));
});
test('large valid content bytes decode without recursive validation',async t=>{
 const {f,path}=await fixture(t), db=new DatabaseSync(path), hash='e'.repeat(64), bytes=Buffer.alloc(6*1024*1024);
 db.prepare('INSERT INTO shell_content VALUES(?,?,?,?)').run(JSON.stringify(['fixture','profile']),hash,JSON.stringify({hash,kind:'executable',bytes:{shellBytes:bytes.toString('base64')},dependencies:[],createdAt:1}),bytes.length);db.close();
 await f.options.admission.run(f.profile,()=>f.options.store.readSnapshot(f.profile,async tx=>assert.equal((await tx.content.get(hash)).bytes.length,bytes.length)));
});

test('prune preserves all candidates when a pinned root is missing', async t => {
 const {f}=await fixture(t), hash='d'.repeat(64), asset='c'.repeat(64);
 await f.options.admission.run(f.profile,()=>f.options.store.transaction(f.profile,async tx=>{
  await tx.content.putVerified({hash:asset,kind:'executable',bytes:new Uint8Array([1]),dependencies:[],createdAt:1});
  await tx.pins.put({owner:'missing-root',hash,kind:'cached',recoveryEpoch:1,generation:1,dependencies:[],seenAt:1000});
 }));
 const result=await f.service.prune({identity:f.identity(),keep:0});
 assert.deepEqual(result.removed,[]);
 await f.options.admission.run(f.profile,()=>f.options.store.readSnapshot(f.profile,async tx=>assert.ok(await tx.content.get(asset))));
});

test('prune admits both reserved operation rows at the ordinary operation bound', async t => {
 const {f}=await fixture(t);
 for(let i=0;i<4;i++) await f.service.refresh({identity:f.identity(),expectedSequence:0});
 await f.service.restoreBuiltin({identity:{...f.identity(),operationId:'recovery:1:12345678-1234-4234-8234-123456789abc'},expectedSequence:0,expectedBuiltinRecoveryGeneration:1});
 f.options.limits.operations=4;
 const {collectProtectedContent}=await import('../../packages/shell-server/dist/retention.js');
 await f.options.admission.run(f.profile,()=>f.options.store.transaction(f.profile,async tx=>{
  assert.equal((await tx.operations.list(1,10)).length,6);
  assert.equal((await collectProtectedContent(tx,await tx.profile.get(),f.options.builtin.shellArtifactHash,f.options)).complete,true);
 }));
 // Retiring an ordinary row leaves capacity for prune, while the bounded scan
 // must still include all ordinary rows plus both reserved rows.
 await assert.rejects(f.service.prune({identity:f.identity(),keep:0}), error=>error.reason==='limit');
 await f.options.admission.run(f.profile,()=>f.options.store.transaction(f.profile,async tx=>{
  const rows=await tx.operations.list(1,10);
  await tx.operations.remove(1,rows.find(row=>row.kind==='refresh').identity.operationId);
 }));
 await f.service.prune({identity:f.identity(),keep:0});
});

test('pin overflow fails closed before startup can release a truncated list', async t => {
 const f=await serviceFixture();t.after(()=>f.close());
 f.options.limits.pins=1;
 await f.options.admission.run(f.profile,()=>f.options.store.transaction(f.profile,async tx=>{
  for(let index=0;index<66;index++)await tx.pins.put({owner:`owner-${index}`,hash:f.options.builtin.shellArtifactHash,kind:'cached',recoveryEpoch:1,generation:1,dependencies:[],seenAt:1000});
 }));
 const before=structuredClone(f.state);
 await assert.rejects(f.restart(),error=>error.reason==='limit');
 assert.deepEqual(f.state,before);
});
