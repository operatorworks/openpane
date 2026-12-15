import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createSqliteShellStore } from '@openpane/shell-server/sqlite';
import { serviceFixture } from '../support/shell-server.mjs';
import { create } from '../a2ui/transport-fixture.mjs';
async function fixture(t) {
 const directory=await mkdtemp(join(tmpdir(),'storage-isolation-')), path=join(directory,'ui.sqlite');
 const f=await serviceFixture({}, {storeFactory:admitted=>createSqliteShellStore(path,admitted)});
 t.after(async()=>{await f.close();await rm(directory,{recursive:true,force:true});});
 return {f,path};
}
for(const damage of ['{invalid','null']) test(`publication damage ${damage} stays within its indexed scope`,async t=>{
 const {f,path}=await fixture(t), scopes=['broken','healthy'].map(conversationId=>({hostId:'fixture',conversationId}));
 for(const scope of scopes) await f.service.publishDisplay({identity:f.identity(),scope,expectedRevision:0,operations:[create()]});
 const db=new DatabaseSync(path);db.prepare('UPDATE shell_display_publications SET value=? WHERE id=?').run(damage,'1');db.close();
 await f.restart();
 const subscription=scope=>({identity:{...f.profile,recoveryEpoch:1},scope,subscriptionId:'sub',cursor:null});
 await assert.rejects(f.service.readDisplay(f.profile,1,subscription(scopes[0])));
 assert.equal((await f.service.readDisplay(f.profile,1,subscription(scopes[1]))).publications.length,1);
});
for(const damage of ['null','{"bytes":{"shellBytes":"AA=="}}']) test(`prune damaged unreferenced shape ${damage}`,async t=>{
 const {f,path}=await fixture(t), db=new DatabaseSync(path), hash='f'.repeat(64);
 db.prepare('INSERT INTO shell_content VALUES(?,?,?,?)').run(JSON.stringify(['fixture','profile']),hash,damage,damage.length);db.close();
 assert.deepEqual((await f.service.prune({identity:f.identity(),keep:0})).removed,[hash]);
});
