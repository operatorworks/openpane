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
