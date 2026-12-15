import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';

import { shellBundledDependencies } from './lib/shell-package-inventory.mjs';

mkdirSync('packages/shell/licenses', { recursive: true });
for (const [name, { version, licenseFile }] of Object.entries(shellBundledDependencies)) {
  const manifest = JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8'));
  if (manifest.version !== version) throw new Error(`Unqualified shell bundled input: ${name} (expected ${version}, found ${manifest.version})`);
  copyFileSync(`node_modules/${name}/${shellBundledDependencies[name].sourceLicense ?? 'LICENSE'}`, `packages/shell/licenses/${licenseFile}`);
}
const result = await build({ absWorkingDir: process.cwd(), entryPoints: ['packages/shell/src/index.ts', 'packages/shell/src/experience.ts'], outdir: 'packages/shell/dist',
  bundle: true, format: 'esm', platform: 'browser', target: 'es2023', external: ['@openpane/core', '@openpane/core/*'], metafile: true });
for (const output of Object.values(result.metafile.outputs)) if (output.imports.some(item => !item.path.startsWith('@openpane/core'))) throw new Error('Shell runtime dependency leak');
for (const [input, metadata] of Object.entries(result.metafile.inputs)) {
  // Browser-disabled modules are esbuild placeholders, not bundled package source.
  if (input.startsWith('(disabled):') && metadata.bytes === 0 && metadata.imports.length === 0) continue;
  const segments = input.replaceAll('\\', '/').split(/(?:^|\/)node_modules\//u);
  if (segments.length === 1) continue;
  const dependencyPath = segments.at(-1);
  const parts = dependencyPath.split('/');
  const name = parts[0].startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
  if (name !== '@openpane/core' && !Object.hasOwn(shellBundledDependencies, name)) {
    throw new Error(`Undeclared shell bundled input: ${name} (${input})`);
  }
}
