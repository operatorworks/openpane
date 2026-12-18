import { parse } from 'acorn';

const validationCacheBytes = 8 * 1024 * 1024;
let lastValidated: Uint8Array | undefined;

/** Strict portable UTF-8 decoding: malformed shell bytes are never repaired. */
export function sourceText(bytes: Uint8Array): string {
  const characters: string[] = [];
  for (let index = 0; index < bytes.length;) {
    const first = bytes[index++]!;
    if (first < 128) { characters.push(String.fromCharCode(first)); continue; }
    const count = first >= 0xc2 && first <= 0xdf ? 1 : first >= 0xe0 && first <= 0xef ? 2 : first >= 0xf0 && first <= 0xf4 ? 3 : -1;
    if (count < 0 || index + count > bytes.length) throw new Error('Invalid shell UTF-8');
    let code = first & (0x7f >> count + 1);
    for (let part = 0; part < count; part++) {
      const next = bytes[index++]!;
      if (next < 0x80 || next > 0xbf) throw new Error('Invalid shell UTF-8');
      code = code << 6 | next & 63;
    }
    if (code < (count === 1 ? 0x80 : count === 2 ? 0x800 : 0x10000) || code > 0x10ffff || code >= 0xd800 && code <= 0xdfff) throw new Error('Invalid shell UTF-8');
    characters.push(String.fromCodePoint(code));
  }
  return characters.join('');
}
/** Bundled modules cannot import another module or start a worker. This is a
 * format/build constraint for reviewed full-trust code, not a JS sandbox. */
export function validateClosedExecutable(bytes: Uint8Array): void {
  // Host startup checks the fixed executable repeatedly. Retain only an owned
  // snapshot of successful validation; caller identity cannot establish trust.
  const snapshot = new Uint8Array(bytes), cached = lastValidated;
  if (cached && cached.length === snapshot.length && snapshot.every((byte, index) => byte === cached[index])) return;
  const program = parse(sourceText(snapshot), { ecmaVersion: 2023, sourceType: 'module' });
  const workerNames = new Set(['Worker', 'SharedWorker', 'importScripts', 'serviceWorker', 'paintWorklet', 'audioWorklet', 'layoutWorklet', 'animationWorklet']);
  const pending: unknown[] = [program];
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object') continue;
    if (Array.isArray(value)) { for (const item of value) pending.push(item); continue; }
    const node = value as Record<string, unknown>;
    if (node.type === 'ImportDeclaration' || node.type === 'ImportExpression' || node.type === 'ExportAllDeclaration' || node.type === 'ExportNamedDeclaration' && node.source != null) throw new Error('Shell executable must be bundled without imports');
    // Check references and property keys before they can be aliased, including
    // computed string properties and destructuring. This remains a build rule.
    const property = (node.type === 'MemberExpression' ? node.property : node.type === 'Property' ? node.key : undefined) as Record<string, unknown> | undefined;
    if (node.type === 'Identifier' && workerNames.has(node.name as string) || property?.type === 'Literal' && workerNames.has(property.value as string)) throw new Error('Shell workers are unsupported');
    for (const field of Object.values(node)) if (typeof field === 'object') pending.push(field);
  }
  lastValidated = snapshot.length <= validationCacheBytes ? snapshot : undefined;
}
