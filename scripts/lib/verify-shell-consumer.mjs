import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

/** Exercise the installed archive, including portable verification at module import. */
export async function verifyShellConsumer(consumer) {
  const fixture = join(consumer, 'shell-proof.mjs');
  const output = execFileSync(process.execPath, ['--input-type=module', '-e', `
    import {generateKeyPairSync, sign} from 'node:crypto';
    import {artifactHash, artifactSigningBytes, revisionSigningBytes, sha256} from '@openpane/shell';
    const releaseKey = generateKeyPairSync('ed25519'), selectionKey = generateKeyPairSync('ed25519');
    const publicHex = key => key.export({type:'spki',format:'der'}).subarray(-32).toString('hex');
    const bytes = new Uint8Array([101,120,112,111,114,116,32,100,101,102,97,117,108,116,32,49]);
    const artifact = {version:1, entry:'app.js', assets:[{path:'app.js',mime:'text/javascript',bytes:bytes.length,sha256:sha256(bytes)}],libraryPinDigest:'a'.repeat(64),bridgeAbi:1};
    const release = {artifact,artifactHash:artifactHash(artifact),signature:sign(null,artifactSigningBytes(artifact),releaseKey.privateKey).toString('hex')};
    const revision = {version:1,installationId:'installation',profileId:'profile',recoveryEpoch:3,sequence:0,shellArtifactHash:release.artifactHash,experienceHash:null,contractVersions:{core:1,shell:1,bridge:1},signature:'0'.repeat(128)};
    revision.signature = sign(null,revisionSigningBytes(revision),selectionKey.privateKey).toString('hex');
    console.log(JSON.stringify({release,revision,bytes:[...bytes],releasePublicKey:publicHex(releaseKey.publicKey),selectionPublicKey:publicHex(selectionKey.publicKey)}));
  `], { cwd: consumer, encoding: 'utf8' });
  const packet = JSON.parse(output);
  writeFileSync(fixture, `import { createTrustedLoader } from '@openpane/shell';
    globalThis.shellProof = packet => {
      const loader = createTrustedLoader({...packet,installationId:'installation',profileId:'profile',parseExperienceBundle(){throw new Error('unused')}});
      const resource = {path:'app.js',mime:'text/javascript',kind:'file',redirected:false,bytes:Uint8Array.from(packet.bytes)};
      const result = loader.executable(packet.revision,packet.release,[resource]);
      let refused = false;
      try { loader.executable({...packet.revision,sequence:1},packet.release,[resource]); } catch { refused = true; }
      return {size:result.assets.size,refused,cryptoAbsent:globalThis.crypto===undefined,workerAbsent:navigator.serviceWorker===undefined};
    };`);
  const bundle = await build({ entryPoints: [fixture], bundle: true, format: 'iife', platform: 'browser', write: false });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'serviceWorker', { value: undefined, configurable: true });
    });
    await page.goto('about:blank');
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    assert.deepEqual(await page.evaluate(packet => globalThis.shellProof(packet), packet), { size: 1, refused: true, cryptoAbsent: true, workerAbsent: true });
  } finally { await browser.close(); }
}
