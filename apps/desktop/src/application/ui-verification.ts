import { createTrustedLoader } from '@openpane/shell';
import { parseExperienceBundle } from '@openpane/shell/experience';
import { record, identifier, hex } from '@openpane/core/decode';

export async function readBoundedUiJson(path: string, maximumBytes: number, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(path, { redirect: 'error', cache: 'no-store', ...(signal ? { signal } : {}) });
  if (!response.ok || response.redirected || response.headers.get('content-type')?.split(';')[0] !== 'application/json') throw new Error('Verified UI resources are unavailable');
  const reader = response.body?.getReader();
  if (!reader) throw new Error('UI response body is unavailable');
  const chunks: Uint8Array[] = []; let length = 0;
  try {
    for (;;) {
      const item = await reader.read(); if (item.done) break;
      length += item.value.length;
      if (length > maximumBytes) throw new Error('UI response exceeds its byte limit');
      chunks.push(item.value);
    }
  } finally { await reader.cancel(); reader.releaseLock(); }
  const bytes = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}
let pending: Promise<ReturnType<typeof createTrustedLoader>> | null = null;
/** Lazy: offline bootstrap failure never prevents the builtin app from mounting. */
export function localUiLoader(): Promise<ReturnType<typeof createTrustedLoader>> {
  return pending ??= (async () => {
    const input = record(await readBoundedUiJson('/ui-bootstrap', 4096), ['installationId', 'profileId', 'releasePublicKey', 'selectionPublicKey']);
    return createTrustedLoader({ installationId: identifier(input.installationId, 200), profileId: identifier(input.profileId, 200),
      releasePublicKey: hex(input.releasePublicKey, 64), selectionPublicKey: hex(input.selectionPublicKey, 64), parseExperienceBundle });
  })().catch(error => { pending = null; throw error; });
}
export async function localUiVerification() { const loader = await localUiLoader(); return (value: unknown) => loader.context(value); }
