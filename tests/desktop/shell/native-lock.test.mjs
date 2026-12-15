import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

function packages(lock) {
  return lock.split('[[package]]').slice(1).map(block => {
    const field = name => new RegExp(`^${name} = "([^"]+)"$`, 'm').exec(block)?.[1];
    return { name: field('name'), version: field('version'), source: field('source') };
  });
}

test('native reference lock uses the qualified desktop versions for all shared crates', async t => {
  const root = new URL('../../../', import.meta.url);
  const [native, desktop] = await Promise.all(['packages/shell/native/Cargo.lock', 'apps/desktop/src-tauri/Cargo.lock'].map(async path => packages(await readFile(new URL(path, root), 'utf8'))));
  let shared = 0;
  for (const crate of native) {
    const qualified = desktop.filter(other => other.name === crate.name && other.source === crate.source);
    if (!qualified.length) continue;
    shared++;
    assert.ok(qualified.some(other => other.version === crate.version), `${crate.name} ${crate.version} differs from desktop versions: ${qualified.map(other => other.version).join(', ')}`);
  }
  assert.ok(shared > 0, 'lock comparison must cover shared crates');
  t.diagnostic(`${shared} shared crate resolutions match the desktop lock`);
});
