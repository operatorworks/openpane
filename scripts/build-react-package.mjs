import { buildReactStyles } from './lib/react-styles.mjs';
import { reactBundledDependencies } from './lib/react-bundled-dependencies.mjs';
import { assertNoServiceDependency } from './lib/library-boundaries.mjs';
import { build } from 'esbuild';
import ts from 'typescript-api';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync, cpSync } from 'node:fs';
import { dirname, relative, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = join(root, 'packages/react');
// Keep the renderer's qualified Zod 3 realm distinct from Node consumers' Zod 4.
const rendererRequire = createRequire(join(directory, 'package.json'));
if (rendererRequire.resolve('@a2ui/web_core') !== createRequire(join(root, 'package.json')).resolve('@a2ui/web_core')) throw new Error('Renderer must resolve the qualified root A2UI archive');
const zodRoot = dirname(rendererRequire.resolve('zod/package.json'));
if (JSON.parse(readFileSync(join(zodRoot, 'package.json'), 'utf8')).version !== '3.25.76') throw new Error('Unqualified renderer Zod');
const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
const entries = Object.values(manifest.exports).filter(value => typeof value !== 'string').map(value => value.import.slice('./dist/'.length, -3));
const external = ['@openpane/core', '@openpane/shell', 'react', 'react-dom', ...Object.keys(reactBundledDependencies)];
const isExternal = specifier => external.some(name => specifier === name || specifier.startsWith(name + '/'));
const output = await build({ absWorkingDir: directory, entryPoints: entries.map(name => `src/${name}.${existsSync(join(directory, `src/${name}.tsx`)) ? 'tsx' : 'ts'}`),
  outdir: 'dist', outbase: 'src', bundle: true, splitting: true, format: 'esm', platform: 'browser', target: 'es2023',
  plugins: [{ name: 'catalog-image', setup(builder) {
    builder.onResolve({ filter: /^@openpane\/core\/a2ui\/assets\/openpane-mark\.png$/ }, () => ({ path: join(root, 'packages/core/a2ui/assets/openpane-mark.png') }));
  } }],
  external, alias: { zod: zodRoot }, metafile: true, sourcemap: false, jsx: 'automatic', loader: { '.css': 'empty', '.png': 'dataurl' }, logLevel: 'warning' });
for (const input of Object.keys(output.metafile.inputs)) {
  assertNoServiceDependency(input);
  if (/node:/iu.test(input) || relative(root, resolve(directory, input)).startsWith('apps/')) throw new Error(`Forbidden browser input: ${input}`);
}
const zodCopies = new Set(Object.keys(output.metafile.inputs).filter(input => input.includes('/zod/')).map(input => input.slice(0, input.lastIndexOf('/zod/') + '/zod'.length)));
if (zodCopies.size !== 1) throw new Error('Renderer must bundle one qualified Zod instance');
// Fold the complete declaration graph into the archive. Public core/shell and declared
// React peers stay imports; all other declarations resolve from pinned build inputs.
const declarations = new Map();
const packageDeclarations = new Map();
let next = 0;
const options = { moduleResolution: ts.ModuleResolutionKind.NodeNext, module: ts.ModuleKind.NodeNext, target: ts.ScriptTarget.ES2023, jsx: ts.JsxEmit.ReactJSX };
function fold(path, destination) {
  path = resolve(path);
  if (relative(root, path).startsWith('apps/')) throw new Error('Application-private declaration input');
  const prior = declarations.get(path);
  if (prior) return prior;
  const target = destination ?? join(directory, 'dist/types', `${next++}.d.ts`);
  declarations.set(path, target);
  let source = readFileSync(path, 'utf8').replace(/^import ['"][^'"]+\.css['"];?\s*$/gmu, '');
  const parsed = ts.preProcessFile(source, true, true);
  const edits = [];
  for (const reference of parsed.importedFiles) {
    const specifier = reference.fileName;
    if (isExternal(specifier)) continue;
    const resolved = ts.resolveModuleName(specifier, path, options, ts.sys, undefined, undefined, ts.ModuleKind.ESNext).resolvedModule;
    if (!resolved) throw new Error(`Unresolved declaration import ${specifier} in ${relative(root, path)}`);
    const packageKey = resolved.packageId ? JSON.stringify(resolved.packageId) : null;
    const canonical = packageKey ? packageDeclarations.get(packageKey) ?? resolved.resolvedFileName : resolved.resolvedFileName;
    if (packageKey) packageDeclarations.set(packageKey, canonical);
    const dependency = fold(canonical);
    let spec = relative(dirname(target), dependency).replaceAll('\\', '/').replace(/\.d\.(?:ts|mts|cts)$/u, '.js');
    if (!spec.startsWith('.')) spec = './' + spec;
    edits.push({ start: reference.pos + 1, end: reference.end + 1, text: spec });
  }
  for (const edit of edits.toReversed()) source = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
  source = source.replace(/^\/\/# sourceMappingURL=.*$/gmu, '');
  mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, source);
  return target;
}
// Register public declaration names first so shared types have one identity.
for (const entry of entries) declarations.set(resolve(directory, `dist/${entry}.d.ts`), resolve(directory, `dist/${entry}.d.ts`));
for (const entry of entries) {
  const path = resolve(directory, `dist/${entry}.d.ts`); declarations.delete(path); fold(path, path);
}
// Runtime is bundled; remove tsc's non-entry JavaScript and maps, leaving the public
// entries and esbuild shared chunks. CSS is one explicitly imported resource.
const declarationOutputs = new Set(declarations.values());
const emitted = new Set(Object.keys(output.metafile.outputs).map(path => resolve(directory, path)));
function prune(path) {
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) prune(child);
    else if ((child.endsWith('.js') || child.endsWith('.js.map')) && !emitted.has(child) || child.endsWith('.d.ts') && !declarationOutputs.has(child)) rmSync(child);
  }
}
prune(join(directory, 'dist'));
await buildReactStyles(directory);
// Preserve license texts for every bundled third-party package.
const notices = new Map();
const licensedInputs = [...Object.keys(output.metafile.inputs).map(input => resolve(directory, input)),
  ...declarations.keys(), ...Object.keys(reactBundledDependencies).map(name => join(root, 'node_modules', name, 'package.json'))];
for (const input of licensedInputs) {
  let path = dirname(input);
  while (path.startsWith(root)) {
    if (existsSync(join(path, 'package.json'))) {
      const pkg = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'));
      if (pkg.name && !pkg.name.startsWith('@openpane/')) {
        const license = readdirSync(path).find(name => /^licen[sc]e(?:\.|$)/iu.test(name));
        const pinnedLicense = pkg.name === '@cfworker/json-schema' && pkg.version === '4.1.6' ? join(directory, 'licenses/cfworker-json-schema-LICENSE')
          : pkg.name === '@lit-labs/ssr-dom-shim' && pkg.version === '1.6.0' ? join(directory, 'licenses/lit-labs-ssr-dom-shim-LICENSE') : null;
        if (!license && !pinnedLicense) throw new Error(`Missing bundled license: ${pkg.name}`);
        notices.set(`${pkg.name}@${pkg.version}`, readFileSync(license ? join(path, license) : pinnedLicense, 'utf8'));
      }
      if (pkg.name) break;
    }
    path = dirname(path);
  }
}
writeFileSync(join(directory, 'THIRD_PARTY_NOTICES.md'), '# Bundled dependency licenses\n\n' + [...notices].toSorted().map(([name, license]) => `## ${name}\n\n${license.trimEnd()}\n`).join('\n').trimEnd() + '\n');

// npm packs bundled dependencies from this workspace's own node_modules tree.
// Materialize only the qualified conditional Lit closure; React is always a peer.
for (const [name, version] of Object.entries(reactBundledDependencies)) {
  const source = join(root, 'node_modules', name), destination = join(directory, 'node_modules', name);
  if (JSON.parse(readFileSync(join(source, 'package.json'), 'utf8')).version !== version) throw new Error(`Unqualified bundled dependency: ${name}`);
  rmSync(destination, { recursive: true, force: true }); mkdirSync(dirname(destination), { recursive: true });
  cpSync(source, destination, { recursive: true, dereference: true });
}
