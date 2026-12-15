import { Buffer } from 'buffer';
import { Inflate } from 'pako';
import { PNG } from 'pngjs/browser.js';
import { parseImageDimensions } from '@openpane/core/image';

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc >>> 1 ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const pngFormats: Readonly<Record<number, { channels: number; depths: readonly number[] }>> = {
  0: { channels: 1, depths: [1, 2, 4, 8, 16] },
  2: { channels: 3, depths: [8, 16] },
  3: { channels: 1, depths: [1, 2, 4, 8] },
  4: { channels: 2, depths: [8, 16] },
  6: { channels: 4, depths: [8, 16] },
};
const adam7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] as const;
function invalid(): never { throw new Error('Invalid PNG image'); }

function imageDimensions(width: number, height: number) {
  try { return parseImageDimensions(width, height); }
  catch { throw new Error('PNG dimensions exceed limit'); }
}
function pngDimensions(bytes: Buffer) {
  if (!bytes.subarray(0, 8).equals(pngSignature) || bytes.length < 33 || bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR') invalid();
  const dimensions = imageDimensions(bytes.readUInt32BE(16), bytes.readUInt32BE(20));
  const depth = bytes.readUInt8(24), color = bytes.readUInt8(25), interlace = bytes.readUInt8(28), format = pngFormats[color];
  if (!format?.depths.includes(depth) || bytes[26] !== 0 || bytes[27] !== 0 || interlace > 1) invalid();
  const compressed: Buffer[] = [];
  let phase: 'header' | 'data' | 'after-data' = 'header';
  let paletteEntries = 0, transparency = false, ended = false;
  for (let offset = 8; offset < bytes.length;) {
    if (offset + 12 > bytes.length) invalid();
    const length = bytes.readUInt32BE(offset), end = offset + 12 + length;
    if (end > bytes.length) invalid();
    const type = bytes.toString('latin1', offset + 4, offset + 8), data = bytes.subarray(offset + 8, end - 4);
    if (!/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(type) || crc32(bytes.subarray(offset + 4, end - 4)) !== bytes.readUInt32BE(end - 4)) invalid();
    if (type === 'acTL' || type === 'fcTL' || type === 'fdAT') throw new Error('Animated PNG images are unsupported');
    if (type !== 'IDAT' && phase === 'data') phase = 'after-data';
    switch (type) {
      case 'IHDR':
        if (offset !== 8 || length !== 13) invalid();
        break;
      case 'PLTE':
        if (phase !== 'header' || paletteEntries || transparency || color === 0 || color === 4 || !length || length % 3 || length > 768) invalid();
        paletteEntries = length / 3;
        if (color === 3 && paletteEntries > 2 ** depth) invalid();
        break;
      case 'tRNS':
        if (phase !== 'header' || transparency || !length) invalid();
        if (!(color === 0 && length === 2 || color === 2 && length === 6 || color === 3 && length <= paletteEntries)) invalid();
        transparency = true;
        break;
      case 'gAMA':
        if (phase !== 'header' || length !== 4 || data.readUInt32BE(0) === 0) invalid();
        break;
      case 'IDAT':
        if (phase === 'after-data' || color === 3 && !paletteEntries) invalid();
        phase = 'data';
        compressed.push(data);
        break;
      case 'IEND':
        if (length !== 0 || !compressed.length || end !== bytes.length) invalid();
        ended = true;
        break;
      default:
        if (type.charCodeAt(0) < 97) invalid();
    }
    offset = end;
  }
  if (!ended) invalid();
  const passes = interlace ? adam7 : [[0, 0, 1, 1] as const];
  let scanlineBytes = 0;
  for (const [x, y, dx, dy] of passes) {
    const width = Math.max(0, Math.ceil((dimensions.width - x) / dx));
    const height = Math.max(0, Math.ceil((dimensions.height - y) / dy));
    if (width && height) scanlineBytes += height * (1 + Math.ceil(width * format.channels * depth / 8));
  }
  const input = Buffer.concat(compressed);
  let output = 0;
  const inflater = new Inflate({ windowBits: 15, chunkSize: Math.min(16384, scanlineBytes + 1) });
  inflater.onData = (chunk: Uint8Array) => { output += chunk.length; if (output > scanlineBytes) invalid(); };
  inflater.push(input, true);
  if (inflater.err || !inflater.ended || output !== scanlineBytes || inflater.strm.total_in !== input.length) invalid();
  return dimensions;
}

export function verifyPng(input: Uint8Array): { readonly width: number; readonly height: number } {
  const bytes = Buffer.from(input), dimensions = pngDimensions(bytes);
  const decoded = PNG.sync.read(bytes, { checkCRC: true });
  if (decoded.width !== dimensions.width || decoded.height !== dimensions.height || decoded.data.length !== dimensions.width * dimensions.height * 4) invalid();
  return dimensions;
}
