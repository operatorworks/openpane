import { Buffer } from 'buffer';
import { verifyPng } from './png.js';
import { sha256 } from './crypto.js';
import { scopeExperienceCss } from './experience-css.js';
import { canonicalJson, EXPERIENCE_LIMITS, parseExperience } from '@openpane/core';
import type { ExperienceBundle, ExperienceV2 } from '@openpane/core';
import { hex, identifier, record } from '@openpane/core/decode';

export { scopeExperienceCss } from './experience-css.js';
function decodedAsset(value: string): Buffer {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw new Error('Invalid experience asset encoding');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.toString('base64') !== value) throw new Error('Noncanonical asset encoding');
  return bytes;
}
function png(bytes: Buffer): void {
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) || bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR') throw new Error('Invalid PNG asset');
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  if (!width || !height || width > EXPERIENCE_LIMITS.imageDimension || height > EXPERIENCE_LIMITS.imageDimension) throw new Error('PNG dimensions exceed limit');
  verifyPng(bytes);
}
const assetOrder = (a: ExperienceBundle['assets'][number], b: ExperienceBundle['assets'][number]): number => a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
export function createExperienceBundle(manifest: ExperienceV2, stylesheet: string | null, assets: ExperienceBundle['assets']): ExperienceBundle {
  const content = { manifest, stylesheet, assets: [...assets].sort(assetOrder) };
  return parseExperienceBundle({ ...content, digest: sha256(canonicalJson(content)) });
}
export function parseExperienceBundle(value: unknown): ExperienceBundle {
  const input = record(value, ['manifest', 'stylesheet', 'assets', 'digest']);
  const manifest = parseExperience(input.manifest), digest = hex(input.digest, 64);
  if (input.stylesheet !== null && typeof input.stylesheet !== 'string') throw new Error('Invalid stylesheet bytes');
  const stylesheet = input.stylesheet;
  if (!Array.isArray(input.assets) || input.assets.length > 16) throw new Error('Invalid artwork bytes');
  const names = new Set<string>();
  const assets = input.assets.map((value: unknown) => {
    const asset = record(value, ['name', 'base64']);
    const name = identifier(asset.name, 128), base64 = typeof asset.base64 === 'string' ? asset.base64 : '';
    if (names.has(name)) throw new Error('Duplicate artwork bytes'); names.add(name);
    const declared = manifest.assets.find(asset => asset.name === name && asset.mimeType === 'image/png');
    if (!declared || base64.length > 2_796_204) throw new Error('Undeclared or oversized artwork');
    const bytes = decodedAsset(base64);
    if (bytes.length !== declared.bytes || sha256(bytes) !== declared.sha256) throw new Error('Artwork bytes mismatch');
    png(bytes);
    return { name, base64 };
  }).sort(assetOrder);
  if (assets.length !== manifest.assets.filter(asset => asset.mimeType === 'image/png').length) throw new Error('Missing artwork bytes');
  const declaredCss = manifest.assets.find(asset => asset.mimeType === 'text/css');
  if (stylesheet === null ? declaredCss !== undefined : !declaredCss || Buffer.byteLength(stylesheet) !== declaredCss.bytes || sha256(stylesheet) !== declaredCss.sha256) throw new Error('Stylesheet bytes mismatch');
  if (stylesheet !== null) scopeExperienceCss(stylesheet, digest, names, name => name);
  const content = { manifest, stylesheet, assets };
  if (sha256(canonicalJson(content)) !== digest) throw new Error('Experience digest mismatch');
  return { ...content, digest };
}
export { verifyPng } from './png.js';
