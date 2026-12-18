import { shellPackageResources } from './lib/shell-package-inventory.mjs';
import { reactBundledDependencies } from './lib/react-bundled-dependencies.mjs';
import { verifyShellConsumer } from './lib/verify-shell-consumer.mjs';
import { verifyReactConsumer } from './lib/verify-react-consumer.mjs';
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
const packages = ['core', 'shell', 'react', 'shell-server'];
const peers = { react: '19.3.1', 'react-dom': '19.3.1', '@types/react': '19.3.0', '@types/react-dom': '19.3.0' };
const peerClosure = [...Object.keys(peers), 'scheduler', 'csstype', ...Object.keys(reactBundledDependencies)];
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
  assert.deepEqual(pkg.peerDependencies, pkg.name === '@openpane/react' ? peers : undefined);
  assert.deepEqual(pkg.peerDependenciesMeta, pkg.name === '@openpane/react' ? { '@types/react': { optional: true }, '@types/react-dom': { optional: true }, 'react-dom': { optional: true } } : undefined);
  assert.equal(pkg.optionalDependencies, undefined);
  assert.deepEqual(pkg.bundledDependencies, pkg.name === '@openpane/react' ? ['lit'] : undefined);
  assert.deepEqual(pkg.dependencies ?? {}, pkg.name === '@openpane/shell-server' ? { '@openpane/core': coreManifest.version, '@openpane/shell': coreManifest.version } : pkg.name === '@openpane/shell' ? { '@openpane/core': coreManifest.version } : pkg.name === '@openpane/react' ? { '@openpane/core': coreManifest.version, '@openpane/shell': coreManifest.version, lit: '3.3.3' } : {});
  for (const version of Object.values({ ...pkg.dependencies, ...pkg.devDependencies })) assert.match(version, /^\d+\.\d+\.\d+$/u);
  for (const entry of Object.values(pkg.exports)) {
    if (typeof entry === 'string') {
      assert(['./a2ui/assets/openpane-mark.png', './dist/styles.css'].includes(entry));
      continue;
    }
    assert.match(entry.import, /^\.\/dist\/[a-z0-9_/-]+\.js$/iu);
    assert.match(entry.types, /^\.\/dist\/[a-z0-9_/-]+\.d\.ts$/iu);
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
        || name === 'shell' && shellPackageResources.includes(file)
        || name === 'shell-server' && /^dist\/[a-z0-9_/-]+\.(?:js(?:\.map)?|d\.ts)$/iu.test(file)
        || name === 'react' && (file === 'THIRD_PARTY_NOTICES.md' || file === 'STORE.md' || Object.keys(reactBundledDependencies).some(dependency => file.startsWith(`node_modules/${dependency}/`)) || /^dist\/[a-z0-9_/-]+\.(?:js|d\.ts|css)$/iu.test(file))
        || name === 'core' && (/^dist\/generated\/color-tokens\.(?:js(?:\.map)?|d\.ts)$/u.test(file)
          || /^a2ui\/(?:catalog\.json|LICENSE|schemas\/[a-z_]+\.json|assets\/[a-z0-9-]+\.(?:json|png)|fixtures\/(?:renderer|host-ingress)\/[a-z0-9-]+\.json)$/u.test(file)
          || /^tokens\/(?:README\.md|default\.tokens\.json)$/u.test(file));
      assert(allowed, `unexpected packed file: ${name}/${file}`);
      assert(!/(?:test[s]?\/|\.test\.[cm]?js$|playwright|axe-core)/iu.test(file), `test-only packed file: ${file}`);
      assert(!/(?:credential|transcript|\.tsbuildinfo|(?:^|\/)\.cache(?:\/|$)|\.env)/iu.test(file), file);
    }
    const required = ['package.json', 'README.md', 'LICENSE', ...Object.values(pkg.exports).flatMap(entry =>
      typeof entry === 'string' ? [entry.slice(2)] : [entry.types.slice(2), entry.import.slice(2)])];
    if (name === 'shell') required.push(...shellPackageResources);
    if (name === 'react') required.push('THIRD_PARTY_NOTICES.md', ...Object.keys(reactBundledDependencies).map(dependency => `node_modules/${dependency}/package.json`));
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
  // Install the pinned peers from archives packed out of the workspace install: an offline
  // registry spec needs the packument in the npm cache, which a fresh CI cache does not hold.
  // scheduler and csstype are the peers' own runtime/type dependencies and are packed the same way.
  const peerArchives = [...Object.entries(peers), ['scheduler', null], ['csstype', null]].map(([name, version]) => {
    const installed = JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8'));
    if (version !== null) assert.equal(installed.version, version, 'installed ' + name + ' is not the pinned ' + version);
    const [packed] = JSON.parse(run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', consumer], join(root, 'node_modules', name)));
    return join(consumer, packed.filename);
  });
  run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', ...archives, ...peerArchives]);
  const closure = JSON.parse(run('npm', ['ls', '--all', '--json']));
  assert.deepEqual(Object.keys(closure.dependencies).sort(), [...names, ...Object.keys(peers), 'scheduler', 'csstype'].toSorted());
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
      assert([...names, ...peerClosure].includes(pkg.name), `unexpected dependency ${pkg.name}`);
      if (names.includes(pkg.name)) inspectManifest(pkg);
      try { inspectModules(join(location, 'node_modules')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }
  inspectModules(join(consumer, 'node_modules'));
  const serverEntries = manifests.filter(pkg => pkg.name === '@openpane/shell-server').flatMap(pkg => Object.keys(pkg.exports).map(key => pkg.name + (key === '.' ? '' : key.slice(1))));
  const entries = manifests.filter(pkg => pkg.name !== '@openpane/shell-server').flatMap(pkg => Object.keys(pkg.exports).filter(key => typeof pkg.exports[key] !== 'string').map(key => pkg.name + (key === '.' ? '' : key.slice(1))));
  const neutralImports = entries.filter(entry => !entry.startsWith('@openpane/react')).map((entry, index) => `import * as entry${index} from '${entry}'; void entry${index};`).join('\n');
  const imports = entries.map((entry, index) => `import * as entry${index} from '${entry}'; void entry${index};`).join('\n');
  writeFileSync(join(consumer, 'imports.mjs'), neutralImports + `
import { applyA2uiBatch, A2UI_CATALOG_ID } from '@openpane/core/a2ui';
import { createTheme } from '@openpane/core/tokens';
if (applyA2uiBatch([{ version: '1.0', createSurface: { surfaceId: 'example', catalogId: A2UI_CATALOG_ID } }]).kind !== 'live') throw new Error('A2UI smoke failed');
if (createTheme().appearance !== 'light') throw new Error('Token smoke failed');
console.log('Every neutral public entry imported in Node; A2UI validator and tokens work.');
`);
  run(process.execPath, ['imports.mjs']);
  writeFileSync(join(consumer, 'server-consumer.mjs'), readFileSync(join(root, 'tests/library/shell-server-consumer.mjs')));
  writeFileSync(join(consumer, 'memory-shell-connection.mjs'), readFileSync(join(root, 'tests/library/memory-shell-connection.mjs')));
  run(process.execPath, ['server-consumer.mjs']);
  writeFileSync(join(consumer, 'server-consumer.ts'), serverEntries.map(entry => `import * as publicEntry${serverEntries.indexOf(entry)} from '${entry}'; void publicEntry${serverEntries.indexOf(entry)};`).join('\n'));
  const [nodeTypes] = JSON.parse(run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', consumer], join(root, 'node_modules/@types/node')));
  const [undiciTypes] = JSON.parse(run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', consumer], join(root, 'node_modules/undici-types')));
  run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', join(consumer, nodeTypes.filename), join(consumer, undiciTypes.filename)]);
  writeFileSync(join(consumer, 'tsconfig.server.json'), JSON.stringify({ compilerOptions: { target: 'ES2023', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true, exactOptionalPropertyTypes: true, noEmit: true, skipLibCheck: false, types: ['node'], lib: ['ES2023'] }, files: ['server-consumer.ts'] }));
  run(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.server.json']);
  writeFileSync(join(consumer, 'consumer.ts'), neutralImports + `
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
  writeFileSync(join(consumer, 'all-entries.mjs'), imports + `\nglobalThis.openpanePublicEntries = [${entries.map((_, index) => `entry${index}`).join(', ')}];\n`);
  writeFileSync(join(consumer, 'react-consumer.ts'), imports + `
import type { ConversationSource, ConversationTarget } from '@openpane/react/source';
export type ReactPorts = [ConversationSource, ConversationTarget];
void document;
// @ts-expect-error the React package must not introduce Node globals
void process;
`);
  writeFileSync(join(consumer, 'tsconfig.react.json'), JSON.stringify({ compilerOptions: { target: 'ES2023', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true, exactOptionalPropertyTypes: true, noEmit: true, skipLibCheck: false, types: ['react', 'react-dom'], lib: ['ES2023', 'DOM', 'DOM.Iterable'] }, files: ['react-consumer.ts'] }));
  writeFileSync(join(consumer, 'tsconfig.json'), JSON.stringify({ compilerOptions: {
    target: 'ES2023', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true,
    exactOptionalPropertyTypes: true, noEmit: true, skipLibCheck: false, types: [], lib: ['ES2023'],
  }, files: ['consumer.ts'] }));
  run(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json']);
  run(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.react.json']);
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
  await verifyShellConsumer(consumer);
  await verifyReactConsumer({ consumer, root, entryCount: entries.length });
  console.log('PASS: isolated archive closure, runtime imports, pure-ES and DOM types, browser bundle and rendered reference consumer.');
} finally {
  rmSync(consumer, { recursive: true, force: true });
}
