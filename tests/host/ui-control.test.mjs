import { signedUiFixture } from '../support/signed-ui.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, readdir, rm, cp } from 'node:fs/promises';
import { join } from 'node:path';
import { fixture, root } from '../application/browser-support.mjs';
const cli = join(root, 'apps/host/dist/main.js');
async function command(entry, args) {
  const child = spawn(process.execPath, [entry, ...args], { stdio: 'pipe' }); let stdout = '', stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; }); child.stderr.on('data', chunk => { stderr += chunk; });
  const [code] = await once(child, 'close'); return { code, stdout, stderr };
}
test('bundled UI dispatch touches no data directory when no owner socket exists', async t => {
  const directory = await mkdtemp('/tmp/op-cli-'); t.after(() => rm(directory, { recursive: true, force: true }));
  const missing = join(directory, 'missing');
  const failed = await command(cli, ['ui', '--data-dir', missing, 'context']);
  assert.equal(failed.code, 1); assert.match(failed.stderr, /Host unavailable/);
  assert.deepEqual(await readdir(directory), []);
  const empty = join(directory, 'empty'); await mkdir(empty, { mode: 0o700 });
  assert.equal((await command(cli, ['ui', '--data-dir', empty, 'context'])).code, 1);
  assert.deepEqual(await readdir(empty), []);
});
test('installed UI chunks include runtime CSS validation without importing host startup', async t => {
  const host = await fixture(t);
  const directory = await mkdtemp('/tmp/op-installed-'); t.after(() => rm(directory, { recursive: true, force: true }));
  await cp(join(root, 'apps/host/dist'), join(directory, 'host'), { recursive: true });
  const installed = join(directory, 'host/main.js');
  const result = await command(installed, ['ui', '--data-dir', host.directory, 'context']);
  assert.equal(result.code, 0, result.stderr); const context = JSON.parse(result.stdout);
  assert.equal(context.hostId, host.hostId);
  const schema = await command(installed, ['ui', '--data-dir', host.directory, 'experience', 'schema']);
  assert.equal(schema.code, 0, schema.stderr); assert.equal(JSON.parse(schema.stdout).manifest.type, 'object');
  const targets = await command(installed, ['ui', '--data-dir', host.directory, 'targets']);
  assert.equal(targets.code, 0, targets.stderr); assert.ok(Array.isArray(JSON.parse(targets.stdout).items));
  const source = join(directory, 'source'); await mkdir(source);
  const { writeFile } = await import('node:fs/promises');
  const { sha256 } = await import('@openpane/shell');
  const css = '[data-openpane-part="button"] { color: #123456; }';
  await writeFile(join(source, 'style.css'), css);
  await writeFile(join(source, 'experience.json'), JSON.stringify({ schemaVersion: 2, id: 'installed', label: 'Installed CLI', theme: { density: 'comfortable', mode: 'system', light: {}, dark: {} },
    presentation: { home: { kind: 'stack', panes: ['conversations', 'conversation'] }, transcript: 'bubbles', navigation: 'rail', chats: 'inline', chatWindow: { width: 640, height: 720, titlebar: 'native', title: 'conversation' } },
    stylesheet: 'style.css', assets: [{ name: 'style.css', mimeType: 'text/css', bytes: Buffer.byteLength(css), sha256: sha256(css) }] }));
  const { randomUUID } = await import('node:crypto');
  const requestId = `${context.requestEpoch}:${randomUUID()}`;
  const args = ['ui', '--data-dir', host.directory, '--ui-context-json', JSON.stringify(context.context), 'experience', 'apply', '--directory', source, '--request-id', requestId, '--expected-revision', String(context.revision)];
  const applied = await command(installed, args);
  assert.equal(applied.code, 0, applied.stderr); assert.equal(JSON.parse(applied.stdout).outcome, 'selected-with-no-clients');
  assert.deepEqual(JSON.parse((await command(installed, args)).stdout), JSON.parse(applied.stdout));
  for (const op of ['status', 'wait']) {
    const read = await command(installed, ['ui', '--data-dir', host.directory, op, '--ui-context-json', JSON.stringify(context.context), '--request-id', requestId]);
    assert.equal(read.code, 0, read.stderr); assert.equal(JSON.parse(read.stdout).receipt.requestId, requestId);
  }
  const asset = await fetch(`${host.origin}/ui-assets/${JSON.parse(applied.stdout).receipt.digest}/style.css`);
  assert.equal(asset.status, 200); const assetBody = await asset.text(); assert.match(assetBody, /data-openpane-experience/);
  assert.equal(Number(asset.headers.get('content-length')), Buffer.byteLength(assetBody));
  const head = await fetch(asset.url, { method: 'HEAD' });
  assert.equal(head.status, 200); assert.equal(head.headers.get('content-length'), asset.headers.get('content-length')); assert.equal(await head.text(), '');
  const stale = await command(installed, [...args.slice(0, -3), `${context.requestEpoch}:${randomUUID()}`, '--expected-revision', '0']);
  assert.equal(stale.code, 1); assert.equal(JSON.parse(stale.stderr).code, 'stale-revision');
  const selectedContext = JSON.parse((await command(installed, ['ui', '--data-dir', host.directory, 'context'])).stdout);
  const conflict = await command(installed, ['ui', '--data-dir', host.directory, 'experience', 'refresh', '--ui-context-json', JSON.stringify(context.context), '--request-id', requestId, '--expected-revision', '0']);
  assert.equal(conflict.code, 1); assert.equal(JSON.parse(conflict.stderr).code, 'conflict');
  const refresh = await command(installed, ['ui', '--data-dir', host.directory, 'experience', 'refresh', '--ui-context-json', JSON.stringify(selectedContext.context), '--request-id', `${context.requestEpoch}:${randomUUID()}`, '--expected-revision', '1']);
  assert.equal(refresh.code, 0, refresh.stderr); assert.equal(JSON.parse(refresh.stdout).receipt.selectionRevision, 1);
  const restore = await command(installed, ['ui', '--data-dir', host.directory, 'experience', 'restore', '--ui-context-json', JSON.stringify(selectedContext.context), '--builtin', '--request-id', `recovery:${context.recoveryGeneration}:${randomUUID()}`, '--expected-revision', '1', '--expected-recovery-generation', String(context.recoveryGeneration)]);
  assert.equal(restore.code, 0, restore.stderr);
  const prune = await command(installed, ['ui', '--data-dir', host.directory, 'experience', 'prune', '--ui-context-json', JSON.stringify(JSON.parse((await command(installed, ['ui', '--data-dir', host.directory, 'context'])).stdout).context), '--request-id', `${context.requestEpoch}:${randomUUID()}`, '--keep', '0']);
  assert.equal(prune.code, 0, prune.stderr);
  const response = await fetch(`${host.origin}/api/ui/v1`, { method: 'POST', headers: { Origin: 'http://other', 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'context' }) });
  assert.equal(response.status, 400);
});

test('an unavailable UI socket leaves the conversation host and builtin recovery available', async t => {
  const { writeFile, readFile } = await import('node:fs/promises');
  const { startBrowserHost } = await import('../../apps/host/build/tsc/server.js');
  const directory = await mkdtemp('/tmp/op-ui-optional-'); let host;
  t.after(async () => { await host?.close(); await rm(directory, { recursive: true, force: true }); });
  await writeFile(join(directory, 'ui.sock'), 'preserve this regular file', { mode: 0o600 });
  host = await startBrowserHost({ directory, port: 0, hostArtifactDirectory: join(root, 'apps/host/dist'), hostSdkDirectory: join(root, 'apps/host/dist'), assetsDirectory: join(root, 'apps/desktop/web-dist-browser'), agentStartup: { kind: 'recorded' } });
  const api = async input => {
    const response = await fetch(`${host.origin}/api/v1`, { method: 'POST', headers: { Origin: host.origin, 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
    const result = await response.json(); assert.equal(result.ok, true, JSON.stringify(result)); return result.value;
  };
  const metadata = await api({ op: 'metadata' });
  const scope = { hostId: metadata.hostId, conversationId: 'ui-fallback-conversation' };
  await api({ op: 'create', scope, agentId: metadata.defaultAgentId });
  await api({ op: 'submit', command: { version: 1, scope, clientCommandId: 'ui-fallback-send', body: { kind: 'send', text: 'Conversation service remains usable.' } } });
  assert.equal(await readFile(join(directory, 'ui.sock'), 'utf8'), 'preserve this regular file');
  const response = await fetch(`${host.origin}/api/ui/v1`, { method: 'POST', headers: { Origin: host.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'context' }) });
  const result = await response.json(); assert.equal(result.ok, false); assert.match(result.error, /UI control socket unavailable/);
});


test('native relay rejects duplicate conversation or saved-view ownership',async()=>{
  const authority = signedUiFixture().snapshot({ selection: { revision: 0, deliveryGeneration: 0, selected: { kind: 'builtin' } } }).context;
  const {parseUiRequest}=await import('../../apps/host/build/tsc/ui-protocol.js');
  const main={role:'main',hostId:'host',profileId:'profile',brokerInstance:'broker',label:'main',documentIncarnation:'main-doc',viewId:'catalog'};
  const children=['a','b'].map(id=>({context:{...main,role:'chat',label:id,documentIncarnation:`doc-${id}`,viewId:`view-${id}`,scope:{hostId:'host',conversationId:id}},visible:true,presenceSequence:1}));
  assert.equal(parseUiRequest({op:'relay',authority,main,children,departed:[]}).children.length,2);
  for(const key of ['scope','viewId']){const duplicate=structuredClone(children);duplicate[1].context[key]=duplicate[0].context[key];assert.throws(()=>parseUiRequest({op:'relay',authority,main,children:duplicate,departed:[]}),/Duplicate relay child/);}
});


test('wait deadline bounds a final stalled status socket and returns its last pending receipt', { timeout: 5000 }, async t => {
  const { createServer } = await import('node:net'), { chmod } = await import('node:fs/promises');
  const directory = await mkdtemp('/tmp/op-wait-budget-'), sockets = new Set(); let polls = 0;
  const server = createServer(socket => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); socket.on('data', () => { if (++polls === 1) socket.end(JSON.stringify({ ok: true, value: { outcome: 'pending', receipt: { requestId: '1:wait-fixture' } } }) + '\n'); }); });
  await new Promise(resolve => server.listen(join(directory, 'ui.sock'), resolve)); await chmod(join(directory, 'ui.sock'), 0o600);
  t.after(async () => { for (const socket of sockets) socket.destroy(); await new Promise(resolve => server.close(resolve)); await rm(directory, { recursive: true, force: true }); });
  const authority = signedUiFixture().snapshot({ selection: { revision: 0, deliveryGeneration: 0, selected: { kind: 'builtin' } } }).context;
  const started = performance.now(), result = await command(cli, ['ui', '--data-dir', directory, 'wait', '--ui-context-json', JSON.stringify(authority), '--request-id', '1:wait-fixture', '--wait-ms', '1500']);
  assert.equal(result.code, 0, result.stderr); assert.ok(performance.now() - started < 3000); assert.ok(polls >= 2);
  assert.deepEqual(JSON.parse(result.stdout), { outcome: 'pending', receipt: { requestId: '1:wait-fixture' }, waitEnded: true });
});

test('packaged UI argument validation reports invalid-input refusal codes', async () => {
  for (const args of [[], ['--unknown'], ['--data-dir','/unreachable-fixture','display','list','--scope-json','not-json']]) {
    const result = await command(cli, ['ui', ...args]);
    assert.equal(result.code,1);
    assert.equal(JSON.parse(result.stderr).code,'invalid-input');
  }
});

test('zero-duration wait performs one ordinary status read before ending pending', async t => {
  const { startUiControl } = await import('../../apps/host/build/tsc/ui-control.js');
  const directory = await mkdtemp('/tmp/op-zero-wait-');
  const requests = [];
  const server = await startUiControl(join(directory, 'ui.sock'), async request => {
    requests.push(request);
    assert.equal(request.op, 'status');
    await new Promise(resolve => setTimeout(resolve, 40));
    return { outcome: 'pending' };
  });
  t.after(async () => { await server.close(); await rm(directory, { recursive: true, force: true }); });
  const authority = signedUiFixture().snapshot({ selection: { revision: 0, deliveryGeneration: 0, selected: { kind: 'builtin' } } }).context;
  const result = await command(cli, ['ui', '--data-dir', directory, 'wait', '--ui-context-json', JSON.stringify(authority), '--request-id', '1:11111111-1111-4111-8111-111111111111', '--wait-ms', '0']);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { outcome: 'pending', waitEnded: true });
  assert.equal(requests.length, 1);
});

test('installed CLI reconciles a committed apply after the socket loses its response', async t => {
  const { createServer } = await import('node:net');
  const { chmod } = await import('node:fs/promises');
  const { randomUUID } = await import('node:crypto');
  const { requestUi } = await import('../../apps/host/build/tsc/ui-control.js');
  const host = await fixture(t), directory = join(host.directory, 'lost-reply');
  await mkdir(directory, { mode: 0o700 });
  let dropped = false;
  const sockets = new Set();
  const proxy = createServer(socket => {
    sockets.add(socket); socket.on('close', () => sockets.delete(socket));
    let input = '';
    socket.on('data', async bytes => {
      input += bytes;
      if (!input.endsWith('\n')) return;
      try {
        const value = await requestUi(join(host.directory, 'ui.sock'), JSON.parse(input));
        if (!dropped) { dropped = true; socket.destroy(); return; }
        socket.end(JSON.stringify({ ok: true, value }) + '\n');
      } catch (error) { socket.end(JSON.stringify({ ok: false, code: error.code, error: error.message }) + '\n'); }
    });
  });
  await new Promise(resolve => proxy.listen(join(directory, 'ui.sock'), resolve));
  await chmod(join(directory, 'ui.sock'), 0o600);
  t.after(async () => { for (const socket of sockets) socket.destroy(); await new Promise(resolve => proxy.close(resolve)); });
  const context = await requestUi(join(host.directory, 'ui.sock'), { op: 'context' });
  const requestId = `${context.requestEpoch}:${randomUUID()}`;
  const args = ['ui', '--data-dir', directory, '--ui-context-json', JSON.stringify(context.context), 'experience', 'apply', '--directory', join(root, 'examples/experiences/aim-classic'), '--expected-revision', String(context.revision), '--request-id', requestId];
  assert.equal((await command(cli, args)).code, 1, 'first reply was deliberately lost');
  assert.equal(dropped, true);
  assert.equal((await requestUi(join(host.directory, 'ui.sock'), { op: 'context' })).revision, 1);
  const retry = await command(cli, args);
  assert.equal(retry.code, 0, retry.stderr);
  const status = await requestUi(join(host.directory, 'ui.sock'), { op: 'status', authority: context.context, requestId });
  assert.deepEqual(JSON.parse(retry.stdout).receipt, status.receipt);
  assert.equal(JSON.parse(retry.stdout).outcome, status.outcome);
  assert.equal((await requestUi(join(host.directory, 'ui.sock'), { op: 'context' })).revision, 1);
});


test('apply rejects invalid request identity or revision before reading an open stdin', { timeout: 10000 }, async () => {
  const authority = signedUiFixture().snapshot({ selection: { revision: 0, deliveryGeneration: 0, selected: { kind: 'builtin' } } }).context;
  for (const args of [['--expected-revision', '0'], ['--request-id', 'malformed', '--expected-revision', '0'], ['--request-id', '1:11111111-1111-4111-8111-111111111111', '--expected-revision', 'bad']]) {
    const result = await command(cli, ['ui', '--data-dir', '/unreachable-fixture', 'experience', 'apply', '--ui-context-json', JSON.stringify(authority), '--stdin', ...args]);
    assert.equal(result.code, 1); assert.equal(JSON.parse(result.stderr).code, 'invalid-input');
  }
});
