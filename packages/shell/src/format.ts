import { canonicalJson } from '@openpane/core';
import { count, hex, identifier, record } from '@openpane/core/decode';
import type { UiRevisionV1 } from './contracts.js';
import { validateClosedExecutable } from './executable.js';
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
const mimeByExtension: Readonly<Record<string, string>> = Object.freeze({ js: 'text/javascript', css: 'text/css', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2', json: 'application/json' });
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
    const mime = mimeByExtension[path.split('.').at(-1)!];
    if (!mime || asset.mime !== mime) throw new Error('Shell asset MIME mismatch');
    total += bytes;
    if (bytes > SHELL_LIMITS.assetBytes || total > SHELL_LIMITS.totalBytes) throw new Error('Shell bytes exceed limit');
    return { path, mime, bytes, sha256: hex(asset.sha256, 64) };
  });
  const entry = shellPath(input.entry);
  if (!assets.some(asset => asset.path === entry && asset.mime === 'text/javascript') || assets.filter(asset => asset.mime === 'text/javascript').length !== 1) throw new Error('Shell requires one executable entry');
  // No file may also be an ancestor directory of another asset.
  for (const asset of assets) if (assets.some(other => other.path.startsWith(asset.path + '/'))) throw new Error('Shell path collision');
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
  if (resources.length !== artifact.assets.length) throw new Error('Shell inventory mismatch');
  const verified = new Map<string, Uint8Array>();
  for (const value of resources) {
    const resource = record(value, ['path', 'mime', 'kind', 'redirected', 'bytes']);
    const path = shellPath(resource.path), declared = artifact.assets.find(asset => asset.path === path);
    if (!declared || verified.has(path) || resource.kind !== 'file' || resource.redirected !== false || resource.mime !== declared.mime || !(resource.bytes instanceof Uint8Array)) throw new Error('Unsafe shell resource');
    if (resource.bytes.byteLength !== declared.bytes) throw new Error('Shell resource length mismatch');
    const bytes = resource.bytes.slice();
    if (sha256(bytes) !== declared.sha256) throw new Error('Shell resource hash mismatch');
    if (path === artifact.entry) validateClosedExecutable(bytes);
    verified.set(path, bytes);
  }
  return verified;
}
