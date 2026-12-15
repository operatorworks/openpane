import { canonicalJson } from '@openpane/core';
import { count, hex, identifier, record } from '@openpane/core/decode';
import type { UiRevisionV1 } from './contracts.js';
import { validateClosedExecutable } from './executable.js';
import { validateStylesheetAssets } from './stylesheet.js';
import { sha256, utf8, verifyEd25519 } from './crypto.js';

export const SHELL_LIMITS = Object.freeze({ totalBytes: 32 * 1024 * 1024, assets: 256, assetBytes: 8 * 1024 * 1024 });
export const RELEASE_DOMAIN = 'OpenPane/ShellArtifactV1\u0000';
export const SELECTION_DOMAIN = 'OpenPane/UiRevisionV1\u0000';
export interface ShellAssetV1 {
  readonly path: string;
  readonly mime: string;
  readonly bytes: number;
  readonly sha256: string;
}
/** One closed bundled ES module; remaining assets are inert local resources. */
export interface ShellArtifactV1 {
  readonly version: 1;
  readonly entry: string;
  readonly assets: readonly ShellAssetV1[];
  readonly libraryPinDigest: string;
  readonly bridgeAbi: 1;
}
export interface ShellReleaseV1 {
  readonly artifact: ShellArtifactV1;
  readonly artifactHash: string;
  /** Detached lowercase hex RFC8032 Ed25519 signature. */
  readonly signature: string;
}
export function shellPath(value: unknown): string {
  const path = identifier(value, 240);
  if (!/^[a-zA-Z0-9_-][a-zA-Z0-9._/-]*$/.test(path) || path.split('/').some(part => !part || part === '.' || part === '..' || part.endsWith('.'))) throw new Error('Unsafe shell path');
  return path;
}
const mimeByExtension: Readonly<Record<string, string>> = Object.freeze({ js: 'text/javascript', css: 'text/css', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2', json: 'application/json', txt: 'text/plain' });
/** MIME is determined only by the final segment of a safe inventory path.
 * Extensionless and plain text resources are inert, including script-like bytes. */
export function shellAssetMime(path: string): string | undefined {
  const segment = shellPath(path).split('/').at(-1)!;
  if (!segment.includes('.')) return 'application/octet-stream';
  const extension = segment.slice(segment.lastIndexOf('.') + 1);
  return Object.hasOwn(mimeByExtension, extension) ? mimeByExtension[extension] : undefined;
}
const binarySignatures: Readonly<Record<string, readonly number[]>> = Object.freeze({
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/webp': [0x52, 0x49, 0x46, 0x46],
  'font/woff2': [0x77, 0x4f, 0x46, 0x32],
});
export function parseShellArtifact(value: unknown): ShellArtifactV1 {
  const input = record(value, ['version', 'entry', 'assets', 'libraryPinDigest', 'bridgeAbi']);
  if (input.version !== 1 || input.bridgeAbi !== 1) throw new Error('Unsupported shell version');
  if (!Array.isArray(input.assets) || !input.assets.length || input.assets.length > SHELL_LIMITS.assets) throw new Error('Shell asset count exceeds limit');
  let total = 0;
  const seen = new Set<string>();
  const assets = Array.from(input.assets, (value: unknown): ShellAssetV1 => {
    const asset = record(value, ['path', 'mime', 'bytes', 'sha256']);
    const path = shellPath(asset.path), bytes = count(asset.bytes);
    // Case-folding avoids aliasing on the native default case-insensitive filesystem.
    if (seen.has(path.toLowerCase())) throw new Error('Duplicate shell path');
    seen.add(path.toLowerCase());
    const mime = shellAssetMime(path);
    if (!mime || asset.mime !== mime) throw new Error('Shell asset MIME mismatch');
    total += bytes;
    if (bytes > SHELL_LIMITS.assetBytes || total > SHELL_LIMITS.totalBytes) throw new Error('Shell bytes exceed limit');
    return { path, mime, bytes, sha256: hex(asset.sha256, 64) };
  });
  const entry = shellPath(input.entry);
  if (!assets.some(asset => asset.path === entry && asset.mime === 'text/javascript') || assets.filter(asset => asset.mime === 'text/javascript').length !== 1) throw new Error('Shell requires one executable entry');
  // Files and directory prefixes must have one spelling on case-insensitive filesystems.
  const directories = new Map<string, string>();
  for (const asset of assets) {
    const parts = asset.path.split('/');
    for (let length = 1; length < parts.length; length++) {
      const directory = parts.slice(0, length).join('/'), folded = directory.toLowerCase();
      if (seen.has(folded) || directories.has(folded) && directories.get(folded) !== directory) throw new Error('Shell path collision');
      directories.set(folded, directory);
    }
  }
  return { version: 1, entry, assets, libraryPinDigest: hex(input.libraryPinDigest, 64), bridgeAbi: 1 };
}
export function artifactSigningBytes(value: unknown): Uint8Array {
  return utf8(RELEASE_DOMAIN + canonicalJson(parseShellArtifact(value)));
}
export function artifactHash(value: unknown): string { return sha256(artifactSigningBytes(value)); }
export function parseUiRevision(value: unknown): UiRevisionV1 {
  const input = record(value, ['version', 'installationId', 'profileId', 'recoveryEpoch', 'sequence', 'shellArtifactHash', 'experienceHash', 'contractVersions', 'signature']);
  if (input.version !== 1) throw new Error('Unsupported revision version');
  const versions = record(input.contractVersions, ['core', 'shell', 'bridge']);
  if (versions.core !== 1 || versions.shell !== 1 || versions.bridge !== 1) throw new Error('Unsupported mandatory contract');
  return { version: 1, installationId: identifier(input.installationId, 200), profileId: identifier(input.profileId, 200), recoveryEpoch: count(input.recoveryEpoch), sequence: count(input.sequence), shellArtifactHash: hex(input.shellArtifactHash, 64), experienceHash: input.experienceHash === null ? null : hex(input.experienceHash, 64), contractVersions: { core: 1, shell: 1, bridge: 1 }, signature: hex(input.signature, 128) };
}
export function revisionSigningBytes(value: unknown): Uint8Array {
  const { signature: _signature, ...unsigned } = parseUiRevision(value);
  return utf8(SELECTION_DOMAIN + canonicalJson(unsigned));
}
export function verifyUiRevision(value: unknown, selectionPublicKey: string): UiRevisionV1 {
  const revision = parseUiRevision(value);
  if (!verifyEd25519(revision.signature, revisionSigningBytes(revision), hex(selectionPublicKey, 64))) throw new Error('Invalid selection signature');
  return revision;
}
export function verifyShellRelease(value: unknown, releasePublicKey: string): ShellReleaseV1 {
  const input = record(value, ['artifact', 'artifactHash', 'signature']);
  const artifact = parseShellArtifact(input.artifact), hash = hex(input.artifactHash, 64), signature = hex(input.signature, 128);
  if (hash !== artifactHash(artifact) || !verifyEd25519(signature, artifactSigningBytes(artifact), hex(releasePublicKey, 64))) throw new Error('Invalid shell release');
  return { artifact, artifactHash: hash, signature };
}
/** Adapters must report real file/response metadata, reject redirects before reading,
 * cap compressed input and streaming decompression, and never follow symlinks.
 * This verifier owns the exact decompressed inventory and bytes. */
export interface ShellResource {
  readonly path: string;
  readonly mime: string;
  readonly kind: 'file';
  readonly redirected: false;
  readonly bytes: Uint8Array;
}
export function verifyShellAssets(artifactValue: unknown, resources: readonly ShellResource[]): ReadonlyMap<string, Uint8Array> {
  const artifact = parseShellArtifact(artifactValue);
  if (!Array.isArray(resources) || resources.length !== artifact.assets.length) throw new Error('Shell inventory mismatch');
  const verified = new Map<string, Uint8Array>();
  for (const value of resources) {
    const resource = record(value, ['path', 'mime', 'kind', 'redirected', 'bytes']);
    const path = shellPath(resource.path), declared = artifact.assets.find(asset => asset.path === path);
    if (!declared || verified.has(path) || resource.kind !== 'file' || resource.redirected !== false || resource.mime !== declared.mime || !(resource.bytes instanceof Uint8Array)) throw new Error('Unsafe shell resource');
    if (resource.bytes.byteLength !== declared.bytes) throw new Error('Shell resource length mismatch');
    const bytes = new Uint8Array(resource.bytes);
    if (sha256(bytes) !== declared.sha256) throw new Error('Shell resource hash mismatch');
    const signature = binarySignatures[declared.mime];
    if (signature && (!signature.every((byte, index) => bytes[index] === byte) || declared.mime === 'image/webp' && ![0x57, 0x45, 0x42, 0x50].every((byte, index) => bytes[index + 8] === byte))) throw new Error('Shell resource binary MIME mismatch');
    if (path === artifact.entry) validateClosedExecutable(bytes);
    verified.set(path, bytes);
  }
  if (verified.size !== artifact.assets.length) throw new Error('Shell inventory mismatch');
  for (const asset of artifact.assets) if (asset.mime === 'text/css') validateStylesheetAssets(verified.get(asset.path)!, asset.path, new Set(verified.keys()));
  return verified;
}
