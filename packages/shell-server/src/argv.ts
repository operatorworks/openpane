import { parseArgs } from 'node:util';
import { parseScope } from '@openpane/core';
import type { ConversationScope, UiOperationIdentity } from '@openpane/core';
import { count } from '@openpane/core/decode';
import { parseUiRevision } from '@openpane/shell';
import type { ShellContext } from '@openpane/shell';

export type ShellArgvIntent =
  | { readonly kind: 'query'; readonly command: 'context' | 'targets' | 'experience schema' | 'display schema'; readonly after: string | null }
  | { readonly kind: 'operation'; readonly command: 'experience apply' | 'experience refresh' | 'experience restore' | 'experience prune' | 'status' | 'wait'; readonly context: ShellContext; readonly identity: UiOperationIdentity;
      readonly expectedSequence: number; readonly expectedBuiltinRecoveryGeneration: number | null; readonly keep: number | null; readonly waitMs: number; readonly source: { readonly kind: 'directory'; readonly reference: string } | { readonly kind: 'stdin' } | null }
  | { readonly kind: 'display'; readonly command: 'display publish' | 'display remove' | 'display status' | 'display list'; readonly context: ShellContext; readonly scope: ConversationScope; readonly values: Readonly<Record<string, string | boolean | undefined>> }
  | { readonly kind: 'compact'; readonly context: ShellContext; readonly expectedRequestEpoch: number; readonly abandonWaits: boolean };
const flags: Readonly<Record<string, readonly string[]>> = {
  context: [], targets: ['after'], 'experience schema': [], 'display schema': [],
  'experience apply': ['request-id', 'expected-revision', 'directory', 'stdin'],
  'experience refresh': ['request-id', 'expected-revision'], 'experience restore': ['request-id', 'expected-revision', 'expected-recovery-generation', 'builtin'],
  'experience prune': ['request-id', 'keep'], status: ['request-id'], wait: ['request-id', 'wait-ms'],
  'maintenance compact': ['expected-epoch', 'abandon-waits'],
  'display publish': ['scope-json', 'publication-id', 'expected-revision', 'stdin'], 'display remove': ['scope-json', 'publication-id', 'expected-revision', 'surface-id'],
  'display status': ['scope-json', 'publication-id'], 'display list': ['scope-json', 'after', 'cursor-json', 'subscription-id'],
};
/** Parse only bounded arguments. The host owns socket/owner resolution, source
 * reads, stdin and output. Maintenance restore is deliberately absent. Context
 * syntax is decoded here and its signature is verified by service admission. */
export function decodeUiArgv(args: readonly string[]): ShellArgvIntent {
  if (args.length > 64 || args.some(value => Buffer.byteLength(value) > 64 * 1024)) throw new TypeError('UI argv exceeds bounds');
  const options: Record<string, { type: 'string' | 'boolean' }> = { 'ui-context-json': { type: 'string' } };
  for (const names of Object.values(flags)) for (const name of names) options[name] = { type: ['stdin', 'builtin', 'abandon-waits'].includes(name) ? 'boolean' : 'string' };
  const { values, positionals } = parseArgs({ args: [...args], allowPositionals: true, options });
  if (positionals.length > 2) throw new TypeError('Unexpected UI arguments');
  const command = positionals.join(' '), allowed = flags[command];
  if (!allowed || Object.keys(values).some(name => name !== 'ui-context-json' && !allowed.includes(name))) throw new TypeError('Unsupported UI command or flag');
  const required = (name: string): string => { const value = values[name]; if (typeof value !== 'string' || !value) throw new TypeError(`Provide --${name}`); return value; };
  const integer = (name: string): number => { const value = required(name); if (!/^\d+$/.test(value)) throw new TypeError(`Invalid --${name}`); return count(Number(value)); };
  if (command === 'context' || command === 'targets' || command === 'experience schema' || command === 'display schema') return { kind: 'query', command, after: typeof values.after === 'string' ? values.after : null };
  const raw = JSON.parse(required('ui-context-json'));
  const revision = parseUiRevision(raw.revision), cursor = raw.cursor;
  if (!cursor || Object.keys(cursor).sort().join(',') !== 'deliveryGeneration,position') throw new TypeError('Invalid shell context cursor');
  const context: ShellContext = { revision, cursor: { position: count(cursor.position), deliveryGeneration: count(cursor.deliveryGeneration) } };
  if (command === 'maintenance compact') return { kind: 'compact', context, expectedRequestEpoch: integer('expected-epoch'), abandonWaits: values['abandon-waits'] === true };
  if (command === 'display publish' || command === 'display remove' || command === 'display status' || command === 'display list') {
    const scope = parseScope(JSON.parse(required('scope-json')));
    if (values.after !== undefined && values['cursor-json'] !== undefined) throw new TypeError('Use either after or cursor-json');
    return { kind: 'display', command, context, scope, values };
  }
  const identity = { installationId: revision.installationId, profileId: revision.profileId, recoveryEpoch: revision.recoveryEpoch, operationId: required('request-id') };
  if (command === 'experience apply' || command === 'experience refresh' || command === 'experience prune' || command === 'experience restore') {
    const uuid = '[\\da-f]{8}-[\\da-f]{4}-[\\da-f]{4}-[\\da-f]{4}-[\\da-f]{12}';
    const grammar = new RegExp(command === 'experience restore' ? `^recovery:\\d+:${uuid}$` : `^\\d+:${uuid}$`, 'i');
    if (!grammar.test(identity.operationId)) throw new TypeError('Invalid UI request identity');
  }
  let source: Extract<ShellArgvIntent, { kind: 'operation' }>['source'] = null;
  if (command === 'experience apply') {
    if (Boolean(values.stdin) === Boolean(values.directory)) throw new TypeError('Use exactly one of directory or stdin');
    source = values.stdin ? { kind: 'stdin' } : { kind: 'directory', reference: required('directory') };
  }
  if (command === 'experience restore' && !values.builtin) throw new TypeError('Restore requires builtin');
  const expectedSequence = ['experience apply', 'experience refresh', 'experience restore'].includes(command) ? integer('expected-revision') : revision.sequence;
  if (expectedSequence !== revision.sequence) throw new TypeError('Expected revision differs from supplied context');
  const waitMs = command === 'wait' ? values['wait-ms'] === undefined ? 30_000 : integer('wait-ms') : 0;
  if (waitMs > 30_000) throw new TypeError('Wait exceeds deadline limit');
  if (command !== 'experience apply' && command !== 'experience refresh' && command !== 'experience restore' && command !== 'experience prune' && command !== 'status' && command !== 'wait') throw new TypeError('Unsupported UI operation');
  return { kind: 'operation', command, identity, context, expectedSequence, source, waitMs,
    expectedBuiltinRecoveryGeneration: command === 'experience restore' ? integer('expected-recovery-generation') : null,
    keep: command === 'experience prune' ? integer('keep') : null };
}
