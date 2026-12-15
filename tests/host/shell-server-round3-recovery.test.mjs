import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createSqliteShellStore } from '@openpane/shell-server/sqlite';
import { serviceFixture } from '../support/shell-server.mjs';
async function fixture(t) {
 const dir=await mkdtemp(join(tmpdir(),'round3-storage-')), path=join(dir,'ui.sqlite');
 const f=await serviceFixture({}, {storeFactory:a=>createSqliteShellStore(path,a)});
 t.after(async()=>{await f.close();await rm(dir,{recursive:true,force:true});});
 return {f,path};
}
test('reserved builtin generations do not accumulate superseded pins',async t=>{
 const f=await serviceFixture();t.after(()=>f.close());Object.assign(f.options.limits,{pins:2,cohort:64});
 for(let generation=1;generation<=2;generation++){
  for(let i=0;i<40;i++) await f.service.present(f.presence(`${generation}-${i}`));
  const context=await f.service.context(f.profile);
  await f.service.restoreBuiltin({identity:{...f.identity(),operationId:`recovery:${generation}:12345678-1234-4234-8234-123456789abc`},expectedSequence:context.revision.sequence,expectedBuiltinRecoveryGeneration:generation});
  if(generation===1) await f.restart();
 }
 assert.ok([...f.state.values()][0].pins.size<=66);
 await f.service.prune({identity:f.identity(),keep:0});
});
test('prune remains available after reserved content headroom writes',async t=>{
 const f=await serviceFixture();t.after(()=>f.close());f.options.limits.contents=1;
 await f.options.admission.run(f.profile,()=>f.options.store.transaction(f.profile,tx=>tx.content.putVerified({hash:'d'.repeat(64),kind:'experience',bytes:new Uint8Array(),dependencies:[],createdAt:0})));
 assert.ok((await f.service.prune({identity:f.identity(),keep:0})).removed.includes('d'.repeat(64)));
});
test('startup rejects damaged persisted release signatures with a durable notice',async t=>{
 const f=await serviceFixture();t.after(()=>f.close());const s=[...f.state.values()][0];
 s.content.get(s.profile.context.revision.shellArtifactHash).release.signature='0'.repeat(128);
 await f.restart();assert.match((await f.service.readUiState(f.profile)).fault,/invalid|missing/i);
});
