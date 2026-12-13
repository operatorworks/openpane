import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative as relativePath } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = new URL('../../', import.meta.url);
const json = url => JSON.parse(readFileSync(url));

test('A2UI package lock selects the pinned archive and original React package', () => {
  const renderer = json(new URL('packages/react/package.json', repo));
  const root = json(new URL('package.json', repo));
  const relative = root.devDependencies['@a2ui/web_core'].slice('file:'.length);
  const resolve = createRequire(new URL('packages/react/package.json', repo));
  const installed = name => {
    let directory = dirname(resolve.resolve(name));
    while (directory !== dirname(directory)) {
      const manifest = join(directory, 'package.json');
      if (existsSync(manifest) && json(manifest).name === name) return directory;
      directory = dirname(directory);
    }
    throw new Error(`Package root unavailable: ${name}`);
  };
  const coreDirectory = installed('@a2ui/web_core'), reactDirectory = installed('@a2ui/react');
  const archive = new URL(relative, repo);
  const lock = json(new URL('package-lock.json', repo)).packages;
  const pinned = json(new URL('pin.json', archive));
  const core = lock[relativePath(fileURLToPath(repo), coreDirectory)];
  const react = lock[relativePath(fileURLToPath(repo), reactDirectory)];
  const bytes = readFileSync(archive);
  assert.equal(core.resolved, 'file:' + relative);
  assert.ok(relative.includes('/' + pinned.sourceCommit + '/'));
  assert.ok(relative.endsWith('/' + pinned.fork.filename));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), pinned.fork.sha256);
  assert.equal('sha512-' + createHash('sha512').update(bytes).digest('base64'), pinned.fork.integrity);
  assert.equal(core.integrity, pinned.fork.integrity);
  assert.equal(react.version, renderer.devDependencies['@a2ui/react']);
  assert.equal(react.resolved, pinned.upstream['@a2ui/react'].url);
  assert.equal(react.integrity, pinned.upstream['@a2ui/react'].integrity);
  assert.deepEqual(readFileSync(join(reactDirectory, 'package.json')),
    readFileSync(new URL(pinned.upstream['@a2ui/react'].manifest, archive)));

  for (const [name, upstream] of Object.entries(pinned.upstream)) {
    const manifest = readFileSync(new URL(upstream.manifest, archive));
    assert.equal(createHash('sha256').update(manifest).digest('hex'), upstream.manifestSha256);
    assert.equal(JSON.parse(manifest).name, name);
    assert.equal(JSON.parse(manifest).version, upstream.version);
  }
  const packed = name => execFileSync('tar', ['-xOzf', fileURLToPath(archive), 'package/' + name]);
  assert.deepEqual(packed('package.json'), readFileSync(new URL(pinned.fork.manifest, archive)));
  assert.deepEqual(packed('LICENSE'), readFileSync(new URL('LICENSE', archive)));
  for (const [file, hash] of Object.entries({ ...pinned.patches, 'source-package-lock.json': pinned.sourceLockSha256 })) {
    assert.equal(createHash('sha256').update(readFileSync(new URL(file, archive))).digest('hex'), hash);
  }
});
