import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXTENSION_SDK_VERSION, SERVICE_WIRE_VERSION } from '@openpane/core';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const hash = value => createHash('sha256').update(value).digest('hex');
export async function assertSourceMapFresh(path, originalPath = path) {
  const map = JSON.parse(await readFile(path, 'utf8')), sources = [];
  for (const [index, source] of map.sources.entries()) {
    const path = resolve(dirname(originalPath), source), local = relative(root, path);
    if (!/^(?:apps|packages)\/[^/]+\/src\//u.test(local)) continue;
    assert.equal(map.sourcesContent[index], await readFile(path, 'utf8'), `Stale installed source map: ${local}`);
    sources.push(local);
  }
  return sources;
}
export const compatibilitySourcePath = 'packages/core/src/index.ts';
export async function sourceCompatibility() {
  const source = await readFile(resolve(root, compatibilitySourcePath), 'utf8');
  return parseSourceCompatibility(source);
}
export function parseSourceCompatibility(source) {
  const sdk = /EXTENSION_SDK_VERSION\s*=\s*(['"])(.*?)\1/u.exec(source)?.[2];
  const wire = /SERVICE_WIRE_VERSION\s*=\s*(\d+)/u.exec(source)?.[1];
  assert.ok(sdk && wire, 'Compatibility declarations missing from source');
  return { sdk, wire: Number(wire) };
}
export async function assertInstalledFresh() {
  const source = await sourceCompatibility();
  assert.equal(EXTENSION_SDK_VERSION, source.sdk, 'Stale loaded SDK compatibility');
  assert.equal(SERVICE_WIRE_VERSION, source.wire, 'Stale loaded wire compatibility');
  const distribution = resolve(root, 'apps/host/dist'), artifact = JSON.parse(await readFile(resolve(distribution, 'artifact.json'), 'utf8'));
  assert.equal(artifact.sourceRevision, execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), 'Stale installed source revision');
  assert.equal(artifact.lockSha256, hash(await readFile(resolve(root, 'package-lock.json'))), 'Stale installed dependency lock');
  assert.equal(artifact.extensionSdkVersion, EXTENSION_SDK_VERSION); assert.equal(artifact.wireVersion, SERVICE_WIRE_VERSION);
  const graph = JSON.parse(await readFile(resolve(distribution, 'runtime-graph.json'), 'utf8')), sources = new Set();
  for (const output of Object.keys(graph.outputs)) {
    const path = resolve(root, output), asset = artifact.assets.find(value => value.path === relative(distribution, path));
    assert.ok(asset, `Installed output lacks artifact binding: ${output}`);
    assert.equal(hash(await readFile(path)), asset.sha256, `Installed output changed: ${output}`);
    if (output.endsWith('.map')) for (const source of await assertSourceMapFresh(path)) sources.add(source);
  }
  for (const path of ['apps/host/src/main.ts', 'apps/host/src/control.ts', 'apps/host/src/refresh-jobs.ts', compatibilitySourcePath]) assert.ok(sources.has(path), `Missing installed source binding: ${path}`);
}
