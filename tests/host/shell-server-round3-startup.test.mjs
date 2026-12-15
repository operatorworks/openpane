import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { generateKeyPairSync, sign, randomUUID } from 'node:crypto';
import { artifactHash, artifactSigningBytes, sha256 } from '@openpane/shell';
import { candidate } from '../support/shell-server.mjs';
import { experienceBundle } from '../application/experience-test-support.mjs';
import { openUiShell } from '../../apps/host/build/tsc/ui-shell.js';
async function fixture(t){
 const pair=generateKeyPairSync('ed25519'), key={publicKey:pair.publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('hex'),sign:b=>sign(null,b,pair.privateKey).toString('hex')};
 const build=(n,size=0)=>{const c=candidate(key), bytes=new TextEncoder().encode(`export default ${n};/*${'a'.repeat(size)}*/`);c.resources[0].bytes=bytes;c.release.artifact.assets[0].bytes=bytes.length;c.release.artifact.assets[0].sha256=sha256(bytes);c.shellArtifactHash=c.release.artifactHash=artifactHash(c.release.artifact);c.release.signature=key.sign(artifactSigningBytes(c.release.artifact));return c;};
 const directory=await mkdtemp(join(tmpdir(),'round3-startup-')), input={directory,installationId:'fixture',fixed:{candidate:build(1),releasePublicKey:key.publicKey},authorization:{async authorize(){},async actionActor(){return 'owner';}}};
 let shell=await openUiShell(input);t.after(async()=>{await shell.close();await rm(directory,{recursive:true,force:true});});
 return {directory,build,get shell(){return shell;},async reopen(c){await shell.close();shell=await openUiShell({...input,fixed:{...input.fixed,candidate:c}});return shell;},async mutate(run){await shell.close();const db=new DatabaseSync(join(directory,'ui.sqlite'));try{run(db);}finally{db.close();}}};
}
test('installed build reconciles at ordinary operation capacity',async t=>{
 const f=await fixture(t), profile=f.shell.profile;
 await f.mutate(db=>{const insert=db.prepare('INSERT INTO shell_operations VALUES(?,?,?,?)');db.exec('BEGIN');for(let i=0;i<4096;i++)insert.run(JSON.stringify([profile.installationId,profile.profileId]),`ordinary-${i}`,'{}',1);db.exec('COMMIT');});
 await f.reopen(f.build(2));assert.equal((await f.shell.service.context(profile)).revision.shellArtifactHash,f.build(2).shellArtifactHash);
});
test('installed build reconciliation preserves the durable fallback damage notice',async t=>{
 const f=await fixture(t), bundle=experienceBundle({id:'selected'}), c=f.build(1);
 await f.shell.service.select({identity:{...f.shell.profile,recoveryEpoch:1,operationId:`1:${randomUUID()}`},expectedSequence:0,candidate:{...c,experience:bundle,experienceHash:bundle.digest}});
 await f.mutate(db=>{const row=JSON.parse(db.prepare('SELECT value FROM shell_profiles').get().value);row.previousHealthy.experienceHash='f'.repeat(64);db.prepare('UPDATE shell_profiles SET value=?').run(JSON.stringify(row));});
 await f.reopen(f.build(2));const state=await f.shell.service.readUiState(f.shell.profile);assert.equal(state.context.revision.experienceHash,bundle.digest);assert.match(state.fault,/fallback/i);
});
test('repeated installed builds retire unreferenced executables within ordinary content capacity',async t=>{
 const f=await fixture(t);for(let i=2;i<=35;i++)await f.reopen(f.build(i,2*1024*1024));
 const db=new DatabaseSync(join(f.directory,'ui.sqlite'));try{assert.ok(db.prepare('SELECT count(*) AS n FROM shell_content').get().n<10);}finally{db.close();}
});
