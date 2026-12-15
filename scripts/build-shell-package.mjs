import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';

for (const name of ['curves', 'hashes']) {
  const manifest = JSON.parse(readFileSync(`node_modules/@noble/${name}/package.json`, 'utf8'));
  if (manifest.version !== '2.0.1') throw new Error('Unqualified shell crypto input');
  mkdirSync('packages/shell/licenses', { recursive: true });
  copyFileSync(`node_modules/@noble/${name}/LICENSE`, `packages/shell/licenses/noble-${name}-LICENSE`);
}
if (JSON.parse(readFileSync('node_modules/acorn/package.json', 'utf8')).version !== '8.19.0') throw new Error('Unqualified shell parser input');
copyFileSync('node_modules/acorn/LICENSE', 'packages/shell/licenses/acorn-LICENSE');
const result = await build({ absWorkingDir: process.cwd(), entryPoints: ['packages/shell/src/index.ts'], outfile: 'packages/shell/dist/index.js',
  bundle: true, format: 'esm', platform: 'browser', target: 'es2023', external: ['@openpane/core', '@openpane/core/*'], metafile: true });
if (result.metafile.outputs['packages/shell/dist/index.js'].imports.some(item => !item.path.startsWith('@openpane/core'))) throw new Error('Shell runtime dependency leak');
