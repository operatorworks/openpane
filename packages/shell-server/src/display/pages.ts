import { randomUUID } from 'node:crypto';
import { DISPLAY_PAGE_LIMITS, parseDisplayPage, sameScope } from '@openpane/core';
import type { DisplayCursor, DisplayPage, DisplayPublication, DisplaySubscription } from '@openpane/core';
import type { ShellProfileRow, ShellTransaction } from '../storage.js';
import type { DisplayLeaseRow } from './storage.js';
import { ShellRefusal } from '../errors.js';
import { bytes, digest } from '../requests.js';

/** Snapshot and its high-water are read under the caller's single transaction.
 * Issued positions are durable, and never re-stamped with the current epoch. */
export async function readPage(tx: ShellTransaction, row: ShellProfileRow, subscription: DisplaySubscription, now: number, limits: { readonly items?: number; readonly bytes?: number } = {}): Promise<DisplayPage> {
  const maximumItems = Math.min(DISPLAY_PAGE_LIMITS.items, limits.items ?? DISPLAY_PAGE_LIMITS.items);
  const maximumBytes = Math.min(DISPLAY_PAGE_LIMITS.bytes, limits.bytes ?? DISPLAY_PAGE_LIMITS.bytes);
  if (!Number.isSafeInteger(maximumItems) || maximumItems < 1 || !Number.isSafeInteger(maximumBytes) || maximumBytes < 256) throw new ShellRefusal('limit', 'Display page budget exhausted');
  const bounded = (page: DisplayPage): DisplayPage => { if (bytes({ ok: true, value: page }) > maximumBytes) throw new ShellRefusal('limit', 'Display page budget exhausted'); return parseDisplayPage(page); };
  await tx.display.removeExpiredLeases(now);
  const { scope, subscriptionId, cursor } = subscription;
  const authority = { ...row.profile, recoveryEpoch: row.context.revision.recoveryEpoch };
  if (subscription.identity.installationId !== authority.installationId || subscription.identity.profileId !== authority.profileId || subscription.identity.recoveryEpoch !== authority.recoveryEpoch) throw new ShellRefusal('stale', 'Display subscription authority changed');
  const identity = { identity: authority, scope, subscriptionId }, epoch = row.requestEpoch, recoveryEpoch = row.context.revision.recoveryEpoch;
  const reset = (): DisplayPage => bounded({ ...identity, kind: 'reset', from: cursor });
  const liveId = 'live:' + digest([scope, subscriptionId]);
  const valid = (lease: DisplayLeaseRow | null): lease is DisplayLeaseRow => lease !== null && sameScope(lease.scope, scope) && lease.subscriptionId === subscriptionId &&
    lease.recoveryEpoch === recoveryEpoch && lease.requestEpoch === epoch && lease.expiresAt >= now;
  async function issue(sequence: number): Promise<void> {
    const prior = await tx.display.lease(liveId);
    const sequences = valid(prior) ? [...new Set([...prior.sequences, sequence])].slice(-64) : [sequence];
    await tx.display.putLease({ id: liveId, scope, subscriptionId, requestEpoch: epoch, recoveryEpoch, highWater: sequence,
      afters: [], sequences, complete: true, expiresAt: now + 60_000 });
  }
  if (cursor?.kind === 'live') {
    const lease = await tx.display.lease(liveId);
    if (cursor.epoch !== epoch || !valid(lease) || !lease.sequences.includes(cursor.sequence)) return reset();
    const highWater = await tx.display.head();
    if (cursor.sequence > highWater) return reset();
    const rows = await tx.display.after(scope, cursor.sequence, maximumItems + 1), publications: DisplayPublication[] = [];
    const page = (sequence: number): DisplayPage => ({ ...identity, from: cursor, kind: 'changes', highWater,
      changes: publications.map(publication => ({ kind: 'published', publication })), next: { identity: authority, kind: 'live', epoch, sequence } });
    let nextSequence = highWater;
    for (const item of rows.slice(0, maximumItems)) {
      publications.push(item.publication);
      if (bytes({ ok: true, value: page(item.publication.sequence) }) > maximumBytes) { publications.pop(); break; }
    }
    if (publications.length < rows.length) {
      const last = publications.at(-1);
      if (!last) throw new ShellRefusal('limit', 'Display page budget exhausted');
      nextSequence = last.sequence;
    }
    const result = bounded(page(nextSequence));
    await issue(nextSequence); return result;
  }
  let lease: DisplayLeaseRow | null = null;
  if (cursor) {
    lease = await tx.display.lease(cursor.snapshotId);
    if (!valid(lease) || lease.highWater !== cursor.highWater || !lease.afters.includes(cursor.after)) return reset();
  } else {
    const existing = await tx.display.leases(scope, subscriptionId, 129);
    lease = existing.find(candidate => valid(candidate) && !candidate.complete) ?? null;
    if (!lease) lease = { id: randomUUID(), scope, subscriptionId, requestEpoch: epoch, recoveryEpoch, highWater: await tx.display.head(),
      afters: [0], sequences: [], complete: false, expiresAt: now + 60_000 };
  }
  const after = cursor?.after ?? 0, highWater = lease.highWater, snapshotId = lease.id;
  const rows = await tx.display.snapshot(scope, highWater, after, maximumItems + 1), publications: DisplayPublication[] = [];
  const page = (next: DisplayCursor): DisplayPage => ({ ...identity, kind: 'snapshot', from: cursor, snapshotId, highWater, publications, next });
  for (const [index, item] of rows.slice(0, maximumItems).entries()) {
    publications.push(item.publication);
    if (bytes({ ok: true, value: page(index + 1 < rows.length ? { identity: authority, kind: 'snapshot', snapshotId, highWater, after: item.publication.sequence } : { identity: authority, kind: 'live', epoch, sequence: highWater }) }) > maximumBytes) { publications.pop(); break; }
  }
  const more = publications.length < rows.length, last = publications.at(-1);
  if (more && !last) throw new ShellRefusal('limit', 'Display page budget exhausted');
  const next: DisplayCursor = more && last ? { identity: authority, kind: 'snapshot', snapshotId, highWater, after: last.sequence } : { identity: authority, kind: 'live', epoch, sequence: highWater };
  await tx.display.putLease({ ...lease, afters: [...new Set([...lease.afters, ...(next.kind === 'snapshot' ? [next.after] : [])])], complete: next.kind === 'live', expiresAt: now + 60_000 });
  if (next.kind === 'live') await issue(highWater);
  return bounded(page(next));
}
