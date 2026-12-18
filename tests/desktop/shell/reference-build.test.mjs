import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { SocketAddress } from 'node:net';
import { once } from 'node:events';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';
import { sha256, verifyShellRelease } from '@openpane/shell';
import { buildReferenceBrowser, checkReferenceBrowser, resolveReleaseKeyDirectory } from '../../../scripts/lib/build-reference-browser.mjs';
import { bundledPlan } from '../../../scripts/bundled-extensions.mjs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
test('real reference page fetches the signed closed module and inventory; check mode catches tampering', async t => {
  const scratch = await mkdtemp(join(tmpdir(), 'openpane-reference-'));
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const outDir = join(scratch, 'browser'), releaseKeyDirectory = join(scratch, 'keys');
  await buildReferenceBrowser({ plan: bundledPlan(root), outDir, releaseKeyDirectory });
  const release = await checkReferenceBrowser(outDir);
  const key = JSON.parse(await readFile(join(outDir, 'browser-shell/release-public.json'), 'utf8')).releasePublicKey;
  verifyShellRelease(release, key);
  const requests = new Map();
  const server = createServer(async (request, response) => {
    const path = request.url?.slice(1);
    if (path !== 'browser.html' && path !== 'index.html' && !release.artifact.assets.some(asset => path === 'browser-shell/' + asset.path)) return response.writeHead(404).end();
    const bytes = await readFile(join(outDir, path));
    const mime = release.artifact.assets.find(asset => path === 'browser-shell/' + asset.path)?.mime ?? 'text/html';
    requests.set(path, sha256(bytes));
    response.writeHead(200, { 'content-type': mime }); response.end(bytes);
  });
  let browser;
  try {
    server.listen(0, new SocketAddress({ family: 'ipv4' }).address); await once(server, 'listening');
    const address = server.address();
    const origin = `http://${address.address}:${address.port}`;
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await page.goto(origin + '/browser.html');
    await page.getByRole('heading', { name: 'A conversation that stays with you.' }).waitFor();
    for (const asset of release.artifact.assets) {
      const response = await page.request.get(origin + '/browser-shell/' + asset.path);
      assert.equal(response.status(), 200);
      assert.equal(sha256(await response.body()), asset.sha256);
    }
    assert.equal(requests.get('browser-shell/app.js'), release.artifact.assets.find(asset => asset.path === release.artifact.entry).sha256);
  } finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
  const privateBefore = sha256(await readFile(join(releaseKeyDirectory, 'release-private.pem')));
  await writeFile(join(outDir, 'browser-shell/app.js'), 'export default "tampered";');
  await assert.rejects(checkReferenceBrowser(outDir), /length mismatch|hash mismatch/);
  assert.equal(sha256(await readFile(join(releaseKeyDirectory, 'release-private.pem'))), privateBefore);
});
test('owner signing input refuses source/output overlap and permissive key storage', async t => {
  const scratch = await mkdtemp(join(tmpdir(), 'openpane-release-policy-'));
  t.after(() => rm(scratch, { recursive: true, force: true }));
  await chmod(scratch, 0o755);
  await assert.rejects(resolveReleaseKeyDirectory(scratch, join(scratch, 'output')), /owner-only/);
  await assert.rejects(resolveReleaseKeyDirectory(root, join(scratch, 'output')), /outside source/);
  await assert.rejects(resolveReleaseKeyDirectory(join(scratch, 'output/keys'), join(scratch, 'output')), /outside source and output/);
});
