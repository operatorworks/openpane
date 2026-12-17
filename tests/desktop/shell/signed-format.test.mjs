import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, createHash, verify } from 'node:crypto';
import { test } from 'node:test';
import { canonicalJson, compareUiRevision } from '@openpane/core';
import { artifactHash, artifactSigningBytes, revisionSigningBytes, verifyShellRelease, verifyUiRevision,
  parseShellArtifact, parseUiRevision, sha256, verifyShellAssets, createTrustedLoader, isVerifiedExperience,
  browserBridge, validateWindowRequest, validateKeychainSlot, validateKeychainWrite, validateNotification, validateShare, SHELL_LIMITS } from '@openpane/shell';

const keys = () => {
  const pair = generateKeyPairSync('ed25519');
  return { ...pair, hex: pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex') };
};
const releaseKey = keys(), selectionKey = keys();
const bytes = new TextEncoder().encode('export default 42;');
const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
const descriptor = () => ({ version: 1, entry: 'app.js', assets: [{ path: 'app.js', mime: 'text/javascript', bytes: bytes.length, sha256: sha256(bytes) }], libraryPinDigest: 'a'.repeat(64), bridgeAbi: 1 });
const signRevision = input => ({ ...input, signature: sign(null, revisionSigningBytes(input), selectionKey.privateKey).toString('hex') });
const revision = (overrides = {}) => signRevision({ version: 1, installationId: 'install', profileId: 'profile', recoveryEpoch: 2, sequence: 5, shellArtifactHash: artifactHash(descriptor()), experienceHash: null, contractVersions: { core: 1, shell: 1, bridge: 1 }, signature: '0'.repeat(128), ...overrides });
const release = () => ({ artifact: descriptor(), artifactHash: artifactHash(descriptor()), signature: sign(null, artifactSigningBytes(descriptor()), releaseKey.privateKey).toString('hex') });
const resources = () => [{ path: 'app.js', mime: 'text/javascript', bytes: bytes.slice(), kind: 'file', redirected: false }];
const loader = (parser = value => value) => createTrustedLoader({ releasePublicKey: releaseKey.hex, selectionPublicKey: selectionKey.hex, installationId: 'install', profileId: 'profile', parseExperienceBundle: parser });
const context = (rev = revision(), position = 1) => ({ revision: rev, cursor: { position, deliveryGeneration: position } });

test('frozen canonical domain bytes, Node crypto interoperability and detached release', () => {
  assert.equal(Buffer.from(artifactSigningBytes(descriptor())).toString(), 'OpenPane/ShellArtifactV1\0' + canonicalJson(descriptor()));
  assert.equal(artifactHash(descriptor()), createHash('sha256').update(artifactSigningBytes(descriptor())).digest('hex'));
  assert(verify(null, revisionSigningBytes(revision()), selectionKey.publicKey, Buffer.from(revision().signature, 'hex')));
  assert.deepEqual(verifyShellRelease(release(), releaseKey.hex), release());
  assert.deepEqual(verifyUiRevision(revision(), selectionKey.hex), revision());
  assert.throws(() => verifyShellRelease(release(), selectionKey.hex));
  assert.throws(() => verifyUiRevision(revision(), releaseKey.hex));
  assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256('☃\ud800😀'), createHash('sha256').update('☃\ud800😀').digest('hex'));
});
for (const [field, value] of [['path', 'renamed.js'], ['mime', 'application/json'], ['bytes', bytes.length + 1], ['sha256', 'b'.repeat(64)]]) {
  test(`single asset ${field} change refuses the signed release`, () => {
    const candidate = release(); candidate.artifact.assets[0][field] = value;
    if (field === 'path') candidate.artifact.entry = value;
    assert.throws(() => verifyShellRelease(candidate, releaseKey.hex));
  });
}
for (const [field, value] of [['sequence', 6], ['recoveryEpoch', 3], ['installationId', 'other'], ['profileId', 'other'], ['shellArtifactHash', 'c'.repeat(64)], ['experienceHash', 'd'.repeat(64)], ['signature', '0'.repeat(128)]]) {
  test(`single revision ${field} change refuses signature`, () => assert.throws(() => verifyUiRevision({ ...revision(), [field]: value }, selectionKey.hex)));
}

test('reject unknown versions, fields, unsafe counters and missing epoch', () => {
  for (const change of [{ version: 2 }, { bridgeAbi: 2 }, { unknown: true }]) assert.throws(() => parseShellArtifact({ ...descriptor(), ...change }));
  for (const change of [{ version: 2 }, { contractVersions: { core: 1, shell: 2, bridge: 1 } }, { contractVersions: { core: 1, shell: 1, bridge: 1, unknown: 1 } }, { recoveryEpoch: undefined }, { sequence: -1 }, { sequence: 2 ** 53 }, { unexpected: true }]) assert.throws(() => parseUiRevision({ ...revision(), ...change }));
});
for (const path of ['../app.js', '/app.js', 'a/../app.js', 'a/./app.js', 'a//app.js', 'app.js/', 'app.js?x', 'app.js#x', 'a%2fapp.js', 'a\\app.js', 'https://a/app.js', 'a\0.js', 'a./app.js']) {
  test(`reject unsafe path ${JSON.stringify(path)}`, () => assert.throws(() => parseShellArtifact({ ...descriptor(), entry: path, assets: [{ ...descriptor().assets[0], path }] })));
}
test('closed inventory, duplicate and case aliases, file-directory collisions', () => {
  const artifact = descriptor();
  for (const path of ['app.js', 'APP.js', 'app.js/icon.png']) assert.throws(() => parseShellArtifact({ ...artifact, assets: [...artifact.assets, { path, mime: path.endsWith('png') ? 'image/png' : 'text/javascript', bytes: 0, sha256: 'a'.repeat(64) }] }));
  for (const change of [{ kind: 'symlink' }, { redirected: true }, { mime: 'text/html' }, { path: 'foreign.js' }, { bytes: bytes.slice(1) }, { bytes: bytes.map((b, i) => i ? b : b ^ 1) }]) assert.throws(() => verifyShellAssets(artifact, [{ ...resources()[0], ...change }]));
  assert.throws(() => verifyShellAssets(artifact, []));
  assert.throws(() => verifyShellAssets(artifact, [...resources(), ...resources()]));
  const source = resources(), checked = verifyShellAssets(artifact, source); source[0].bytes.fill(0);
  assert.deepEqual(checked.get('app.js'), bytes);
});
test('format capacities enforce per asset, total and count boundaries', () => {
  const asset = (i, size) => ({ path: `a${i}.png`, mime: 'image/png', bytes: size, sha256: 'a'.repeat(64) });
  const input = descriptor(); input.assets[0].bytes = 0;
  assert.doesNotThrow(() => parseShellArtifact({ ...input, assets: [...input.assets, ...Array.from({ length: 4 }, (_, i) => asset(i, SHELL_LIMITS.assetBytes))] }));
  assert.throws(() => parseShellArtifact({ ...input, assets: [...input.assets, asset(0, SHELL_LIMITS.assetBytes + 1)] }));
  assert.throws(() => parseShellArtifact({ ...input, assets: [...input.assets, ...Array.from({ length: 5 }, (_, i) => asset(i, SHELL_LIMITS.assetBytes))] }));
  assert.doesNotThrow(() => parseShellArtifact({ ...input, assets: [...input.assets, ...Array.from({ length: 255 }, (_, i) => asset(i, 0))] }));
  assert.throws(() => parseShellArtifact({ ...input, assets: [...input.assets, ...Array.from({ length: 256 }, (_, i) => asset(i, 0))] }));
});
test('epoch ordering resets despite smaller sequence; stale epoch and cursor refuse', () => {
  const trusted = loader(), current = context();
  assert.equal(compareUiRevision(revision({ recoveryEpoch: 3, sequence: 0 }), revision()), 1);
  assert.throws(() => trusted.feed({ kind: 'change', context: context(revision({ recoveryEpoch: 3, sequence: 0 }), 0) }, current));
  assert.equal(trusted.feed({ kind: 'reset', context: context(revision({ recoveryEpoch: 3, sequence: 0 }), 0) }, current).context.revision.recoveryEpoch, 3);
  assert.throws(() => trusted.feed({ kind: 'snapshot', context: context(revision({ recoveryEpoch: 1, sequence: 999 })) }, current));
  assert.throws(() => trusted.feed({ kind: 'change', context: context(revision(), 0) }, current));
  assert.throws(() => trusted.context({ ...current, cursor: { ...current.cursor, recoveryEpoch: 2 } }));
  assert.throws(() => trusted.context(context(revision({ profileId: 'foreign' }))));
  assert.throws(() => trusted.feed({ kind: 'change', context: context(revision({ experienceHash: 'a'.repeat(64) })) }, current));
});
test('feed refresh and selection advances require a strictly advancing position', () => {
  const trusted = loader(), current = context(revision(), 4);
  for (const kind of ['change', 'snapshot', 'reset']) {
    for (const nextRevision of [current.revision, revision({ sequence: 6 })]) {
      for (const deliveryGeneration of [4, 5]) {
        const next = { revision: nextRevision, cursor: { position: 4, deliveryGeneration } };
        if (nextRevision === current.revision && deliveryGeneration === 4) {
          assert.deepEqual(trusted.feed({ kind, context: next }, current), { kind, context: next });
        } else assert.throws(() => trusted.feed({ kind, context: next }, current), /Stale shell cursor/);
        const advanced = { ...next, cursor: { position: 5, deliveryGeneration } };
        assert.deepEqual(trusted.feed({ kind, context: advanced }, current).context, advanced);
      }
    }
    for (const cursor of [{ position: 3, deliveryGeneration: 5 }, { position: 5, deliveryGeneration: 3 }]) {
      assert.throws(() => trusted.feed({ kind, context: { ...current, cursor } }, current), /Stale shell cursor/);
    }
  }
  for (const kind of ['snapshot', 'reset']) {
    const reset = context(revision({ recoveryEpoch: 3, sequence: 0 }), 0);
    assert.deepEqual(trusted.feed({ kind, context: reset }, current).context, reset);
  }
});
test('feed validates both current cursor fields as counts, including before an epoch reset', () => {
  const trusted = loader(), current = context();
  for (const field of ['position', 'deliveryGeneration']) {
    for (const invalid of [-1, 0.5, NaN, Infinity, 2 ** 53, '1', undefined, null]) {
      const malformed = { ...current, cursor: { ...current.cursor, [field]: invalid } };
      for (const next of [context(revision(), 2), context(revision({ recoveryEpoch: 3, sequence: 0 }), 0)]) {
        assert.throws(() => trusted.feed({ kind: 'snapshot', context: next }, malformed));
      }
      assert.throws(() => trusted.context(malformed));
    }
  }
});
test('trusted loader validates executable and selected hashes before returning resources', () => {
  const trusted = loader();
  assert.equal(trusted.executable(revision(), release(), resources()).assets.size, 1);
  assert.throws(() => trusted.executable(revision({ shellArtifactHash: 'a'.repeat(64) }), release(), resources()));
  assert.throws(() => trusted.experience(revision(), {}));
  assert(!isVerifiedExperience({ bundle: {}, revision: revision() }));
});
test('bridge is bounded, scoped and browser reports unsupported for every method', async () => {
  assert.equal(validateKeychainSlot('shell.preferences'), 'shell.preferences');
  for (const slot of ['provider', 'owner-token', 'shell.owner', '../shell.preferences']) assert.throws(() => validateKeychainSlot(slot));
  assert.throws(() => validateKeychainWrite('shell.preferences', 'x'.repeat(16_385)));
  assert.throws(() => validateNotification({ title: 't', body: 'x'.repeat(4097) }));
  assert.throws(() => validateShare({ text: 'x'.repeat(16_385) }));
  const profile = { installationId: 'install', profileId: 'profile' };
  const request = { profile, scope: { hostId: 'host', conversationId: 'chat' }, transitionId: 'transition', geometry: { width: 600, height: 660 }, policy: { titlebar: 'native', resizable: true } };
  assert.deepEqual(validateWindowRequest(request, profile), request);
  for (const change of [{ scope: 'url' }, { url: 'https://example.invalid' }, { geometry: { width: 0, height: 660 } }, { profile: { ...profile, profileId: 'other' } }]) assert.throws(() => validateWindowRequest({ ...request, ...change }, profile));
  const bridge = browserBridge(); assert.deepEqual(bridge.capabilities, []);
  for (const result of await Promise.all([bridge.keychain.read('shell.preferences'), bridge.keychain.write('shell.preferences', 'x'), bridge.notify({ title: 't', body: 'b' }), bridge.share({ text: 't' }), bridge.openWindow(request)])) assert.equal(result.kind, 'unsupported');
});
test('portable verification with WebCrypto, TextEncoder and Service Worker absent', () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'crypto'), encoder = globalThis.TextEncoder;
  try {
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true }); globalThis.TextEncoder = undefined;
    assert.equal(globalThis.navigator?.serviceWorker, undefined);
    assert.equal(loader().executable(revision(), release(), resources()).assets.size, 1);
  } finally {
    if (saved) Object.defineProperty(globalThis, 'crypto', saved); else delete globalThis.crypto;
    globalThis.TextEncoder = encoder;
  }
});

test('signed descriptor preserves asset order and pins the library digest', () => {
  const first = descriptor();
  first.assets.push({ path: 'style.css', mime: 'text/css', bytes: 0, sha256: sha256('') });
  const signed = { artifact: first, artifactHash: artifactHash(first), signature: sign(null, artifactSigningBytes(first), releaseKey.privateKey).toString('hex') };
  assert.throws(() => verifyShellRelease({ ...signed, artifact: { ...first, assets: [...first.assets].reverse() } }, releaseKey.hex));
  assert.throws(() => verifyShellRelease({ ...signed, artifact: { ...first, libraryPinDigest: 'b'.repeat(64) } }, releaseKey.hex));
  assert.throws(() => verifyShellRelease({ ...signed, signature: '0'.repeat(128) }, releaseKey.hex));
});
test('only trusted parsing and matching signed digest construct immutable VerifiedExperience', async () => {
  const { createExperienceBundle, parseExperienceBundle } = await import('@openpane/shell/experience');
  const manifest = { schemaVersion: 2, id: 'example', label: 'Example', theme: { density: 'comfortable', mode: 'system', light: {}, dark: {} },
    presentation: { home: { kind: 'stack', panes: ['conversations', 'conversation'] }, transcript: 'bubbles', navigation: 'rail', chats: 'inline', chatWindow: { width: 640, height: 720, titlebar: 'native', title: 'conversation' } }, stylesheet: null, assets: [] };
  const bundle = createExperienceBundle(manifest, null, []), selected = revision({ experienceHash: bundle.digest });
  const trusted = loader(parseExperienceBundle), result = trusted.experience(selected, bundle);
  assert(isVerifiedExperience(result));
  assert(!isVerifiedExperience({ ...result }));
  assert(Object.isFrozen(result.bundle.manifest));
  bundle.manifest.label = 'Changed';
  assert.equal(result.bundle.manifest.label, 'Example');
  assert.throws(() => trusted.experience(selected, bundle));
  assert.throws(() => trusted.experience(revision({ experienceHash: 'c'.repeat(64) }), result.bundle));
});
test('epoch is mandatory on operations, actions and ACKs; stale epoch cannot match new delivery', async () => {
  const { parseOperationIdentity, parseActionIdentity, parseAcknowledgement, assertCurrentOperation, assertCurrentAcknowledgement } = await import('@openpane/shell');
  const operation = { installationId: 'install', profileId: 'profile', recoveryEpoch: 2, operationId: 'operation' };
  const action = { ...operation, scope: { hostId: 'host', conversationId: 'chat' }, surfaceId: 'surface', surfaceRevision: 1, actionId: 'click' };
  const current = context(), document = { documentId: 'document', incarnation: 'incarnation' };
  const { signature: _signature, contractVersions: _versions, version: _version, ...identity } = current.revision;
  const ack = { ...identity, deliveryGeneration: 1, ...document, visual: 'painted', placement: 'placed' };
  assert.deepEqual(parseAcknowledgement(ack), ack);
  assert.doesNotThrow(() => assertCurrentOperation(parseOperationIdentity(operation), current));
  assert.doesNotThrow(() => assertCurrentOperation(parseActionIdentity(action), current));
  assert.deepEqual(assertCurrentAcknowledgement(ack, current, document), ack);
  for (const [parse, value] of [[parseOperationIdentity, operation], [parseActionIdentity, action], [parseAcknowledgement, ack]]) {
    const { recoveryEpoch: _epoch, ...missing } = value;
    assert.throws(() => parse(missing));
  }
  assert.equal(parseActionIdentity(action).recoveryEpoch, 2);
  for (const value of [operation, action]) assert.throws(() => assertCurrentOperation({ ...value, recoveryEpoch: 1 }, current));
  for (const change of [{ recoveryEpoch: 1 }, { sequence: 999 }, { deliveryGeneration: 0 }, { profileId: 'foreign' }, { incarnation: 'departed' }]) assert.throws(() => assertCurrentAcknowledgement({ ...ack, ...change }, current, document));
});
test('closed executable rejects unbundled dependencies, workers and malformed UTF-8', async () => {
  const { validateClosedExecutable } = await import('@openpane/shell');
  for (const source of ["import 'remote';", "export * from './other.js';", "export { x } from './other.js';", "const next = import('./other.js');", "new Worker('worker.js');", "new globalThis.SharedWorker('worker.js');", "importScripts('worker.js');"]) assert.throws(() => validateClosedExecutable(new TextEncoder().encode(source)));
  for (const invalid of [[0xff], [0xc0, 0x80], [0xe0, 0x80, 0x80], [0xed, 0xa0, 0x80], [0xf4, 0x90, 0x80, 0x80]]) assert.throws(() => validateClosedExecutable(Uint8Array.from(invalid)));
  validateClosedExecutable(new TextEncoder().encode("const unicode = '☃😀'; export { unicode }; // import('not code')"));
});

for (const [name, input] of [
  ['Uint8Array', bytes => new Uint8Array(bytes)],
  ['Buffer', bytes => Buffer.from(bytes)],
  ['subarray', bytes => { const backing = new Uint8Array(bytes.length + 8); backing.set(bytes, 4); return backing.subarray(4, 4 + bytes.length); }],
]) test(`closed executable rechecks changed ${name} bytes after successful validation`, async () => {
  const { validateClosedExecutable } = await import('@openpane/shell');
  const valid = new TextEncoder().encode(`const subject${name} = Object;`);
  const invalid = new TextEncoder().encode(`const subject${name} = Worker;`);
  assert.equal(valid.length, invalid.length);
  const bytes = input(valid);
  validateClosedExecutable(bytes);
  validateClosedExecutable(input(valid));
  bytes.set(invalid);
  for (let attempt = 0; attempt < 2; attempt++) assert.throws(() => validateClosedExecutable(bytes), /workers are unsupported/);
  validateClosedExecutable(valid);
  bytes.set(valid);
  validateClosedExecutable(bytes);
  bytes[bytes.length - 1] = 0xff;
  for (let attempt = 0; attempt < 2; attempt++) assert.throws(() => validateClosedExecutable(bytes), /Invalid shell UTF-8/);
});

test('closed executable retains validation rules while switching successful inputs', async () => {
  const { validateClosedExecutable } = await import('@openpane/shell');
  for (const source of ['const subject = Object;', 'const subject = Number;', 'const subject = Object;']) {
    const bytes = new TextEncoder().encode(source);
    validateClosedExecutable(bytes);
    validateClosedExecutable(bytes.slice());
    bytes[bytes.length - 1] = 0x23;
    for (let attempt = 0; attempt < 2; attempt++) assert.throws(() => validateClosedExecutable(bytes), SyntaxError);
  }
});

test('closed executable refuses worker references before aliasing', async () => {
  const { validateClosedExecutable } = await import('@openpane/shell');
  const check = source => validateClosedExecutable(new TextEncoder().encode(source));
  for (const name of ['Worker', 'SharedWorker', 'importScripts', 'serviceWorker', 'paintWorklet', 'audioWorklet', 'layoutWorklet', 'animationWorklet']) {
    for (const source of [
      `const alias = ${name};`,
      `const alias = globalThis.${name};`,
      `const alias = globalThis["${name}"];`,
      `const { ${name}: alias } = globalThis;`,
      `const { ["${name}"]: alias } = globalThis;`,
      `const { "${name}": alias } = globalThis;`,
    ]) assert.throws(() => check(source), /workers are unsupported/, source);
  }
  for (const source of [
    'const BackgroundWorker = globalThis.Worker; export const make = () => new BackgroundWorker("w.js");',
    'navigator.serviceWorker.register("w.js");',
    'CSS.paintWorklet.addModule("w.js");',
    'context.audioWorklet.addModule("w.js");',
    'CSS.layoutWorklet.addModule("w.js");',
    'CSS.animationWorklet.addModule("w.js");',
  ]) assert.throws(() => check(source), /workers are unsupported/, source);
  assert.doesNotThrow(() => check('const label = "Worker"; const model = { title: label }; export const make = () => model.title;'));
});

test('binary asset signatures must match their signed MIME', () => {
  const samples = [
    ['icon.png', 'image/png', pngBytes],
    ['photo.jpg', 'image/jpeg', Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])],
    ['photo.jpeg', 'image/jpeg', Uint8Array.from([0xff, 0xd8, 0xff, 0xe1])],
    ['icon.webp', 'image/webp', Uint8Array.from([0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])],
    ['font.woff2', 'font/woff2', Uint8Array.from([0x77, 0x4f, 0x46, 0x32])],
  ];
  const check = (path, mime, data) => {
    const files = [...resources(), { path, mime, bytes: data, kind: 'file', redirected: false }];
    const artifact = { ...descriptor(), assets: files.map(file => ({ path: file.path, mime: file.mime, bytes: file.bytes.length, sha256: sha256(file.bytes) })) };
    const signed = { artifact, artifactHash: artifactHash(artifact), signature: sign(null, artifactSigningBytes(artifact), releaseKey.privateKey).toString('hex') };
    return verifyShellAssets(verifyShellRelease(signed, releaseKey.hex).artifact, files);
  };
  for (const [path, mime, data] of samples) {
    assert.doesNotThrow(() => check(path, mime, data));
    assert.throws(() => check(path, mime, new TextEncoder().encode('GIF89a')), /binary MIME mismatch/);
    for (let length = 0; length < (mime === 'image/png' ? 8 : mime === 'image/jpeg' ? 3 : data.length); length++) {
      assert.throws(() => check(path, mime, data.slice(0, length)), /binary MIME mismatch/);
    }
    for (const [, otherMime, otherData] of samples) {
      if (otherMime !== mime) assert.throws(() => check(path, mime, otherData), /binary MIME mismatch/);
    }
  }
  const webp = samples[3];
  const riffOnly = webp[2].slice(); riffOnly[8] = 0;
  assert.throws(() => check(webp[0], webp[1], riffOnly), /binary MIME mismatch/);
});

test('verified bytes own their storage even when resources are Node Buffers', () => {
  const source = resources();
  source[0].bytes = Buffer.from(bytes);
  const checked = verifyShellAssets(descriptor(), source);
  source[0].bytes.write('import "evil.js";');
  assert.deepEqual(checked.get('app.js'), bytes);
  assert.equal(checked.size, descriptor().assets.length);
});

test('resource inventory requires a real array and full declared coverage', () => {
  const fake = { length: 1, *[Symbol.iterator]() {} };
  assert.throws(() => verifyShellAssets(descriptor(), fake), /inventory/);
  const incomplete = resources();
  incomplete[Symbol.iterator] = function* () {};
  assert.throws(() => verifyShellAssets(descriptor(), incomplete), /inventory/);
  const duplicate = descriptor();
  duplicate.assets.push({ path: 'icon.png', mime: 'image/png', bytes: 0, sha256: sha256('') });
  assert.throws(() => verifyShellAssets(duplicate, [...resources(), ...resources()]), /resource/);
});

test('case folded file ancestors and directory aliases collide in either asset order', () => {
  const image = path => ({ path, mime: 'image/png', bytes: 0, sha256: sha256('') });
  for (const additions of [[image('APP.js/icon.png')], [image('Dir/a.png'), image('dir/b.png')], [image('Dir/sub/a.png'), image('dir/sub/b.png')], [image('Dir/Sub/a.png'), image('Dir/sub/b.png')]]) {
    const assets = [...descriptor().assets, ...additions];
    for (const order of [assets, [...assets].reverse()]) assert.throws(() => parseShellArtifact({ ...descriptor(), assets: order }), /collision/);
  }
  assert.doesNotThrow(() => parseShellArtifact({ ...descriptor(), assets: [...descriptor().assets, image('Dir/a.png'), image('Dir/b.png')] }));
});

test('MIME requires a last-segment extension and never inherits prototype entries', () => {
  for (const [path, mime] of [['js', 'text/javascript'], ['png', 'image/png'], ['nested/png', 'image/png'], ['nested.png/png', 'image/png'], ['foo.toString', Object.prototype.toString], ['foo.constructor', Object], ['foo.__proto__', Object.prototype]]) {
    const candidate = descriptor();
    if (mime === 'text/javascript') {
      candidate.entry = path;
      candidate.assets[0].path = path;
    } else candidate.assets.push({ path, mime, bytes: 0, sha256: sha256('') });
    assert.throws(() => parseShellArtifact(candidate), /MIME/);
  }
});

test('trusted loader requires separate release and selection authorities', () => {
  const policy = { releasePublicKey: releaseKey.hex, selectionPublicKey: releaseKey.hex, installationId: 'install', profileId: 'profile', parseExperienceBundle: value => value };
  assert.throws(() => createTrustedLoader(policy), /keys must differ/);
  assert.doesNotThrow(() => createTrustedLoader({ ...policy, selectionPublicKey: selectionKey.hex }));
});

function stylesheetFixture(css, extras = []) {
  const stylesheet = new TextEncoder().encode(css);
  const files = [...resources(), { path: 'styles/theme.css', mime: 'text/css', bytes: stylesheet, kind: 'file', redirected: false }, ...extras];
  return {
    artifact: { ...descriptor(), assets: files.map(file => ({ path: file.path, mime: file.mime, bytes: file.bytes.length, sha256: sha256(file.bytes) })) },
    files,
  };
}
function verifyStylesheet(css, extras) {
  const { artifact, files } = stylesheetFixture(css, extras);
  // These are signed, hash-matching bytes; graph checks must still refuse them.
  const signed = { artifact, artifactHash: artifactHash(artifact), signature: sign(null, artifactSigningBytes(artifact), releaseKey.privateKey).toString('hex') };
  return verifyShellAssets(verifyShellRelease(signed, releaseKey.hex).artifact, files);
}

test('signed stylesheets refuse missing, remote, absolute and escaping URL dependencies', () => {
  for (const target of ['./missing.png', '../../etc/x.png', 'https://example.invalid/x.png', '//example.invalid/x.png', '/x.png', 'data:image/png;base64,AA==', 'file:///x.png', '..\\\\x.png', '%2e%2e/x.png']) {
    for (const value of [`url("${target}")`, `URL('${target}')`, `url(${target})`]) {
      assert.throws(() => verifyStylesheet(`body { background: ${value}; }`), undefined, value);
    }
  }
  for (const name of ['u\\72l', 'u\\72 l', '\\75 rl']) assert.throws(() => verifyStylesheet(`body { background: ${name}("https://example.invalid/x.png"); }`));
  assert.throws(() => verifyStylesheet('body { background: image-set("https://example.invalid/x.png" 1x); }'));
});

test('signed stylesheet imports must resolve to declared local assets', () => {
  for (const target of ['./missing.css', '../../other.css', 'https://example.invalid/theme.css', '//example.invalid/theme.css', '/theme.css', 'data:text/css,body{}']) {
    for (const statement of [`@import "${target}";`, `@IMPORT url('${target}') screen;`]) {
      assert.throws(() => verifyStylesheet(statement), undefined, statement);
    }
  }
  assert.throws(() => verifyStylesheet('@im\\70ort "https://example.invalid/x.css";'));
});

test('image references must be literal and declared, including substitutions stored in custom properties', () => {
  const image = { path: 'styles/icon.png', mime: 'image/png', bytes: pngBytes, kind: 'file', redirected: false };
  for (const name of ['image-set', '-webkit-image-set']) {
    for (const substitution of ['var(--image)', 'env(image)', 'attr(data-image type(<url>))', 'future-image(--image)', 'type(var(--type))']) {
      assert.throws(() => verifyStylesheet(`:root { --image: "/undeclared.png"; } body { background: ${name}(${substitution} 1x); }`), /Nonliteral/);
      assert.throws(() => verifyStylesheet(`:root { --background: ${name}(${substitution} 1x); } body { background: var(--background); }`), /Nonliteral/);
    }
    assert.throws(() => verifyStylesheet(`body { background: ${name}("missing.png" 1x); }`), /Undeclared/);
    assert.doesNotThrow(() => verifyStylesheet(`body { background: ${name}("icon.png" 1x, url(icon.png) 2x type("image/png")); }`, [image]));
  }
  for (const target of ['"/undeclared.png"', 'missing.png', 'var(--image)', '"icon.png", "missing.png"']) {
    assert.throws(() => verifyStylesheet(`body { background: src(${target}); }`));
  }
  assert.doesNotThrow(() => verifyStylesheet(':root { --image: src("icon.png"); } body { background: var(--image); mask: SRC(icon.png); }', [image]));
});

test('URL and src arguments reject comments and invalid unquoted token characters in every case', () => {
  const image = { path: 'styles/icon.png', mime: 'image/png', bytes: pngBytes, kind: 'file', redirected: false };
  for (const name of ['URL', 'url', 'uRl', 'src', 'SRC', 'sRc']) {
    for (const argument of ['icon.png/**/', '/**/icon.png', 'icon/**/.png', '"icon.png"/**/', '/**/"icon.png"', 'icon.png,', 'icon.png(', 'icon.png"', "icon.png'", 'icon.png\u0001']) {
      assert.throws(() => verifyStylesheet(`body { background: ${name}(${argument}); }`, [image]), undefined, `${name}(${argument})`);
    }
    for (const argument of ['icon.png', ' icon.png ', '"icon.png"', "'icon.png'"]) {
      assert.doesNotThrow(() => verifyStylesheet(`body { background: ${name}(${argument}); }`, [image]));
    }
  }
});

test('unquoted URL comment delimiters cannot hide bad strings or imports from the scanner', () => {
  for (const name of ['url', 'URL', 'uRl']) {
    for (const body of [
      'body { --a: "hidden\n; background-image: url("/undeclared.png"); --b: "\n; }',
      '@unknown "hidden\n; @import "/undeclared.css"; @other "\n;',
    ]) {
      assert.throws(() => verifyStylesheet(`${name}(a/*) {}\n${body}\n${name}(*/) {}`), /Invalid shell CSS URL/);
    }
  }
});

test('stylesheets reject bad strings before parsing declarations, at-rules or selectors', () => {
  for (const newline of ['\n', '\r', '\f', '\r\n']) {
    for (const quote of ['"', "'"]) {
      for (const css of [
        `body { --a: ${quote}hidden${newline}; background: url(${quote}/undeclared.png${quote}); --b: ${quote}${newline}; }`,
        `@unknown ${quote}hidden${newline}; @import ${quote}/undeclared.css${quote}; @other ${quote}${newline};`,
        `a[x=${quote}${newline}] {} body { background: url(/undeclared.png); } a[y=${quote}${newline}] {}`,
      ]) assert.throws(() => verifyStylesheet(css), /Newline in shell CSS string/);
      // A backslash escapes one character; two backslashes leave a raw newline.
      assert.throws(() => verifyStylesheet(`body { content: ${quote}a\\\\${newline}b${quote}; }`), /Newline in shell CSS string/);
      assert.doesNotThrow(() => verifyStylesheet(`body { content: ${quote}a\\${newline}b${quote}; }`));
    }
  }
  assert.doesNotThrow(() => verifyStylesheet('/* "\n */ body { content: "a\\\"b"; }\n'));
  for (const css of ['body { content: "unterminated; }', '/* unterminated', 'body\0 {}', 'b\\6f dy {}']) assert.throws(() => verifyStylesheet(css));
});

test('stylesheet graph accepts declared sibling and parent assets and checks imported CSS too', () => {
  const file = (path, mime, text) => ({ path, mime, bytes: typeof text === 'string' ? new TextEncoder().encode(text) : text, kind: 'file', redirected: false });
  const extras = [file('styles/base.css', 'text/css', '.base { color: red; }'), file('icon.png', 'image/png', pngBytes), file('styles/font.woff2', 'font/woff2', Uint8Array.from([0x77, 0x4f, 0x46, 0x32]))];
  assert.equal(verifyStylesheet('@import "./base.css"; @import url(base.css) screen; body { background: url("../icon.png"); content: "url(missing.png)"; } @font-face { src: url(font.woff2); } /* url(missing.png) */', extras).size, 5);
  extras[0] = file('styles/base.css', 'text/css', '.base { background: url(missing.png); }');
  assert.throws(() => verifyStylesheet('@import "base.css";', extras), /Undeclared/);
});

test('public window geometry matches native and experience boundaries', () => {
  const profile = { installationId: 'install', profileId: 'profile' };
  const request = { profile, scope: { hostId: 'host', conversationId: 'chat' }, transitionId: 'transition', policy: { titlebar: 'native', resizable: true } };
  for (const width of [360, 1600]) for (const height of [480, 1200]) {
    const value = { ...request, geometry: { width, height } };
    assert.deepEqual(validateWindowRequest(value, profile), value);
  }
  for (const geometry of [{ width: 359, height: 660 }, { width: 1601, height: 660 }, { width: 2000, height: 660 }, { width: 600, height: 479 }, { width: 600, height: 1201 }]) {
    assert.throws(() => validateWindowRequest({ ...request, geometry }, profile), /window policy/);
  }
});

for (const [path, mime] of [['asset.txt', 'text/plain'], ['nested.dir/client', 'application/octet-stream']]) {
  test(`inert ${path} is signed, byte checked, and cannot become the entry`, () => {
    // Deliberately neither valid JS nor UTF-8: inert resources are never decoded.
    const data = Uint8Array.from([0xff, 0, 0x7b, 0x3b]);
    const file = { path, mime, bytes: data, kind: 'file', redirected: false };
    const artifact = descriptor();
    artifact.assets.push({ path, mime, bytes: data.length, sha256: sha256(data) });
    const signed = { artifact, artifactHash: artifactHash(artifact), signature: sign(null, artifactSigningBytes(artifact), releaseKey.privateKey).toString('hex') };
    assert.deepEqual(verifyShellRelease(signed, releaseKey.hex).artifact, artifact);
    assert.deepEqual(verifyShellAssets(artifact, [...resources(), file]).get(path), data);
    assert.throws(() => verifyShellAssets(artifact, [...resources(), { ...file, bytes: data.map(b => b ^ 1) }]), /hash/);
    assert.throws(() => parseShellArtifact({ ...artifact, entry: path }), /one executable entry/);
    assert.throws(() => parseShellArtifact({ ...artifact, assets: [artifact.assets[1]], entry: path }), /one executable entry/);
    for (const wrong of ['text/javascript', 'text/css', 'application/json']) {
      assert.throws(() => parseShellArtifact({ ...artifact, assets: [artifact.assets[0], { ...artifact.assets[1], mime: wrong }] }), /MIME/);
    }
  });
}
test('unknown extensions remain refused even when declared inert', () => {
  for (const path of ['asset.bin', 'asset.unknown', 'asset.TXT', 'dir.txt/client.unknown']) {
    for (const mime of ['application/octet-stream', 'text/plain']) {
      assert.throws(() => parseShellArtifact({ ...descriptor(), assets: [...descriptor().assets, { path, mime, bytes: 0, sha256: sha256('') }] }), /MIME/);
    }
  }
});
test('stylesheet references to declared inert assets resolve without interpreting their bytes', () => {
  const extras = [
    { path: 'asset.txt', mime: 'text/plain', bytes: Uint8Array.from([0xff]), kind: 'file', redirected: false },
    { path: 'styles/client', mime: 'application/octet-stream', bytes: Uint8Array.from([0xff]), kind: 'file', redirected: false },
  ];
  for (const name of ['url', 'URL', 'Url']) assert.equal(verifyStylesheet(`body { background: ${name}(../asset.txt?no-inline#part); mask: ${name}(client?no-inline#part); }`, extras).size, 4);
  for (const url of ['missing.txt', 'missing', '../../asset.txt', 'data:,client']) {
    assert.throws(() => verifyStylesheet(`body { background: url(${url}); }`, extras));
  }
});

test('nested dotfiles cannot disagree with served resource MIME', () => {
  for (const path of ['sub/.txt', 'sub/.js', 'sub/.hidden']) assert.throws(() => parseShellArtifact({ ...descriptor(), assets: [...descriptor().assets, { path, mime: 'text/plain', bytes: 0, sha256: sha256('') }] }), /Unsafe shell path/);
});
test('CSS terminal dot segments are directory URLs and never inventory files', () => {
  for (const path of ['../asset.txt/.', '../asset.txt/child/..']) for (const quote of ['', "'", '"']) {
    assert.throws(() => verifyStylesheet(`body { background: url(${quote}${path}${quote}); }`, [{path:'asset.txt', mime:'text/plain', bytes:new Uint8Array(), kind:'file', redirected:false}]), /Directory shell CSS reference/);
  }
});
