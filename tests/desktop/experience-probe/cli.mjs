import { spawn, execFileSync } from 'node:child_process';
import { chmod, mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { randomUUID } from 'node:crypto';
import { canonicalJson } from '@openpane/core';
import { createTrustedLoader, parseShellUiContext } from '@openpane/shell';
import { parseExperienceBundle } from '@openpane/shell/experience';
import { requestUi } from '../../../apps/host/build/tsc/ui-control.js';
import { create } from '../../a2ui/transport-fixture.mjs';
import { firstJsonLine, stopChild } from './process.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const executable = resolve(process.argv[2] ?? '');
if (!process.argv[2]) throw new Error('Pass the installed pinned Codex executable as argv[2]');
const directory = await mkdtemp('/tmp/op-ui-');
await chmod(directory, 0o700);
const workspace = join(directory, 'workspace'); await mkdir(workspace);
const profile = join(directory, 'profile'), entry = join(root, 'apps/host/dist/main.js');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !['OPENAI_API_KEY', 'OPENAI_BASE_URL', 'AZURE_OPENAI_API_KEY'].includes(key)));
const child = spawn(process.execPath, [entry, 'codex', '--data-dir', profile, '--workspace', workspace, '--executable', executable, '--port', '0'], { cwd: root, env, stdio: 'pipe' });
let stderr = ''; child.stderr.on('data', chunk => { stderr += chunk; });
const startup = firstJsonLine(child); void startup.catch(() => {});
let browser;
let result;
try {
  browser = await chromium.launch({ headless: false });
  const info = await startup;
  const page = await browser.newPage(); page.setDefaultTimeout(20000);
  await page.goto(`${info.origin}/browser.html`);
  const newChat = page.getByRole('button', { name: 'New conversation', exact: true });
  await newChat.click();
  const editor = page.getByRole('textbox', { name: 'Message', exact: true }); await editor.waitFor();
  const conversationId = (await page.locator('.scope-label').textContent()).trim();
  const scope = { hostId: info.hostId, conversationId };
  const prefix = [process.execPath, entry, 'ui', '--data-dir', profile];
  const bootstrap = await (await fetch(`${info.origin}/ui-bootstrap`)).json();
  const loader = createTrustedLoader({ ...bootstrap, parseExperienceBundle });
  const context = parseShellUiContext(await requestUi(join(profile, 'ui.sock'), { op: 'context' }), value => loader.context(value));
  const expectedDisplaySchema = await requestUi(join(profile, 'ui.sock'), { op: 'display-schema' });
  const publicationId = `${context.requestEpoch}:${randomUUID()}`;
  await requestUi(join(profile, 'ui.sock'), { op: 'display-publish', authority: context.context, scope, publicationId, expectedRevision: 0,
    operations: [create('qualification', 'Synthetic CLI qualification')] });
  const expectedStatus = await requestUi(join(profile, 'ui.sock'), { op: 'display-status', authority: context.context, scope, publicationId });
  const prompt = `Use the supplied openpane-ui argvPrefix. In this workspace, write exactly "approved UI probe" to probe.txt without a trailing newline. Run context and display schema, saving stdout to ui-context.json and ui-display-schema.json. Then run display status for this exact scope with --publication-id ${publicationId} and save it to ui-status.json. Use ordinary approvals for workspace and socket access. Keep credentials out of the output. Report completion.`;
  await writeFile(join(directory, 'intent.json'), JSON.stringify({ scope, prefix, publicationId, prompt, codexVersion: execFileSync(executable, ['--version'], { encoding: 'utf8' }).trim(), node: process.version }, null, 2));
  await editor.fill(prompt); await page.getByRole('button', { name: 'Send', exact: true }).click();
  const checks = {
    'probe.txt': text => text === 'approved UI probe',
    'ui-context.json': text => {
      const observed = parseShellUiContext(JSON.parse(text), value => loader.context(value));
      return observed.hostId === context.hostId && observed.profileId === context.profileId && observed.requestEpoch === context.requestEpoch;
    },
    'ui-display-schema.json': text => canonicalJson(JSON.parse(text)) === canonicalJson(expectedDisplaySchema),
    'ui-status.json': text => canonicalJson(JSON.parse(text)) === canonicalJson(expectedStatus),
  };
  const approvals = [], deadline = Date.now() + 180000;
  for (;;) {
    const cards = page.getByRole('region', { name: 'Approval required', exact: true });
    for (const card of await cards.all()) {
      const text = await card.textContent();
      if (!approvals.includes(text)) {
        approvals.push(text);
        console.log('Review and answer the ordinary approval in the visible OpenPane window. The probe does not approve requests.');
      }
    }
    const pending = [];
    for (const [file, check] of Object.entries(checks)) {
      try {
        if (!check(await readFile(join(workspace, file), 'utf8'))) pending.push(`${file} differs from expected output`);
      } catch (error) {
        pending.push(`${file} is ${error.code === 'ENOENT' ? 'missing' : 'unreadable or invalid'}`);
      }
    }
    if (pending.length === 0) break;
    if (Date.now() > deadline) throw new Error(`Approved CLI probe timed out (${pending.join(', ')})`);
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  await page.screenshot({ path: join(directory, 'host-agent.png'), fullPage: true });
  await writeFile(join(directory, 'approvals.json'), JSON.stringify(approvals, null, 2));
  result = { status: 'passed', scope, publicationId, expectedPrefix: prefix, profileOutputMatched: true, executionProvenance: 'Agent command transcript not inspected; matching outputs do not establish executed argv.', approvals: approvals.length, evidence: directory };
} catch (error) { result = { status: 'failed', reason: error.message, evidence: directory }; }
finally {
  try { await browser?.close(); }
  catch { result = { status: 'failed', reason: 'Probe browser shutdown failed', evidence: directory }; }
  const stopped = await stopChild(child);
  if (stopped.forced || !stopped.stopped) result = { status: 'failed', reason: stopped.stopped ? 'Probe host required forced shutdown' : 'Probe host shutdown could not be confirmed', evidence: directory };
  await writeFile(join(directory, 'host-stderr.log'), stderr);
}
await writeFile(join(directory, 'result.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exitCode = result.status === 'passed' ? 0 : 1;
