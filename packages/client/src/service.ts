import { transcriptProjection } from '@openpane/core/conversation';
import type { ServiceConnection } from '@openpane/contracts/service';
import { createServiceConnection } from './service-engine.js';
import type { ServiceConnectionOptions } from '@openpane/react/application/source-connection';

export type { ServiceConnection, ServiceMetadata } from '@openpane/contracts/service';


export interface BrowserConnectionOptions extends ServiceConnectionOptions {
  readonly fetch?: typeof globalThis.fetch;
}
export function createBrowserConnection(options: BrowserConnectionOptions = {}): ServiceConnection {
  const fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  return createServiceConnection((body, { op, signal }) => fetch(op === 'image-upload' || op === 'image-read' ? '/api/v1/images' : '/api/v1', { method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' }, body, signal, keepalive: op === 'close' }),
    transcriptProjection, options);
}
