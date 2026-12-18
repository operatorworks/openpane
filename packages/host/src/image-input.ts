import { createHash } from 'node:crypto';
import { verifyPng } from '@openpane/shell/experience';
import { decode } from 'jpeg-js';
import { IMAGE_MAX_BYTES, parseImageDimensions, parseImageName } from '@openpane/core/image';
import type { ImageAttachment, ImageFailureKind } from '@openpane/core/image';

export class ImageInputError extends Error {
  constructor(readonly code: ImageFailureKind, message: string) {
    super(message);
    this.name = 'ImageInputError';
  }
}
export function imageFailure(error: unknown): { readonly code: ImageInputError['code']; readonly message: string } | null {
  return error instanceof ImageInputError ? { code: error.code, message: error.message } : null;
}
interface VerifiedImageUpload {
  readonly metadata: Omit<ImageAttachment, 'imageId'>;
  readonly bytes: Buffer;
  readonly digest: string;
}
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function invalid(): never { throw new ImageInputError('invalid-image', 'This image is damaged or uses an unsupported PNG or JPEG format'); }

function imageDimensions(width: number, height: number) {
  try { return parseImageDimensions(width, height); }
  catch { throw new ImageInputError('invalid-image', 'Image must be at most 8192 pixels per side and 16 million pixels'); }
}
// Phones append MPF secondary images and gain maps after the primary image's EOI; only the primary is checked and decoded.
function jpegPrimary(bytes: Buffer) {
  let dimensions: ReturnType<typeof parseImageDimensions> | undefined;
  let scanned = false, inScan = false;
  for (let offset = 2; offset < bytes.length;) {
    if (bytes[offset++] !== 0xff) {
      if (inScan) continue;
      invalid();
    }
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes.readUInt8(offset++);
    if (inScan && (marker === 0 || marker >= 0xd0 && marker <= 0xd7)) continue;
    inScan = false;
    if (marker === 0xd9) {
      if (!dimensions || !scanned) invalid();
      return { dimensions, end: offset };
    }
    if (offset + 2 > bytes.length) invalid();
    const length = bytes.readUInt16BE(offset), end = offset + length;
    if (length < 2 || end > bytes.length) invalid();
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (dimensions || length < 11 || bytes[offset + 2] !== 8) invalid();
      dimensions = imageDimensions(bytes.readUInt16BE(offset + 5), bytes.readUInt16BE(offset + 3));
      const components = bytes.readUInt8(offset + 7);
      if (![1, 3, 4].includes(components) || length !== 8 + 3 * components) invalid();
      for (let component = offset + 8; component < end; component += 3) {
        const sampling = bytes.readUInt8(component + 1), horizontal = sampling >> 4, vertical = sampling & 15;
        if (!horizontal || !vertical || horizontal > 4 || vertical > 4) invalid();
      }
    } else if (marker === 0xda) {
      if (!dimensions || length < 6 || length !== 6 + 2 * bytes.readUInt8(offset + 2)) invalid();
      scanned = true;
      inScan = true;
    } else if (!(marker === 0xc4 || marker === 0xdb || marker === 0xdd || marker === 0xfe || marker >= 0xe0 && marker <= 0xef)) invalid();
    offset = end;
  }
  return invalid();
}

export function verifyImageUpload(name: string, input: Uint8Array): VerifiedImageUpload {
  let displayName: string;
  try { displayName = parseImageName(name); }
  catch { throw new ImageInputError('invalid-image', 'Image name must contain 1 to 160 UTF-8 bytes without control characters'); }
  try {
    if (!(input instanceof Uint8Array) || !input.byteLength || input.byteLength > IMAGE_MAX_BYTES) {
      throw new ImageInputError('invalid-image', 'Choose an image containing at most 4 MiB');
    }
    const bytes = Buffer.from(input);
    const isPng = bytes.subarray(0, 8).equals(pngSignature);
    if (!isPng && (bytes[0] !== 0xff || bytes[1] !== 0xd8)) throw new ImageInputError('invalid-image', 'Choose a PNG or JPEG image');
    if (isPng && bytes.length >= 24) imageDimensions(bytes.readUInt32BE(16), bytes.readUInt32BE(20));
    const primary = isPng ? { dimensions: verifyPng(bytes), end: bytes.length } : jpegPrimary(bytes), { dimensions } = primary;
    const decoded = isPng ? null : decode(bytes.subarray(0, primary.end), {
      tolerantDecoding: false, maxResolutionInMP: 16, maxMemoryUsageInMB: 256, formatAsRGBA: true,
    });
    if (decoded && (decoded.width !== dimensions.width || decoded.height !== dimensions.height || decoded.data.length !== dimensions.width * dimensions.height * 4)) invalid();
    return { bytes, digest: createHash('sha256').update(bytes).digest('hex'), metadata: {
      name: displayName, mediaType: isPng ? 'image/png' : 'image/jpeg', byteLength: bytes.length, ...dimensions,
    } };
  } catch (error) {
    if (error instanceof ImageInputError) throw error;
    if (error instanceof Error && error.message.startsWith('maxMemoryUsageInMB limit exceeded')) {
      throw new ImageInputError('invalid-image', 'This image requires too much memory to decode. Choose a smaller image');
    }
    invalid();
  }
}
