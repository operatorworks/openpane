import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createConversationStore } from '@openpane/react/store';
import { useConversation } from '@openpane/react/store-react';

test('public React store entries resolve while source paths stay private', async () => {
  assert.equal(typeof createConversationStore, 'function');
  assert.equal(typeof useConversation, 'function');
  await assert.rejects(import('@openpane/react/src/store/store.js'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
});

test('theme-only consumers and provider-only extensions do not require DOM peers', async () => {
  const react = JSON.parse(await readFile(new URL('../../packages/react/package.json', import.meta.url), 'utf8'));
  assert.deepEqual(react.peerDependenciesMeta['react-dom'], { optional: true });
  for (const name of ['crew', 'coworkers']) {
    const extension = JSON.parse(await readFile(new URL(`../../extensions/${name}/package.json`, import.meta.url), 'utf8'));
    assert.equal(extension.dependencies['@openpane/react'], undefined);
    assert.equal(extension.peerDependencies['@openpane/react'], react.version);
    assert.deepEqual(extension.peerDependenciesMeta['@openpane/react'], { optional: true });
  }
});


test('emitted theme entry bundles with the optional DOM peer absent', async () => {
  const { build } = await import('esbuild');
  await build({ stdin: { contents: "import * as theme from '@openpane/react/theme'; console.log(theme);", resolveDir: process.cwd() },
    bundle: true, platform: 'node', format: 'esm', write: false, external: ['react'], plugins: [{ name: 'absent-dom-peer', setup(builder) {
      builder.onResolve({ filter: /^react-dom(?:\/|$)/ }, () => { throw new Error('Optional DOM peer is absent'); });
    } }] });
});

test('React redistribution notices cover folded declarations and the bundled Lit closure', async () => {
  const notices = await readFile(new URL('../../packages/react/THIRD_PARTY_NOTICES.md', import.meta.url), 'utf8');
  const { reactBundledDependencies } = await import('../../scripts/lib/react-bundled-dependencies.mjs');
  for (const [name, version] of Object.entries({ ...reactBundledDependencies, '@ag-ui/core': '1.0.4' })) {
    assert.ok(notices.includes(`## ${name}@${version}\n`), `missing license for ${name}`);
  }
  const shim = notices.split('## @lit-labs/ssr-dom-shim@1.6.0\n')[1]?.split('\n## ')[0];
  assert.match(shim ?? '', /Redistribution and use in source and binary forms/);
  assert.match(shim ?? '', /THIS SOFTWARE IS PROVIDED/);
});

test('adapter qualification declares the shell contract it imports', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../packages/adapter-tests/package.json', import.meta.url), 'utf8'));
  const source = await readFile(new URL('../../packages/adapter-tests/src/source-commands.ts', import.meta.url), 'utf8');
  const imports = [...source.matchAll(/from ['"](@openpane\/[^/'"]+)(?:[^'"]*)['"]/gu)].map(match => match[1]);
  for (const name of imports) assert.ok(manifest.dependencies[name], `undeclared adapter input ${name}`);
});
