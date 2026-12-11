import { a2uiCatalogDocument } from './a2ui-documents.js';
export { a2uiAssets, a2uiCatalogDocument, a2uiDocuments } from './a2ui-documents.js';
import { validateMessage } from './a2ui-schema.js';
import { utf8Bytes } from './decode.js';
import { canonicalJson, JsonLimitError, type Json } from './durable.js';

export const A2UI_CATALOG_ID = 'https://operatorworks.github.io/openpane/a2ui/catalog/v1/catalog.json';
export const a2uiLimits = Object.freeze({
  bytes: 64 * 1024, messages: 32, components: a2uiCatalogDocument.$defs.childList.maxItems, depth: 16, text: 2048,
  actionBytes: 4096, liveSurfaces: 16, lifetimeSurfaces: 128,
});
export const A2UI_JSON_NODE_LIMIT = 64 * 1024;
const jsonBudget = { maxDepth: a2uiLimits.depth - 1, maxNodes: A2UI_JSON_NODE_LIMIT };
export const A2UI_IDENTIFIER_PATTERN = new RegExp(a2uiCatalogDocument.$defs.identifier.pattern, 'u');
const reserved = new Set(['__proto__', 'prototype', 'constructor']);
type Model = { readonly [key: string]: Json };
type Binding = { readonly '@path': string };
type Definition = { readonly id: string };
export type A2uiEvent =
  | { readonly name: 'submit'; readonly context: { readonly value: Binding } }
  | { readonly name: 'select'; readonly context: { readonly itemId: string } };
export type A2uiComponent = Definition & (
  | { readonly component: 'Column' | 'Row' | 'List'; readonly children: readonly string[] }
  | { readonly component: 'Panel' | 'ListItem'; readonly child: string }
  | { readonly component: 'Card'; readonly title: string; readonly child: string }
  | { readonly component: 'Text'; readonly text: string | Binding; readonly variant?: 'body' | 'heading' | 'muted' }
  | { readonly component: 'TextField'; readonly label: string; readonly value: Binding; readonly placeholder?: string }
  | { readonly component: 'Button'; readonly label: string; readonly action: { readonly event: A2uiEvent }; readonly tone?: 'primary' | 'secondary'; readonly disabled?: boolean | Binding }
  | { readonly component: 'Image'; readonly assetId: 'openpane-mark'; readonly alt: string }
);
type Create = { readonly surfaceId: string; readonly catalogId: typeof A2UI_CATALOG_ID; readonly components?: readonly A2uiComponent[]; readonly dataModel?: Model };
type Delete = { readonly surfaceId: string };
export type A2uiMessage = { readonly version: '1.0' } & (
  | { readonly createSurface: Create }
  | { readonly updateComponents: { readonly surfaceId: string; readonly components: readonly A2uiComponent[] } }
  | { readonly updateDataModel: { readonly surfaceId: string; readonly path?: string; readonly value: Json } }
  | { readonly deleteSurface: Delete }
);
export type A2uiSnapshot = { readonly version: '1.0' } & ({ readonly createSurface: Create } | { readonly deleteSurface: Delete });
export type A2uiSurface = { readonly surfaceId: string } & (
  | { readonly kind: 'deleted' }
  | { readonly kind: 'live'; readonly components: readonly A2uiComponent[]; readonly dataModel: Model }
);
type Reason = 'bad-json' | 'bad-message' | 'bad-batch' | 'wrong-surface' | 'bad-lifecycle' | 'bad-path' | 'bad-value' |
  'bad-tree' | 'bad-action' | 'bad-snapshot' | 'limit';
export class A2uiError extends Error {
  constructor(readonly reason: Reason, readonly path: string) {
    super(`${reason} at ${path}`);
  }
}
function fail(reason: Reason, path: string): never {
  throw new A2uiError(reason, path);
}
export function encodeA2uiAction(surfaceId: string, button: Extract<A2uiComponent, { component: 'Button' }>,
  value: string | undefined, timestamp: string): string {
  const { name, context } = button.action.event;
  if ((name === 'submit') !== (value !== undefined)) fail('bad-action', '/action/context');
  if (value !== undefined && utf8Bytes(value) > a2uiLimits.text) fail('limit', '/action/context/value');
  const encoded = canonicalJson({ version: '1.0', action: { name, surfaceId, sourceComponentId: button.id,
    timestamp, context: value === undefined ? context : { value } } });
  if (utf8Bytes(encoded) > a2uiLimits.actionBytes) fail('limit', '/action/context');
  return encoded;
}
export function a2uiCommandId(requestId: string): string {
  return 'a2ui:' + requestId;
}
function isModel(value: unknown): value is Model {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function checkModel(value: Json, path: string): void {
  if (typeof value === 'string' && utf8Bytes(value) > a2uiLimits.text) fail('limit', path);
  if (Array.isArray(value)) {
    for (const item of value) checkModel(item, path);
  } else if (isModel(value)) {
    for (const [key, entry] of Object.entries(value)) {
      if (reserved.has(key)) fail('bad-path', path);
      checkModel(entry, path);
    }
  }
}
function checkText(value: string, path: string): void {
  if (utf8Bytes(value) > a2uiLimits.text) fail('limit', path);
}
function pointer(path: string, location: string): readonly string[] {
  if (path === '/') return [];
  if (!path.startsWith('/') || /~(?![01])/u.test(path) || path.length > a2uiLimits.text) fail('bad-path', location);
  const segments = path.slice(1).split('/').map(segment => segment.replace(/~1/g, '/').replace(/~0/g, '~'));
  if (segments.some(segment => reserved.has(segment)) || segments.length >= a2uiLimits.depth) fail('bad-path', location);
  return segments;
}
function own(value: Json | undefined, key: string): Json | undefined {
  if (Array.isArray(value)) {
    return /^(0|[1-9][0-9]*)$/.test(key) && Object.hasOwn(value, key) ? value[Number(key)] as Json : undefined;
  }
  return isModel(value) && Object.hasOwn(value, key) ? value[key] : undefined;
}
export function a2uiBindingValue(model: Model, binding: Binding): Json | undefined {
  return pointer(binding['@path'], '/binding').reduce<Json | undefined>(own, model);
}
function setAt(value: Json | undefined, keys: readonly string[], next: Json): Json {
  const [key, ...rest] = keys;
  if (key === undefined) return next;
  if (Array.isArray(value)) {
    const index = Number(key);
    if (!/^(0|[1-9][0-9]*)$/.test(key) || index > value.length) fail('bad-path', '/updateDataModel/path');
    const current = own(value, key);
    if (next === null && current === undefined) return value;
    const items = [...value] as Json[];
    if (next === null && rest.length === 0) items.splice(index, 1);
    else items[index] = setAt(current, rest, next);
    return items;
  }
  if (value !== undefined && value !== null && !isModel(value)) fail('bad-path', '/updateDataModel/path');
  if (next === null && own(value, key) === undefined) return value ?? {};
  const fields = { ...value };
  if (next === null && rest.length === 0) delete fields[key];
  else fields[key] = setAt(own(value, key), rest, next);
  return fields;
}
export function a2uiMessageSurface(message: A2uiMessage): string {
  if ('createSurface' in message) return message.createSurface.surfaceId;
  if ('updateComponents' in message) return message.updateComponents.surfaceId;
  if ('updateDataModel' in message) return message.updateDataModel.surfaceId;
  return message.deleteSurface.surfaceId;
}
function only(input: object, keys: readonly string[], path: string): void {
  if (Object.keys(input).some(key => !keys.includes(key))) fail('bad-message', path);
}
export function decodeA2uiBatch(input: unknown): readonly A2uiMessage[] {
  if (!Array.isArray(input) || input.length === 0) fail('bad-batch', '/');
  if (input.length > a2uiLimits.messages) fail('limit', '/');
  let encoded: string;
  try { encoded = canonicalJson(input, jsonBudget); }
  catch (error) { return fail(error instanceof JsonLimitError ? 'limit' : 'bad-json', '/'); }
  if (utf8Bytes(encoded) > a2uiLimits.bytes) fail('limit', '/');
  const messages: readonly unknown[] = JSON.parse(encoded);
  const batch = messages.map((value, index) => {
    const path = `/${index}`;
    if (!isModel(value) || !['createSurface', 'updateComponents', 'updateDataModel', 'deleteSurface'].some(key => Object.hasOwn(value, key)) ||
      !validateMessage(value)) fail('bad-message', path);
    const message = value as A2uiMessage;
    const id = a2uiMessageSurface(message);
    if (!A2UI_IDENTIFIER_PATTERN.test(id) || reserved.has(id)) fail('bad-message', path);
    if ('createSurface' in message) {
      only(message.createSurface, ['surfaceId', 'catalogId', 'components', 'dataModel'], path);
      if (message.createSurface.catalogId !== A2UI_CATALOG_ID) fail('bad-message', path);
      if (message.createSurface.dataModel) checkModel(message.createSurface.dataModel, path);
    }
    if ('updateDataModel' in message) {
      pointer(message.updateDataModel.path ?? '/', path);
      checkModel(message.updateDataModel.value, path);
    }
    const components = 'createSurface' in message ? message.createSurface.components
      : 'updateComponents' in message ? message.updateComponents.components : undefined;
    if (components) validateComponents(components, path);
    return message;
  });
  if (batch.some(message => a2uiMessageSurface(message) !== a2uiMessageSurface(batch[0]!))) fail('wrong-surface', '/');
  return batch;
}
function validateComponents(components: readonly A2uiComponent[], path: string): void {
  if (components.length > a2uiLimits.components) fail('limit', path);
  const ids = new Set<string>();
  for (const component of components) {
    if (ids.has(component.id) || reserved.has(component.id)) fail('bad-tree', path);
    ids.add(component.id);
    switch (component.component) {
      case 'Text':
        if (typeof component.text === 'string') checkText(component.text, path);
        else pointer(component.text['@path'], path);
        break;
      case 'Card': checkText(component.title, path); break;
      case 'Image': checkText(component.alt, path); break;
      case 'TextField':
        checkText(component.label, path);
        if (component.placeholder !== undefined) checkText(component.placeholder, path);
        pointer(component.value['@path'], path);
        break;
      case 'Button':
        checkText(component.label, path);
        if (typeof component.disabled === 'object') pointer(component.disabled['@path'], path);
        if (component.action.event.name === 'submit') pointer(component.action.event.context.value['@path'], path);
        break;
    }
  }
}
function childIds(component: A2uiComponent): readonly string[] {
  if ('children' in component) return component.children;
  if ('child' in component) return [component.child];
  return [];
}
function reachable(components: ReadonlyMap<string, A2uiComponent>, model: Model): readonly A2uiComponent[] {
  if (!components.size) return [];
  const seen = new Map<string, A2uiComponent>();
  const fields = new Set<string>();
  const submitPaths: string[] = [];
  function visit(id: string, depth: number, parent?: A2uiComponent) {
    if (depth > a2uiLimits.depth) fail('limit', '/tree');
    const node = components.get(id);
    if (!node || seen.has(id)) fail('bad-tree', '/tree');
    const definitions = a2uiCatalogDocument.components;
    if (definitions[node.component]?.allowedParents?.includes(parent?.component ?? 'Surface') === false ||
      parent && definitions[parent.component]?.allowedChildren?.includes(node.component) === false) fail('bad-tree', '/tree');
    if (seen.size === a2uiLimits.components) fail('limit', '/components');
    seen.set(id, node);
    if (node.component === 'Text' && typeof node.text === 'object' && typeof a2uiBindingValue(model, node.text) !== 'string') fail('bad-value', '/tree/text');
    if (node.component === 'TextField') {
      if (!isModel(own(model, 'form')) || typeof a2uiBindingValue(model, node.value) !== 'string') fail('bad-value', '/tree/field');
      fields.add(node.value['@path']);
    }
    if (node.component === 'Button') {
      if (typeof node.disabled === 'object' && typeof a2uiBindingValue(model, node.disabled) !== 'boolean') fail('bad-value', '/tree/disabled');
      const { event } = node.action;
      if (event.name === 'submit') submitPaths.push(event.context.value['@path']);
    }
    for (const child of childIds(node)) visit(child, depth + 1, node);
  }
  visit('root', 1);
  if (submitPaths.some(path => !fields.has(path))) fail('bad-action', '/tree/submit');
  return [...seen.values()];
}
export function applyA2uiBatch(input: unknown, prior?: A2uiSurface): A2uiSurface {
  return applyDecodedBatch(decodeA2uiBatch(input), prior);
}
function applyDecodedBatch(batch: readonly A2uiMessage[], prior?: A2uiSurface): A2uiSurface {
  const first = batch[0]!;
  const surfaceId = a2uiMessageSurface(first);
  if (prior && prior.surfaceId !== surfaceId) fail('wrong-surface', '/');
  if (prior?.kind === 'deleted' || (!!prior === ('createSurface' in first))) fail('bad-lifecycle', '/0');
  const components = new Map(prior?.components.map(component => [component.id, component]));
  let dataModel: Model = prior?.dataModel ?? {};
  const upsert = (entries: readonly A2uiComponent[]) => {
    for (const definition of entries) components.set(definition.id, definition);
  };
  for (const [index, message] of batch.entries()) {
    if ('createSurface' in message) {
      if (index !== 0) fail('bad-lifecycle', `/${index}`);
      upsert(message.createSurface.components ?? []);
      dataModel = message.createSurface.dataModel ?? {};
    } else if ('deleteSurface' in message) {
      if (!prior || batch.length !== 1) fail('bad-lifecycle', `/${index}`);
      return { kind: 'deleted', surfaceId };
    } else if ('updateComponents' in message) {
      upsert(message.updateComponents.components);
    } else {
      const { path, value } = message.updateDataModel;
      const model = setAt(dataModel, pointer(path ?? '/', '/updateDataModel/path'), value);
      if (!isModel(model)) fail('bad-value', '/updateDataModel/value');
      dataModel = model;
    }
  }
  const state: A2uiSurface = { kind: 'live', surfaceId, components: reachable(components, dataModel), dataModel };
  // Individually valid updates can grow the accumulated snapshot past the wire limits.
  decodeA2uiBatch([a2uiSnapshot(state)]);
  return state;
}
export function a2uiSnapshot(surface: A2uiSurface): A2uiSnapshot {
  return surface.kind === 'deleted' ? { version: '1.0', deleteSurface: { surfaceId: surface.surfaceId } } : {
    version: '1.0', createSurface: {
      surfaceId: surface.surfaceId, catalogId: A2UI_CATALOG_ID,
      ...(surface.components.length ? { components: surface.components } : {}), dataModel: surface.dataModel,
    },
  };
}
export function decodeA2uiSnapshot(input: unknown): A2uiSurface {
  const batch = decodeA2uiBatch(input);
  const message = batch[0]!;
  if (batch.length !== 1) fail('bad-snapshot', '/');
  if ('deleteSurface' in message) return { kind: 'deleted', surfaceId: message.deleteSurface.surfaceId };
  if (!('createSurface' in message)) fail('bad-snapshot', '/');
  const surface = applyDecodedBatch(batch);
  if (surface.kind !== 'live' || surface.components.length !== (message.createSurface.components?.length ?? 0)) fail('bad-snapshot', '/');
  return surface;
}
