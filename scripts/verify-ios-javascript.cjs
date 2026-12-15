// Run after npm ci --prefix apps/ios/native and building its workspace inventory.
// This portable check does not launch Hermes or claim simulator qualification.
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const nativeRequire = createRequire(path.join(root, 'apps/ios/native/package.json'));
const Metro = nativeRequire('metro');

(async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'openpane-ios-javascript-'));
  try {
    const config = await Metro.loadConfig({ config: path.join(root, 'apps/ios/native/metro.config.cjs') }, { maxWorkers: 4 });
    const modules = [];
    const resolveRequest = config.resolver.resolveRequest;
    config.resolver.resolveRequest = (context, name, platform) => {
      const result = resolveRequest ? resolveRequest(context, name, platform) : context.resolveRequest(context, name, platform);
      if (name.startsWith('@openpane/')) modules.push([name, result.filePath]);
      return result;
    };
    const out = path.join(directory, 'main.js');
    await Metro.runBuild(config, { entry: 'index.js', platform: 'ios', dev: false, minify: true, out });
    const theme = modules.find(([name]) => name === '@openpane/react/theme');
    assert(theme, 'Native entry must exercise the public theme export');
    assert.equal(theme[1], path.join(root, 'packages/react/dist/theme.js'));
    assert(modules.some(([name]) => name === '@openpane/core/tokens'));
    assert(modules.some(([name]) => name === '@openpane/ui-primitives/native'));
    assert((await readFile(out)).length > 0);
    console.log('PASS: Metro production iOS bundle resolves public theme, tokens and native primitives. Hermes/simulator execution remains separate.');
  } finally { await rm(directory, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
