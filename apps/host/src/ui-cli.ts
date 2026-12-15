import { fileURLToPath, pathToFileURL } from 'node:url';
import { restoreUiOffline } from './ui-maintenance.js';
import { parseArgs } from 'node:util';
import { join, resolve } from 'node:path';
import { record } from '@openpane/core/decode';
import { decodeUiArgv } from '@openpane/shell-server';
import { requestUi, uiInput } from './ui-control.js';
import { UI_FRAME_BYTES, UiRefusal, UiTimeout } from './ui-protocol.js';
import { readExperienceDirectory } from './experience-bundle.js';
import { a2uiLimits } from '@openpane/core/a2ui';
import { runDisplayCli } from './ui-display-cli.js';

async function stdin(maxBytes = UI_FRAME_BYTES): Promise<unknown> {
  const chunks: Buffer[] = []; let bytes = 0;
  for await (const chunk of process.stdin) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > maxBytes) throw new UiRefusal('invalid-input', 'UI stdin exceeds byte limit');
    chunks.push(buffer);
  }
  return uiInput(() => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))));
}
export async function runUiCli(args: readonly string[], entry: string): Promise<void> {
  let directory: string | undefined;
  const rest: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (arg === '--data-dir' || arg.startsWith('--data-dir=')) {
      if (directory !== undefined) throw new UiRefusal('invalid-input', 'Duplicate data directory');
      directory = arg === '--data-dir' ? args[++index] : arg.slice('--data-dir='.length);
    } else rest.push(arg);
  }
  if (!directory) throw new UiRefusal('invalid-input', 'Provide --data-dir for the running host');
  const socket = join(resolve(directory), 'ui.sock');
  const write = (value: unknown) => { process.stdout.write(JSON.stringify(value) + '\n'); };
  if (rest[0] === 'maintenance' && rest[1] === 'restore') {
    const { values, positionals } = uiInput(() => parseArgs({ args: rest.slice(2), options: { snapshot: { type: 'string' }, 'restore-id': { type: 'string' }, builtin: { type: 'boolean' } } }));
    if (positionals.length || !!values.snapshot === !!values.builtin || !values['restore-id']) throw new UiRefusal('invalid-input', 'Provide restore-id and exactly one of snapshot or builtin');
    write(await restoreUiOffline({ directory: resolve(directory), assetsDirectory: fileURLToPath(new URL('../../desktop/web-dist-browser/', pathToFileURL(entry))), snapshot: values.snapshot ? resolve(values.snapshot) : null, restoreId: values['restore-id'] })); return;
  }
  const intent = uiInput(() => decodeUiArgv(rest));
  switch (intent.kind) {
    case 'query': {
      const op = { context: 'context', targets: 'targets', 'experience schema': 'schema', 'display schema': 'display-schema' }[intent.command];
      write(await requestUi(socket, op === 'targets' ? { op, after: intent.after } : { op })); return;
    }
    case 'display': write(await runDisplayCli(intent.command.slice('display '.length), socket, { ...intent.values, 'ui-context-json': JSON.stringify(intent.context) }, () => stdin(a2uiLimits.bytes))); return;
    case 'compact': write(await requestUi(socket, { op: 'compact', authority: intent.context, expectedEpoch: intent.expectedRequestEpoch, abandonWaits: intent.abandonWaits })); return;
    case 'operation': {
      const common = { authority: intent.context, requestId: intent.identity.operationId };
      switch (intent.command) {
        case 'experience apply': {
          const bundle = intent.source?.kind === 'directory' ? await readExperienceDirectory(resolve(intent.source.reference)) : await stdin();
          write(await requestUi(socket, { ...common, op: 'apply', expectedRevision: intent.expectedSequence, bundle })); return;
        }
        case 'experience refresh': write(await requestUi(socket, { ...common, op: 'refresh', expectedRevision: intent.expectedSequence })); return;
        case 'experience restore': write(await requestUi(socket, { ...common, op: 'restore', expectedRevision: intent.expectedSequence, expectedRecoveryGeneration: intent.expectedBuiltinRecoveryGeneration })); return;
        case 'experience prune': write(await requestUi(socket, { ...common, op: 'prune', keep: intent.keep })); return;
        case 'status': write(await requestUi(socket, { ...common, op: 'status' })); return;
        case 'wait': {
          const deadline = performance.now() + intent.waitMs; let last: Record<string, unknown> | null = null;
          for (;;) {
            const remaining = intent.waitMs === 0 ? 10000 : deadline - performance.now();
            if (last && remaining <= 0) { write({ ...last, waitEnded: true }); return; }
            let result: Record<string, unknown>;
            try { result = record(await requestUi(socket, { ...common, op: 'status' }, Math.max(1, remaining))); }
            catch (error) { if (!last || !(error instanceof UiTimeout)) throw error; write({ ...last, waitEnded: true }); return; }
            last = result;
            if (result.outcome !== 'pending' || performance.now() >= deadline) { write({ ...result, waitEnded: result.outcome === 'pending' }); return; }
            await new Promise(resolve => setTimeout(resolve, Math.min(300, Math.max(0, deadline - performance.now()))));
          }
        }
      }
    }
  }
}
