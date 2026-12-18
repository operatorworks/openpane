import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createSqliteShellStore } from '@openpane/shell-server/sqlite';
import { serviceFixture } from '../support/shell-server.mjs';
import { create, update } from '../a2ui/transport-fixture.mjs';
async function fixture(t) {
 const dir=await mkdtemp(join(tmpdir(),'round3-storage-')), path=join(dir,'ui.sqlite');
 const f=await serviceFixture({}, {storeFactory:a=>createSqliteShellStore(path,a)});
 t.after(async()=>{await f.close();await rm(dir,{recursive:true,force:true});});
 return {f,path};
}
for(const table of ['publications','receipts']) test(`damaged ${table} remains scoped during reads and metadata operations`,async t=>{
 const {f,path}=await fixture(t), bad={hostId:'fixture',conversationId:'bad'}, good={hostId:'fixture',conversationId:'good'};
 for(const scope of [bad,good]) await f.service.publishDisplay({identity:f.identity(),scope,expectedRevision:0,operations:[create()]});
 const db=new DatabaseSync(path);db.prepare(`UPDATE shell_display_${table} SET value=? WHERE id=(SELECT id FROM shell_display_${table} ORDER BY rowid LIMIT 1)`).run('{invalid');db.close();
 await assert.rejects(f.service.latestDisplay(f.profile,bad,'survey'));
 await f.service.latestDisplay(f.profile,good,'survey');
 await f.service.publishDisplay({identity:f.identity(),scope:good,expectedRevision:1,operations:[update()]});
 await f.service.refresh({identity:f.identity(),expectedSequence:0});
 await f.service.prune({identity:f.identity(),keep:0});
 // Global compaction must still refuse damage rather than silently retire it.
 await assert.rejects(f.service.compact({profile:f.profile,expectedRecoveryEpoch:1,expectedRequestEpoch:1,abandonWaits:true}));
});
test('a valid but rolled-back surface pointer refuses reads and CAS',async t=>{
 const {f,path}=await fixture(t), scope={hostId:'fixture',conversationId:'pointer'};
 await f.service.publishDisplay({identity:f.identity(),scope,expectedRevision:0,operations:[create()]});
 await f.service.publishDisplay({identity:f.identity(),scope,expectedRevision:1,operations:[update()]});
 const db=new DatabaseSync(path), row=JSON.parse(db.prepare('SELECT value FROM shell_display_surfaces').get().value);row.sequence=1;db.prepare('UPDATE shell_display_surfaces SET value=?').run(JSON.stringify(row));db.close();
 await assert.rejects(f.service.latestDisplay(f.profile,scope,'survey'));
 await assert.rejects(f.service.publishDisplay({identity:f.identity(),scope,expectedRevision:1,operations:[update()]}));
});
