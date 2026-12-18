import { canonicalJson } from '@openpane/core';
import { sha256, parseShellContext } from '@openpane/shell';
import { parseDisplayCursor, parseDisplayPage, parseScope } from '@openpane/core';
import { count, identifier } from '@openpane/core/decode';
import { requestUi, uiInput } from './ui-control.js';

import { UiRefusal } from './ui-protocol.js';
import { decodeA2uiBatch } from '@openpane/core/a2ui';

export async function runDisplayCli(action: string | undefined, socket: string, values: Readonly<Record<string, string | boolean | undefined>>, stdin: () => Promise<unknown>): Promise<unknown> {
  const required = (name: string): string => { const value = values[name]; if (typeof value !== 'string' || !value) throw new UiRefusal('invalid-input', `Provide --${name}`); return value; };
  const optional = (name: string): string | undefined => { const value = values[name]; return typeof value === 'string' ? value : undefined; };
  const integer = (name: string): number => { const value = required(name); if (!/^\d+$/.test(value)) throw new UiRefusal('invalid-input', `Invalid --${name}`); return uiInput(() => count(Number(value))); };
  const json = (text: string, name: string): unknown => { try { return JSON.parse(text); } catch { throw new UiRefusal('invalid-input', `Invalid JSON in --${name}`); } };
  if (action === 'schema') return requestUi(socket, { op: 'display-schema' });
  const authority = uiInput(() => parseShellContext(json(required('ui-context-json'), 'ui-context-json')));
  const scope = uiInput(() => parseScope(json(required('scope-json'), 'scope-json')));
  if (action === 'list') {
    if (values.after !== undefined && values['cursor-json'] !== undefined) throw new UiRefusal('invalid-input', 'Use either --after or --cursor-json');
    const cursor = values['cursor-json'] !== undefined ? uiInput(() => parseDisplayCursor(json(required('cursor-json'), 'cursor-json')))
      : values.after !== undefined ? uiInput(() => parseDisplayCursor(json(required('after'), 'after'))) : null;
    const page = await requestUi(socket, { op: 'display-list', authority, subscription: { identity: { installationId: authority.revision.installationId, profileId: authority.revision.profileId, recoveryEpoch: authority.revision.recoveryEpoch }, scope, subscriptionId: optional('subscription-id') ?? `cli:${sha256(canonicalJson(scope))}`, cursor } });
    return page === null ? null : parseDisplayPage(page);
  }
  const publicationId = uiInput(() => identifier(required('publication-id'), 128));
  switch (action) {
    case 'status': return requestUi(socket, { op: 'display-status', authority, scope, publicationId });
    case 'publish': {
      if (values.stdin !== true) throw new UiRefusal('invalid-input', 'Display publication requires --stdin with an A2UI message array');
      const input = await stdin();
      return requestUi(socket, { op: 'display-publish', authority, scope, publicationId,
        expectedRevision: integer('expected-revision'), operations: uiInput(() => decodeA2uiBatch(input)) });
    }
    case 'remove': return requestUi(socket, { op: 'display-remove', authority, scope, publicationId,
      surfaceId: required('surface-id'), expectedRevision: integer('expected-revision') });
    default: throw new UiRefusal('invalid-input', 'Use display schema, publish, list, status or remove');
  }
}
