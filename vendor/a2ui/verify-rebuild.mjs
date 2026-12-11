import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

assert.equal(process.argv.length, 3, 'Usage: node vendor/a2ui/verify-rebuild.mjs <pinned upstream source archive>');
const sourceArchive = resolve(process.argv[2]);
const pinDirectory = new URL('./f30d0c1bf36cdb69e6ed3ed412c17737b7b8575f/', import.meta.url);
const pin = JSON.parse(readFileSync(new URL('pin.json', pinDirectory), 'utf8'));
const sha256 = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const run = (cwd, command, ...args) => execFileSync(command, args, { cwd, stdio: 'inherit' });

assert.equal(process.versions.node, pin.toolchain.node);
assert.equal(execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim(), pin.toolchain.npm);
const lock = new URL('source-package-lock.json', pinDirectory);
assert.equal(sha256(lock), pin.sourceLockSha256);
const patches = Object.entries(pin.patches).map(([name, hash]) => {
  const file = new URL(name, pinDirectory);
  assert.equal(sha256(file), hash);
  return fileURLToPath(file);
});

const source = mkdtempSync(join(tmpdir(), 'openpane-a2ui-rebuild-'));
try {
  run(source, 'tar', '-xzf', sourceArchive, '--strip-components=1');
  run(source, 'git', 'apply', ...patches);
  const workspace = join(source, 'typescript/core/web_core');
  const rootManifest = join(source, 'package.json');
  const savedManifest = join(source, 'package.json.upstream');
  renameSync(rootManifest, savedManifest);
  copyFileSync(lock, join(workspace, 'package-lock.json'));
  run(workspace, 'npm', 'pkg', 'set', 'devDependencies.prettier=' + pin.toolchain.prettier);
  run(workspace, 'npm', 'ci', '--ignore-scripts');
  renameSync(savedManifest, rootManifest);
  run(workspace, 'npm', 'run', 'build');
  run(workspace, process.execPath, '../../scripts/prepare-publish.mjs');
  const dist = join(workspace, 'dist');
  assert.deepEqual(readFileSync(join(dist, 'package.json')), readFileSync(new URL(pin.fork.manifest, pinDirectory)));
  run(dist, 'npm', 'pack', '--ignore-scripts');
  const rebuilt = sha256(join(dist, pin.fork.filename));
  assert.equal(rebuilt, pin.fork.sha256);
  console.log(`Verified reproducible ${pin.fork.filename} at SHA-256 ${rebuilt}`);
} finally {
  rmSync(source, { recursive: true, force: true });
}
