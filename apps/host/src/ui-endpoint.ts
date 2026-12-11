import type { IncomingMessage, ServerResponse } from 'node:http';
import type { UiStore } from './ui-store.js';
import { parseUiRequest, UI_FRAME_BYTES, UiRefusal } from './ui-protocol.js';
import { uiFailure } from './ui-control.js';
import { json, readJson } from './framing.js';
import type { HostObservability } from './observability.js';

export function uiEndpoint(store: UiStore | null, fault: string | null, observability: HostObservability, isClosing: () => boolean) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const startTime = performance.timeOrigin + performance.now();
    let outcome: 'ok' | 'unavailable' = 'ok';
    let executing = false;
    try {
      if (isClosing()) throw new UiRefusal('unavailable', 'UI service is shutting down');
      const origin = `http://127.0.0.1:${request.socket.localPort}`;
      if (request.headersDistinct.host?.length !== 1 || request.headers.host !== new URL(origin).host) throw new Error('Host mismatch');
      if (request.url?.startsWith('/ui-assets/')) throw new UiRefusal('not-found', 'Declarative experience assets are retired');
      if (request.url !== '/api/ui/v1' || request.method !== 'POST' || request.headersDistinct.origin?.length !== 1 || request.headers.origin !== origin || request.headersDistinct['content-type']?.length !== 1 || request.headers['content-type'] !== 'application/json') throw new Error('Origin or content type mismatch');
      const operation = parseUiRequest(await readJson(request, UI_FRAME_BYTES, 5000));
      if (!['context', 'state', 'relay', 'placement-reserve', 'placement-idle', 'placement-failed', 'ack', 'paint', 'restore', 'display-list'].includes(operation.op)) throw new Error('UI operation requires the local CLI');
      if (!store) throw new UiRefusal('unavailable', fault ?? 'UI database unavailable; builtin appearance remains active');
      executing = true;
      json(response, 200, { ok: true, value: await store.execute(operation) }, {}, 1024 * 1024);
    } catch (error) {
      outcome = 'unavailable';
      const failure = uiFailure(error instanceof UiRefusal || executing ? error : new UiRefusal('invalid-input', error instanceof Error ? error.message : 'Invalid UI request'));
      if (!response.headersSent) json(response, failure.code === 'not-found' ? 404 : failure.code === 'unavailable' ? 503 : 400, failure);
    }
    finally { observability.record({ operation: 'ui', client: 'browser-development', outcome, startTime, statusCode: response.headersSent ? response.statusCode : null }); }
  };
}
