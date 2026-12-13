export const roles = ['canvas', 'surface', 'raised', 'text', 'muted', 'border', 'controlBorder', 'accent', 'onAccent', 'danger', 'onDanger', 'focus'] as const;
export const paletteExtension = 'org.operatorworks.openpane.palette';
export const modes = ['light', 'dark'] as const;
export type ColorRole = typeof roles[number];
type Mode = typeof modes[number];
type ColorToken = { readonly $value: { readonly colorSpace: 'srgb'; readonly components: readonly [number, number, number] } };
type ColorGroup = { readonly $type: 'color' } & Readonly<Record<ColorRole, ColorToken>>;
export type PaletteLogicalName = string & { readonly __brand: 'PaletteLogicalName' };
type Metadata = { readonly namespace: PaletteLogicalName; readonly name: PaletteLogicalName; readonly label: string };
export type PaletteDocument = {
  readonly $extensions: { readonly [paletteExtension]: Metadata };
  readonly color: Readonly<Record<Mode, ColorGroup>>;
};

function record(value: unknown, required: readonly string[], optional: readonly string[], path: string): Record<string, unknown> {
  if (typeof value === 'string' && /^\{.*\}$/.test(value)) throw new TypeError(`${path}: aliases are unsupported.`);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TypeError(`${path}: expected an object.`);
  for (const key of ['$extends', '$ref']) {
    if (Object.hasOwn(value, key)) throw new TypeError(`${path}: references are unsupported.`);
  }
  if (Object.keys(value).some(key => !required.includes(key) && !optional.includes(key))) throw new TypeError(`${path}: unknown field.`);
  for (const key of required) if (!Object.hasOwn(value, key)) throw new TypeError(`${path}.${key}: required field.`);
  const input = value as Record<string, unknown>;
  if (Object.hasOwn(input, '$description') && typeof input.$description !== 'string') throw new TypeError(`${path}: expected a text description.`);
  return input;
}

export function isPaletteLogicalName(value: unknown): value is PaletteLogicalName {
  return typeof value === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(value);
}
function logicalName(value: unknown, path: string): PaletteLogicalName {
  if (!isPaletteLogicalName(value)) throw new TypeError(`${path}: expected a lowercase name of 1–32 letters, digits or hyphens, beginning with a letter.`);
  return value;
}
function hex(channels: readonly number[]): string {
  return '#' + channels.map(channel => channel.toString(16).padStart(2, '0')).join('');
}
function token(value: unknown, path: string): ColorToken {
  const entry = record(value, ['$value'], ['$description'], path);
  const input = record(entry.$value, ['colorSpace', 'components'], ['alpha', 'hex'], `${path}.$value`);
  const { components } = input;
  const channelsIn = Array.isArray(components) ? [components[0], components[1], components[2]] : [];
  if (input.colorSpace !== 'srgb' || !Array.isArray(components) || components.length !== 3 ||
    !channelsIn.every(component => typeof component === 'number' && Number.isFinite(component) && component >= 0 && component <= 1) ||
    (Object.hasOwn(input, 'alpha') && input.alpha !== 1)) throw new TypeError(`${path}: expected opaque sRGB.`);
  const rgb = (channel: number) => Math.round(channel * 255);
  const channels = [rgb(channelsIn[0]), rgb(channelsIn[1]), rgb(channelsIn[2])] as const;
  if (Object.hasOwn(input, 'hex') && (typeof input.hex !== 'string' || input.hex.toLowerCase() !== hex(channels))) {
    throw new TypeError(`${path}: hex must match the quantized color.`);
  }
  return { $value: { colorSpace: 'srgb', components: [channels[0] / 255, channels[1] / 255, channels[2] / 255] } };
}
function group(value: unknown, path: string): ColorGroup {
  const input = record(value, ['$type', ...roles], ['$description'], path);
  if (input.$type !== 'color') throw new TypeError(`${path}.$type: expected color.`);
  const tokens = Object.fromEntries(roles.map(role => [role, token(input[role], `${path}.${role}`)])) as Record<ColorRole, ColorToken>;
  return { $type: 'color', ...tokens };
}
export function parsePaletteDocument(value: unknown): PaletteDocument {
  const input = record(value, ['$extensions', 'color'], ['$description'], 'palette');
  const extensions = record(input.$extensions, [paletteExtension], [], 'palette.$extensions');
  const metadata = record(extensions[paletteExtension], ['namespace', 'name', 'label'], [], 'palette metadata');
  if (typeof metadata.label !== 'string') throw new TypeError('palette label: expected text.');
  const label = metadata.label.normalize('NFC').trim();
  if (!label || [...label].length > 64) throw new TypeError('palette label: expected 1–64 characters.');
  const colors = record(input.color, modes, ['$description'], 'palette.color');
  return { $extensions: { [paletteExtension]: {
    namespace: logicalName(metadata.namespace, 'palette namespace'), name: logicalName(metadata.name, 'palette name'), label,
  } }, color: { light: group(colors.light, 'palette.color.light'), dark: group(colors.dark, 'palette.color.dark') } };
}
export function paletteColors(document: PaletteDocument): Readonly<Record<Mode, Readonly<Record<ColorRole, string>>>> {
  const colors = (mode: Mode) => Object.fromEntries(roles.map(role => [role,
    hex(document.color[mode][role].$value.components.map(channel => Math.round(channel * 255))),
  ])) as Record<ColorRole, string>;
  return { light: colors('light'), dark: colors('dark') };
}
