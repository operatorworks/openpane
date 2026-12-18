import type { IncomingMessage, ServerResponse } from 'node:http';
import { shellAssetMime } from '@openpane/shell';
import { extname } from 'node:path';

const TYPES: Readonly<Record<string, string>> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
// Image previews render host bytes through blob: URLs.
export const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; connect-src 'self' ipc: http://ipc.localhost; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
export function serveAsset(files: ReadonlyMap<string, Buffer>, request: IncomingMessage, response: ServerResponse, origin: string): void {
  if (request.method !== 'GET' && request.method !== 'HEAD') throw new Error('Unsupported method');
  const pathname = decodeURIComponent(new URL(request.url ?? '/', origin).pathname);
  const name = pathname === '/' ? 'browser.html' : pathname.slice(1);
  const bytes = files.get(name);
  if (!bytes) { response.writeHead(404, { 'cache-control': 'no-store' }); response.end(); return; }
  response.writeHead(200, { 'content-type': (name.startsWith('browser-shell/') ? shellAssetMime(name.slice('browser-shell/'.length)) : TYPES[extname(name)]) ?? 'application/octet-stream', 'cache-control': 'no-store',
    'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'content-security-policy': CSP });
  response.end(request.method === 'HEAD' ? undefined : bytes);
}
