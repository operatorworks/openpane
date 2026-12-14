import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WindowRecoveryControls } from '@openpane/react/application/WindowRecoveryControls';
import { localConversationSource } from '../../apps/desktop/dist/application/conversation-source.js';

test('empty opaque transfer cursor still offers the next page', () => {
  const markup = renderToStaticMarkup(createElement(WindowRecoveryControls, { runtime: {}, recovery: {
    kind: 'main', windows: [], carries: [], carriesAfter: '', carriesFirstPage: true, carryNotice: null,
  } }));
  assert.match(markup, /More saved transfer text/);
});

test('local display reads stop at the first mismatched reply', async () => {
  const scope = { hostId: 'host', conversationId: 'chat' }; let calls = 0;
  const source = localConversationSource({}, async request => {
    calls++;
    if (request.op === 'context') return { version: 1, hostId: 'host', profileId: 'profile', requestEpoch: 0, recoveryGeneration: 0, revision: 0,
      selection: { revision: 0, deliveryGeneration: 0, selected: { kind: 'builtin' }, previousHealthy: { kind: 'builtin' } }, capabilities: [], fault: null };
    return { kind: 'snapshot', scope: { ...scope, conversationId: 'other' }, subscriptionId: request.subscription.subscriptionId,
      from: request.subscription.cursor, snapshotId: 'snapshot', highWater: 0, publications: [], next: { kind: 'live', epoch: 1, sequence: 0 } };
  });
  await assert.rejects(source.displayRead({ scope, authority: source.authority }, new AbortController().signal), /identity mismatch/);
  assert.equal(calls, 2);
});
