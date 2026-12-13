import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parseExtensionManifest } from '@openpane/sdk';
import { canonicalPaletteText, paletteColors, paletteExtension, paletteRoles, palettes, parsePaletteDocument, starterPalette } from '@openpane/core/tokens';

test('canonical identity ignores key order, label normalization and equivalent channel encodings', () => {
  const palette = starterPalette();
  const metadata = palette.$extensions[paletteExtension];
  const reverseRoles = group => Object.fromEntries(Object.entries(structuredClone(group)).reverse());
  const reordered = {
    color: { dark: reverseRoles(palette.color.dark), light: reverseRoles(palette.color.light) },
    $extensions: { [paletteExtension]: { label: '  Cafe\u0301  ', name: metadata.name, namespace: metadata.namespace } },
  };
  reordered.color.light.text = { $value: { hex: '#20242C', alpha: 1, colorSpace: 'srgb', components: [.125, .141, .173] } };
  const normalized = { ...palette, $extensions: { [paletteExtension]: { ...metadata, label: 'Café' } } };
  const canonical = canonicalPaletteText(parsePaletteDocument(reordered));
  assert.equal(canonical, canonicalPaletteText(normalized));
  const { light, dark } = JSON.parse(canonical).color;
  assert.deepEqual(Object.keys(light), ['$type', ...paletteRoles]);
  assert.deepEqual(Object.keys(dark), ['$type', ...paletteRoles]);
});

test('generated defaults keep all original bytes and feed the starter exchange', () => {
  const expected = {
    light: ['f8f9fb', 'ffffff', 'f0f2f5', '20242c', '596273', 'dce1e9', '737e90', '3655c7', 'ffffff', 'b42338', 'ffffff', '3655c7'],
    dark: ['15171c', '1d2027', '292e38', 'eef0f5', 'adb6c6', '3c4350', '8793a8', 'a9b9ff', '17214b', 'ffacb8', '47111b', 'a9b9ff'],
  };
  for (const mode of ['light', 'dark']) assert.deepEqual(paletteRoles.map(role => palettes[mode][role]), expected[mode].map(hex => '#' + hex));
  assert.deepEqual(paletteColors(starterPalette()), palettes);
  assert.doesNotThrow(() => parsePaletteDocument(JSON.parse(readFileSync(new URL('../../templates/customization/review-palette.json', import.meta.url)))));
});

for (const [label, modify, diagnostic] of [
  ['legacy format', doc => Object.assign(doc, { kind: 'openpane-palette' }), /unknown field/],
  ['missing color role', doc => delete doc.color.light.text, /required field/],
  ['unknown color role', doc => { doc.color.light.wallpaper = doc.color.light.text; }, /unknown field/],
  ['aliases', doc => { doc.color.light.text = '{color.dark.text}'; }, /aliases/],
  ['inheritance', doc => { doc.color.light.$extends = '{color.dark}'; }, /references/],
  ['external references', doc => { doc.color.light.text.$value.$ref = 'https://example.test/tokens'; }, /references/],
  ['transparent colors', doc => { doc.color.light.text.$value.alpha = 0.5; }, /opaque sRGB/],
  ['nonfinite channels', doc => { doc.color.light.text.$value.components[0] = NaN; }, /opaque sRGB/],
  ['out of range channels', doc => { doc.color.light.text.$value.components[0] = 1.01; }, /opaque sRGB/],
  ['inconsistent hex', doc => { doc.color.light.text.$value.hex = '#000000'; }, /hex must match/],
  ['blank labels', doc => { doc.$extensions[paletteExtension].label = '  '; }, /palette label/],
  ['long labels', doc => { doc.$extensions[paletteExtension].label = 'x'.repeat(65); }, /palette label/],
]) test(`palette rejects ${label}`, () => {
  const doc = starterPalette();
  modify(doc);
  assert.throws(() => parsePaletteDocument(doc), diagnostic);
});

for (const namespace of ['a', 'example-123', 'a'.repeat(32), '', 'A', '-bad', 'bad_name', 'a'.repeat(33), 'white space', 'é', '__proto__']) {
  test(`palette and SDK agree on namespace ${JSON.stringify(namespace)}`, () => {
    const valid = parse => { try { parse(); return true; } catch { return false; } };
    const sdk = valid(() => parseExtensionManifest({ namespace, trust: 'full', sdkVersion: '0.14.0', entries: [{ kind: 'desktop', module: './index.js' }] }));
    for (const field of ['namespace', 'name']) {
      const doc = starterPalette();
      doc.$extensions[paletteExtension][field] = namespace;
      assert.equal(valid(() => parsePaletteDocument(doc)), sdk);
    }
  });
}

test('palette JSON fields must be own properties', () => {
  assert.throws(() => parsePaletteDocument(Object.create(starterPalette())), /required field/);
});

test('canonical DTCG bytes match a fixed digest for a two-color document', () => {
  const roles = ['canvas', 'surface', 'raised', 'text', 'muted', 'border', 'controlBorder', 'accent', 'onAccent', 'danger', 'onDanger', 'focus'];
  const group = components => ({
    $type: 'color',
    ...Object.fromEntries(roles.map(role => [role, { $value: { colorSpace: 'srgb', components } }])),
  });
  const vector = {
    $extensions: { 'org.operatorworks.openpane.palette': { namespace: 'my-palette', name: 'starter', label: 'My palette' } },
    color: { light: group([0, 1, 0]), dark: group([1, 0, 1]) },
  };
  assert.deepEqual(parsePaletteDocument(vector), vector);
  const canonical = canonicalPaletteText(vector);
  assert.equal(canonical, JSON.stringify(vector));
  assert.equal(createHash('sha256').update(canonical).digest('hex'),
    '4849bba6e2303d16ebb7aa4571bf440d651d61c5f67298d0f7e2d52b4191db63');
});

test('color validation uses the indexed values even with a custom array iterator', () => {
  const doc = starterPalette();
  const components = doc.color.light.text.$value.components;
  components[0] = 2;
  components[Symbol.iterator] = function* () { yield* [0, 0, 0]; };
  assert.throws(() => parsePaletteDocument(doc), /opaque sRGB/);
});
