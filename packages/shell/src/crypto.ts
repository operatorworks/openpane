import { sha256 as hash } from '@noble/hashes/sha2.js';
import { ed25519 } from '@noble/curves/ed25519.js';

/** UTF-8, including the replacement semantics of TextEncoder, without DOM globals. */
export function utf8(text: string): Uint8Array {
  const result: number[] = [];
  for (const character of text) {
    let point = character.codePointAt(0)!;
    if (point >= 0xd800 && point <= 0xdfff) point = 0xfffd;
    if (point < 0x80) result.push(point);
    else if (point < 0x800) result.push(0xc0 | point >> 6, 0x80 | point & 63);
    else if (point < 0x10000) result.push(0xe0 | point >> 12, 0x80 | point >> 6 & 63, 0x80 | point & 63);
    else result.push(0xf0 | point >> 18, 0x80 | point >> 12 & 63, 0x80 | point >> 6 & 63, 0x80 | point & 63);
  }
  return Uint8Array.from(result);
}
export function sha256(bytes: Uint8Array | string): string {
  return Array.from(hash(typeof bytes === 'string' ? utf8(bytes) : bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}
export function unhex(value: string): Uint8Array {
  return Uint8Array.from(value.match(/../g) ?? [], byte => Number.parseInt(byte, 16));
}
export function verifyEd25519(signature: string, message: Uint8Array, publicKey: string): boolean {
  try { return ed25519.verify(unhex(signature), message, unhex(publicKey), { zip215: false }); }
  catch { return false; }
}
