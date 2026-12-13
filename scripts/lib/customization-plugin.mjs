import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkCustomizationSource, isWorkerRequest, sourcePolicies } from './customization-source-policy.mjs';
import { checkCustomizationAsset, customizationCssPolicy, within } from './customization-asset-policy.mjs';

// This module must not import @openpane/host: the desktop Vite configuration loads it on a tree where only desktop:prepare ran.
const selection = fileURLToPath(new URL('../../apps/desktop/src/application/customization-selection.ts', import.meta.url));
const tsconfig = fileURLToPath(new URL('../../apps/desktop/tsconfig.json', import.meta.url));
const SHARED = Object.freeze({
  react: ['', '/jsx-runtime', '/jsx-dev-runtime'], 'react-dom': ['', '/client'],
  '@openpane/sdk': [''], '@openpane/contracts': ['*'], '@openpane/protocol': [''],
  '@openpane/react': ['*'], '@openpane/core': ['*'],
});
const sharedPackage = specifier => Object.keys(SHARED).find(name => specifier === name || specifier.startsWith(`${name}/`));
function sharedImport(specifier) {
  // The application entry installs global UI styles; customization imports are modules.
  if (specifier.split(/[?#]/u)[0] === '@openpane/react/styles.css') return false;
  const name = sharedPackage(specifier);
  return name && (SHARED[name].includes('*') || SHARED[name].includes(specifier.slice(name.length)));
}
const scripts = /\.[cm]?[jt]sx?$/u;

/**
 * One plan from the bundled and an external plan. A namespace in both fails, naming the namespace.
 * `identity` stays the external plan's: `customization-identity.json` records only the external package graph. Bundled
 * entries are OpenPane source, covered by the artifact manifest's source provenance and by `artifactId`, which hashes
 * every built file.
 */
export function mergePlans(bundled, external) {
  if (!external) return bundled;
  const names = new Set(bundled.entries.map(entry => entry.manifest.namespace));
  for (const entry of external.entries) {
    if (names.has(entry.manifest.namespace)) throw new Error(`Customization namespace ${entry.manifest.namespace} is both bundled and external`);
  }
  return { ...(external.kind === 'development' ? { kind: 'development', workingRoot: external.workingRoot } : {}), roots: [...new Set([...bundled.roots, ...external.roots])], entries: [...bundled.entries, ...external.entries], identity: external.identity };
}

function checkSource(code, id, label) {
  return checkCustomizationSource(code, id, sourcePolicies.desktop, rule => {
    if (rule === 'syntax') return new Error(`Invalid customization source in ${label}`);
    if (rule === 'ambientReference') return new Error(`Unsupported ambient reference or JSX configuration (${rule}) in ${label}`);
    if (rule === 'absoluteSpecifier') return new Error(`Unsupported customization import (${rule}) in ${label}`);
    return new Error(`Unsupported computed or ambient loading (${rule}) in ${label}`);
  });
}

export function customizationPlugin(plan) {
  const contained = id => plan.roots.some(root => within(root, id));
  const importRoots = importer => plan.workingRoot && within(plan.workingRoot, importer) ? [plan.workingRoot] : plan.roots;
  const cssRoots = plan.workingRoot ? [plan.roots.filter(root => root !== plan.workingRoot), [plan.workingRoot]] : [plan.roots];
  const reserved = name => (name ?? '').startsWith('@openpane/') || Object.hasOwn(SHARED, name);
  const owners = new Map();
  async function owner(path) {
    let directory = dirname(path);
    while (contained(directory)) {
      if (owners.has(directory)) return owners.get(directory);
      try {
        const value = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
        if (typeof value.name === 'string') { owners.set(directory, value.name); return value.name; }
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
      const parent = dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
  }
  const source = `export default [${plan.entries.map(entry => `{manifest:${JSON.stringify(entry.manifest)},load:()=>import(${JSON.stringify(entry.source)})}`).join(',')}];`;
  return {
    name: 'openpane-committed-customization', enforce: 'pre',
    config: () => ({ tsconfig, resolve: { dedupe: Object.keys(SHARED) }, css: { postcss: { plugins: cssRoots.map(roots => customizationCssPolicy(roots)) } },
      oxc: { jsx: { runtime: 'automatic', importSource: 'react' } } }),
    async resolveId(specifier, importer, options) {
      if (plan.kind === 'development' && importer?.split('?')[0] === selection && plan.entries.some(entry => entry.source === specifier && within(plan.workingRoot, entry.source))) {
        const path = await realpath(specifier);
        if (!within(plan.workingRoot, path) || !(await stat(path)).isFile()) throw new Error('Preview desktop entry must remain a contained regular file inside the selected working package.');
        return path;
      }
      if (!importer || !contained(importer.split('?')[0])) return;
      if (specifier.startsWith('\0')) return;
      if (sharedImport(specifier)) {
        const result = await this.resolve(specifier, selection, { skipSelf: true, kind: 'import-statement' });
        if (!result || result.external) throw new Error(`Unsupported shared customization import: ${specifier}`);
        return result;
      }
      if (sharedPackage(specifier) || specifier.startsWith('@openpane/') || specifier.includes('\\') || /^(?:node:|[a-z]+:|#)/iu.test(specifier)) throw new Error(`Unsupported customization import: ${specifier}`);
      const result = await this.resolve(specifier, importer, { skipSelf: true, kind: options.kind });
      if (result && isWorkerRequest(result.id)) throw new Error(`Unsupported customization import (unsupportedWorker): ${specifier}`);
      if (result?.id.startsWith('\0') && !result.external) return result;
      if (!result || result.external || !isAbsolute(result.id.split('?')[0])) throw new Error(`Unsupported customization import: ${specifier}`);
      const path = await realpath(result.id.split('?')[0]);
      if (!importRoots(importer.split('?')[0]).some(root => within(root, path))) throw new Error(`Missing or unsupported contained customization source: ${specifier}`);
      if (reserved(await owner(path))) throw new Error('Duplicate shared customization dependency');
      return result;
    },
    async load(id) {
      if (id === selection) return source;
      const path = id.split('?')[0];
      if (contained(path) && /\.module\.(?:css|less|sass|scss|styl|stylus|pcss|postcss|sss)$/u.test(path)) throw new Error('Unsupported customization CSS modules');
      if (contained(path) && scripts.test(path)) {
        if (reserved(await owner(path))) throw new Error('Duplicate shared customization dependency');
        const root = plan.roots.find(root => within(root, path));
        const { assetUrls } = checkSource(await readFile(path, 'utf8'), path, relative(root, path));
        for (const reference of assetUrls) await checkCustomizationAsset(reference, path, importRoots(path));
      }
    },
  };
}
