import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  A2UI_CATALOG_ID, A2uiError, a2uiBindingValue, a2uiLimits, a2uiSnapshot, applyA2uiBatch,
  decodeA2uiBatch, decodeA2uiSnapshot,
} from '@openpane/contracts/a2ui';

const base = new URL('../../packages/contracts/a2ui/', import.meta.url);
const json = file => JSON.parse(readFileSync(new URL(file, base)));
const initial = components => [{ version: '1.0', createSurface: { surfaceId: 'test', catalogId: A2UI_CATALOG_ID, components } }];
const update = fields => ({ version: '1.0', updateDataModel: { surfaceId: 'test', ...fields } });
const text = (id, value = 'Example') => ({ id, component: 'Text', text: value });
function diagnostic(reason) {
  return error => error instanceof A2uiError && error.reason === reason && error.path.startsWith('/');
}

test('catalog and packaged assets have a fixed local identity', () => {
  const catalog = json('catalog.json');
  assert.equal(catalog.catalogId, A2UI_CATALOG_ID);
  assert.equal(catalog.$id, A2UI_CATALOG_ID);
  assert.equal(catalog.protocolVersion, '1.0');
  assert.deepEqual(catalog.functions, {});
  assert.equal(catalog.$defs.anyFunction, false);
  const assets = json('assets/manifest.json');
  assert.deepEqual(Object.keys(assets), ['openpane-mark']);
  const image = readFileSync(new URL('assets/openpane-mark.png', base));
  assert.equal(image.readUInt32BE(16), assets['openpane-mark'].width);
  assert.equal(image.readUInt32BE(20), assets['openpane-mark'].height);
});
test('offline schema sources match their pinned bytes', () => {
  for (const [file, expected] of Object.entries(json('schemas/source.json').sha256)) {
    assert.equal(createHash('sha256').update(readFileSync(new URL('schemas/' + file, base))).digest('hex'), expected);
  }
});

for (const file of readdirSync(new URL('fixtures/renderer/', base))) {
  const fixture = json('fixtures/renderer/' + file);
  for (const [index, checkpoint] of fixture.checkpoints.entries()) {
    test(`${fixture.id} / ${checkpoint.id}`, () => {
      let surface;
      for (const { operations, expect } of fixture.checkpoints.slice(0, index + 1)) {
        if (expect.error) {
          const before = JSON.stringify(surface);
          assert.throws(() => applyA2uiBatch(operations, surface), diagnostic(expect.error));
          assert.equal(JSON.stringify(surface), before);
        } else {
          surface = applyA2uiBatch(operations, surface);
          assert.equal(surface.kind, expect.kind);
          assert.deepEqual(decodeA2uiSnapshot([a2uiSnapshot(surface)]), surface);
        }
        if (expect.order) assert.deepEqual(surface.components.map(node => node.id), expect.order);
        if (expect.dataModel) assert.deepEqual(surface.dataModel, expect.dataModel);
        if (expect.visible) {
          const strings = surface.components.flatMap(node => {
            if (node.component === 'Text') return typeof node.text === 'string' ? node.text : a2uiBindingValue(surface.dataModel, node.text);
            if (node.component === 'Card') return node.title;
            if (node.component === 'TextField' || node.component === 'Button') return node.label;
            return [];
          });
          assert.deepEqual(strings, expect.visible);
        }
      }
    });
  }
}

test('a rejected batch preserves prior model even if earlier operations are valid', () => {
  const prior = applyA2uiBatch(initial([text('root', { '@path': '/title' })]).concat(update({ path: '/', value: { title: 'Original' } })));
  assert.throws(() => applyA2uiBatch([update({ path: '/title', value: 'New' }), update({ path: '/title', value: null })], prior), diagnostic('bad-value'));
  assert.equal(prior.dataModel.title, 'Original');
});
test('schema and limits reject incompatible messages, unsafe model keys and over-budget input', () => {
  const [message] = initial([text('root')]);
  assert.throws(() => decodeA2uiBatch([{ ...message, version: '0.9' }]), diagnostic('bad-message'));
  assert.throws(() => decodeA2uiBatch([{ ...message, createSurface: { ...message.createSurface, sendDataModel: false } }]), diagnostic('bad-message'));
  assert.throws(() => decodeA2uiBatch([update({ value: JSON.parse('{"__proto__":{}}') })]), diagnostic('bad-path'));
  assert.throws(() => decodeA2uiBatch(Array(a2uiLimits.messages + 1).fill(message)), diagnostic('limit'));
  assert.throws(() => decodeA2uiBatch(initial([text('root', 'é'.repeat(1025))])), diagnostic('limit'));
  assert.throws(() => decodeA2uiBatch([update({ value: Array(36).fill('x'.repeat(2048)) })]), diagnostic('limit'));
  assert.throws(() => decodeA2uiBatch([message, { version: '1.0', deleteSurface: { surfaceId: 'other' } }]), diagnostic('wrong-surface'));
});
