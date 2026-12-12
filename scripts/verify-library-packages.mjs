import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { build as buildBrowser } from 'vite';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const consumer = realpathSync(mkdtempSync(join(tmpdir(), 'openpane-library-consumer-')));
const packages = ['core', 'shell'];
const names = packages.map(name => `@openpane/${name}`);
const coreManifest = JSON.parse(readFileSync(join(root, 'packages/core/package.json'), 'utf8'));
function run(command, args, cwd = consumer) {
  console.log(`$ ${command === process.execPath ? 'node' : command} ${args.map(arg => arg.replaceAll(root, '<repo>')).join(' ')}`);
  const output = execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (output.trim()) console.log(output.trim());
  return output;
}
function inspectManifest(pkg) {
  assert(names.includes(pkg.name));
  assert(!pkg.private);
  assert.equal(pkg.license, 'MIT');
  assert.deepEqual(Object.keys(pkg.devDependencies ?? {}), pkg.name === '@openpane/core' ? ['ajv'] : []);
  assert.equal(pkg.peerDependencies, undefined);
  assert.equal(pkg.optionalDependencies, undefined);
  assert.equal(pkg.bundledDependencies, undefined);
  assert.deepEqual(pkg.dependencies ?? {}, pkg.name === '@openpane/shell' ? { '@openpane/core': coreManifest.version } : {});
  for (const version of Object.values({ ...pkg.dependencies, ...pkg.devDependencies })) assert.match(version, /^\d+\.\d+\.\d+$/u);
  for (const entry of Object.values(pkg.exports)) {
    if (typeof entry === 'string') {
      assert.equal(pkg.name, '@openpane/core');
      assert.equal(entry, './a2ui/assets/openpane-mark.png');
      continue;
    }
    assert.match(entry.import, /^\.\/dist\/[a-z0-9-]+\.js$/u);
    assert.match(entry.types, /^\.\/dist\/[a-z0-9-]+\.d\.ts$/u);
  }
}
try {
  assert(relative(root, consumer).startsWith('..'), 'consumer must be outside the checkout');
  const archives = [];
  const manifests = [];
  for (const name of packages) {
    const path = join(root, 'packages', name);
    const pkg = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'));
    inspectManifest(pkg);
    manifests.push(pkg);
    const [pack] = JSON.parse(run('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], path));
    for (const { path: file } of pack.files) {
      const allowed = file === 'package.json' || file === 'README.md' || file === 'LICENSE'
        || /^dist\/[a-z0-9-]+\.(?:js(?:\.map)?|d\.ts)$/u.test(file)
        || name === 'core' && (/^dist\/generated\/color-tokens\.(?:js(?:\.map)?|d\.ts)$/u.test(file)
          || /^a2ui\/(?:catalog\.json|LICENSE|schemas\/[a-z_]+\.json|assets\/[a-z0-9-]+\.(?:json|png)|fixtures\/(?:renderer|host-ingress)\/[a-z0-9-]+\.json)$/u.test(file)
          || /^tokens\/(?:README\.md|default\.tokens\.json)$/u.test(file));
      assert(allowed, `unexpected packed file: ${name}/${file}`);
      assert(!/(?:credential|transcript|\.tsbuildinfo|node_modules|cache|\.env)/iu.test(file), file);
    }
    const required = ['package.json', 'README.md', 'LICENSE', ...Object.values(pkg.exports).flatMap(entry =>
      typeof entry === 'string' ? [entry.slice(2)] : [entry.types.slice(2), entry.import.slice(2)])];
    if (name === 'core') required.push('dist/a2ui-documents.js', 'dist/a2ui-documents.d.ts', 'dist/a2ui-schema.js', 'dist/a2ui-limits.js', 'dist/a2ui-limits.d.ts',
      'a2ui/LICENSE', 'a2ui/catalog.json', 'a2ui/assets/manifest.json', 'tokens/default.tokens.json', 'tokens/README.md',
      ...['catalog', 'incremental', 'rejections'].map(file => `a2ui/fixtures/renderer/${file}.json`),
      'a2ui/fixtures/host-ingress/publication.json',
      ...['agent_to_renderer', 'renderer_to_agent', 'common_types', 'catalog_definition', 'source'].map(file => `a2ui/schemas/${file}.json`));
    for (const file of required) assert(pack.files.some(item => item.path === file), `missing packed resource: ${name}/${file}`);
    const [packed] = JSON.parse(run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', consumer], path));
    assert.deepEqual(packed.files, pack.files, 'dry-run and emitted archive differ');
    archives.push(join(consumer, packed.filename));
  }
  writeFileSync(join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', ...archives]);
  const closure = JSON.parse(run('npm', ['ls', '--all', '--json']));
  assert.deepEqual(Object.keys(closure.dependencies).sort(), names.toSorted());
  for (const pkg of manifests) {
    const installed = join(consumer, 'node_modules', pkg.name);
    assert(realpathSync(installed).startsWith(consumer + '/'), 'workspace symlink leaked');
    assert.deepEqual(JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8')), pkg);
  }
  // Inspect the resolved dependency closure, including nested packages, not just root aliases.
  function inspectModules(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      if (entry.name.startsWith('@')) { inspectModules(join(directory, entry.name)); continue; }
      const location = join(directory, entry.name);
      const pkg = JSON.parse(readFileSync(join(location, 'package.json'), 'utf8'));
      assert(names.includes(pkg.name), `unexpected dependency ${pkg.name}`);
      inspectManifest(pkg);
      try { inspectModules(join(location, 'node_modules')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }
  inspectModules(join(consumer, 'node_modules'));
  const entries = manifests.flatMap(pkg => Object.keys(pkg.exports).filter(key => typeof pkg.exports[key] !== 'string').map(key => pkg.name + (key === '.' ? '' : key.slice(1))));
  const imports = entries.map((entry, index) => `import * as entry${index} from '${entry}'; void entry${index};`).join('\n');
  writeFileSync(join(consumer, 'imports.mjs'), imports + `
import { applyA2uiBatch, A2UI_CATALOG_ID } from '@openpane/core/a2ui';
import { createTheme } from '@openpane/core/tokens';
if (applyA2uiBatch([{ version: '1.0', createSurface: { surfaceId: 'example', catalogId: A2UI_CATALOG_ID } }]).kind !== 'live') throw new Error('A2UI smoke failed');
if (createTheme().appearance !== 'light') throw new Error('Token smoke failed');
console.log('Every public runtime entry imported; A2UI validator and tokens work.');
`);
  run(process.execPath, ['imports.mjs']);
  writeFileSync(join(consumer, 'consumer.ts'), imports + `
import type { ConversationScope, UiAcknowledgement, UiFeedCursor, UiOperationIdentity } from '@openpane/core';
import type { WindowPort, ShellTransport, NativeBridgeV1, VerifiedExperience, AuthorityEpochPort, UiRevisionV1 } from '@openpane/shell';
export type PublicContracts = [ConversationScope, UiAcknowledgement, UiFeedCursor, UiOperationIdentity, WindowPort, ShellTransport, NativeBridgeV1, VerifiedExperience, AuthorityEpochPort, UiRevisionV1];
// @ts-expect-error core/shell must not introduce DOM globals
void document;
// @ts-expect-error core/shell must not introduce Node globals
void process;
// @ts-expect-error core/shell must not introduce React globals
export type ForeignReact = React.ReactNode;
`);
  writeFileSync(join(consumer, 'tsconfig.json'), JSON.stringify({ compilerOptions: {
    target: 'ES2023', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true,
    exactOptionalPropertyTypes: true, noEmit: true, skipLibCheck: false, types: [], lib: ['ES2023'],
  }, files: ['consumer.ts'] }));
  run(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json']);
  const bundled = await build({ absWorkingDir: consumer, entryPoints: ['imports.mjs'], bundle: true, platform: 'neutral', write: false,
    metafile: true, logLevel: 'silent' });
  for (const path of Object.keys(bundled.metafile.inputs)) {
    const absolute = resolve(consumer, path);
    assert(absolute.startsWith(consumer + '/'), `source alias or outside dependency: ${path}`);
  }
  assert(Object.values(bundled.metafile.outputs).every(output => output.imports.length === 0));
  const assetEntry = '@openpane/core/a2ui/assets/openpane-mark.png';
  const assetUrl = run(process.execPath, ['--input-type=module', '-e', `console.log(import.meta.resolve('${assetEntry}'))`]).trim();
  const assetBytes = readFileSync(fileURLToPath(assetUrl));
  writeFileSync(join(consumer, 'asset-entry.mjs'), `console.log(new URL('${assetEntry}?no-inline', import.meta.url).href);`);
  writeFileSync(join(consumer, 'index.html'), '<script type="module" src="./asset-entry.mjs"></script>');
  await buildBrowser({ root: consumer, configFile: false, logLevel: 'silent', build: { outDir: join(consumer, 'browser-dist') } });
  const emittedAssets = join(consumer, 'browser-dist/assets');
  const png = readdirSync(emittedAssets).find(name => name.endsWith('.png'));
  assert(png, 'public PNG must emit as a separate resource');
  assert.deepEqual(readFileSync(join(emittedAssets, png)), assetBytes);
  console.log('Public catalog image resolved and emitted through the installed archive export.');
  console.log('PASS: isolated archive closure, runtime imports, pure-ES types and neutral bundle.');
} finally {
  rmSync(consumer, { recursive: true, force: true });
}
