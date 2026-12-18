import { ShellInvalidInput, ShellRefusal, ShellSelectionConflict } from '@openpane/shell-server';
import { createConnection, createServer } from 'node:net';
import type { Socket } from 'node:net';
import { chmodSync, lstatSync, unlinkSync } from 'node:fs';
import { dirname } from 'node:path';
import { UiFrames, uiFrame, uiResponse } from './ui-frames.js';
import { parseUiRequest, UiRefusal, UiTimeout } from './ui-protocol.js';
import type { UiAuthorizedRequest } from './ui-protocol.js';

export function uiFailure(error: unknown): { readonly ok: false; readonly code: string; readonly error: string } {
  if (error instanceof ShellInvalidInput) return { ok: false, code: 'invalid-input', error: error.message.slice(0, 500) };
  if (error instanceof ShellSelectionConflict) return { ok: false, code: 'stale-revision', error: error.message };
  if (error instanceof ShellRefusal) return { ok: false, code: ({ denied: 'forbidden-scope', conflict: 'conflict', busy: 'unavailable', stale: 'expired', limit: 'capacity', not_found: 'not-found' } as const)[error.reason], error: error.message.slice(0, 500) };
  return error instanceof UiRefusal ? { ok: false, code: error.code, error: error.message.slice(0, 500) }
    : { ok: false, code: 'unavailable', error: 'UI operation failed. Restore UI storage or inspect host status before retrying.' };
}
export function uiInput<T>(parse: () => T): T {
  try { return parse(); } catch (error) {
    if (error instanceof UiRefusal) throw error;
    throw new UiRefusal('invalid-input', error instanceof Error ? error.message.slice(0, 500) : 'Invalid UI input');
  }
}
export async function startUiControl(path: string, execute: (request: UiAuthorizedRequest) => Promise<unknown>): Promise<{ close(): Promise<void> }> {
  try {
    const stat = lstatSync(path);
    if (!stat.isSocket() || stat.uid !== process.getuid?.()) throw new Error('Foreign UI socket path');
    unlinkSync(path);
  } catch (error) { if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error; }
  let closing = false;
  const sockets = new Set<Socket>();
  const server = createServer(socket => {
    const reader = new UiFrames(socket);
    sockets.add(socket);
    socket.once('close', () => { sockets.delete(socket); reader.close(); });
    void (async () => {
      try {
        const frame = await reader.next();
        const request = uiInput(() => parseUiRequest(frame));
        if (closing || !reader.alive) throw new UiRefusal('unavailable', 'UI service is shutting down');
        if (reader.queued) throw new UiRefusal('invalid-input', 'UI operations accept one request frame');
        const value = await execute(request);
        socket.end(uiFrame({ ok: true, value }));
      } catch (error) {
        if (!socket.destroyed) socket.end(uiFrame(uiFailure(error)));
      }
    })();
  });
  try {
    await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(path, () => { server.off('error', reject); resolve(); }); });
    chmodSync(path, 0o600);
  } catch (error) {
    for (const socket of sockets) socket.destroy();
    await new Promise<void>(resolve => { server.close(() => resolve()); });
    throw error;
  }
  return { close() {
    closing = true;
    const deadline = setTimeout(() => { for (const socket of sockets) socket.destroy(); }, 6000);
    return new Promise<void>((resolve, reject) => server.close(error => {
      clearTimeout(deadline);
      try { unlinkSync(path); } catch (error) { if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) { reject(error); return; } }
      if (error) reject(error); else resolve();
    }));
  } };
}
function checkSocket(path: string): void {
  for (const [target, socketFile] of [[dirname(path), false], [path, true]] as const) {
    let stat;
    try { stat = lstatSync(target); } catch { throw new UiRefusal('unavailable', 'Host unavailable; start ./openpane with this profile'); }
    if (stat.isSymbolicLink() || stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0 || (socketFile ? !stat.isSocket() : !stat.isDirectory())) throw new UiRefusal('unavailable', 'UI socket must be in an existing private directory owned by this user');
  }
}
export async function requestUi(path: string, request: unknown, timeoutMs = 10000): Promise<unknown> {
  checkSocket(path);
  const input = uiFrame(request);
  const socket = createConnection(path), reader = new UiFrames(socket);
  let connected = false;
  const deadline = setTimeout(() => socket.destroy(new UiTimeout('UI response timed out')), timeoutMs);
  try {
    socket.once('connect', () => { connected = true; socket.write(input); });
    return uiResponse(await reader.next(timeoutMs));
  } catch (error) {
    const message = connected ? 'UI response is unconfirmed. For a change, inspect its status and reuse the original request or publication ID.' : 'UI host could not be reached. Check that this profile is running, then retry the original request.';
    if (error instanceof UiTimeout) throw new UiTimeout(message);
    if (error instanceof UiRefusal) throw error;
    throw new UiRefusal('unavailable', message);
  } finally { clearTimeout(deadline); reader.close(); }
}
