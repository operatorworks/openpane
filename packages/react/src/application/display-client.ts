import { canonicalJson, sameDisplaySurfaceIdentity, sameScope } from '@openpane/core';
import { a2uiLimits } from '@openpane/core/a2ui';
import type { ConversationScope, DisplayDelivery, DisplayPage, DisplayPublication, DisplaySubscription } from '@openpane/core';

export type DisplayView = { readonly kind: 'none' }
  | { readonly kind: 'loading' | 'ready'; readonly scope: ConversationScope; readonly publications: readonly DisplayPublication[]; readonly subscriptionId: string }
  | { readonly kind: 'unavailable'; readonly scope: ConversationScope; readonly publications: readonly DisplayPublication[]; readonly reason: string; readonly subscriptionId: string | null };
export const NO_DISPLAY: DisplayView = { kind: 'none' };
export function displayPageNeedsFollowUp(page: DisplayPage): boolean {
  switch (page.kind) {
    case 'reset': return true;
    case 'snapshot': return page.next.kind === 'snapshot';
    case 'changes': return page.next.sequence < page.highWater;
  }
}
interface Stage { readonly id: string; readonly highWater: number; readonly publications: Map<string, DisplayPublication>; readonly ids: Set<string> }
/** One subscription belongs to one profile, scope and document-local generation. */
export class DisplayClient {
  private recoveryEpoch: number | null = null;
  private profileId: string | null = null;
  private hostId: string | null = null;
  private selected: ConversationScope | null = null;
  private current: DisplaySubscription | null = null;
  private view: DisplayView = NO_DISPLAY;
  private stage: Stage | null = null;
  private resetAttempted = false;
  getSnapshot(): DisplayView { return this.view; }
  subscription(): DisplaySubscription | null { return this.current; }
  needsPaging(): boolean { return this.view.kind === 'loading'; }
  profile(profileId: string, hostId: string, recoveryEpoch: number): boolean {
    if (this.profileId === profileId && this.hostId === hostId && this.recoveryEpoch === recoveryEpoch) return false;
    this.recoveryEpoch = recoveryEpoch; this.profileId = profileId; this.hostId = hostId; this.reset(this.selected, false); return true;
  }
  select(scope: ConversationScope | null): boolean {
    if (scope === null ? this.selected === null : this.selected !== null && sameScope(scope, this.selected)) return false;
    this.reset(scope, false); return true;
  }
  refresh(): boolean { if (!this.selected) return false; this.reset(this.selected, true); return true; }
  private reset(scope: ConversationScope | null, retain: boolean): void {
    const publications = retain && this.view.kind !== 'none' ? this.view.publications : [];
    scope = scope === null ? null : { hostId: scope.hostId, conversationId: scope.conversationId };
    this.resetAttempted = false;
    this.selected = scope; this.stage = null;
    if (!scope) { this.current = null; this.view = NO_DISPLAY; return; }
    if (this.hostId !== null && scope.hostId !== this.hostId) {
      this.current = null; this.view = { kind: 'unavailable', scope, publications: [], subscriptionId: null, reason: 'This chat belongs to another host. Reconnect to view its surfaces.' }; return;
    }
    if (this.profileId === null || this.hostId === null || this.recoveryEpoch === null) { this.current = null; this.view = { kind: 'loading', scope, publications: [], subscriptionId: crypto.randomUUID() }; return; }
    this.current = { identity: { installationId: this.hostId!, profileId: this.profileId!, recoveryEpoch: this.recoveryEpoch! }, scope, subscriptionId: crypto.randomUUID(), cursor: null };
    this.view = { kind: 'loading', scope, publications, subscriptionId: this.current.subscriptionId };
  }
  accept(delivery: DisplayDelivery | null): boolean {
    const current = this.current;
    if (!delivery || !current) return false;
    const identity = delivery.kind === 'page' ? delivery.page : delivery;
    if (canonicalJson(identity.identity) !== canonicalJson(current.identity) || !sameScope(identity.scope, current.scope) || identity.subscriptionId !== current.subscriptionId || canonicalJson(identity.from) !== canonicalJson(current.cursor)) return false;
    const { scope, subscriptionId, cursor } = current;
    const existing = this.view.kind === 'none' ? [] : this.view.publications;
    if (delivery.kind === 'unavailable') {
      this.view = { kind: 'unavailable', scope, subscriptionId, publications: existing, reason: delivery.reason };
      return false;
    }
    try {
      const { page } = delivery;
      if (page.kind === 'reset') return this.recover('Conversation surface paging was reset. Refresh to retry.');
      if (page.kind === 'snapshot') {
        if (cursor === null) this.stage = { id: page.snapshotId, highWater: page.highWater, publications: new Map(), ids: new Set() };
        const stage = this.stage;
        if (!stage || stage.id !== page.snapshotId || stage.highWater !== page.highWater) throw new Error('Display snapshot identity changed');
        for (const publication of page.publications) {
          if (!sameScope(publication.scope, scope)) throw new Error('Display scope mismatch');
          if (stage.publications.has(publication.surfaceId) || stage.ids.has(publication.publicationId)) throw new Error('Duplicate snapshot publication');
          stage.ids.add(publication.publicationId);
          stage.publications.set(publication.surfaceId, publication);
        }
        if (stage.publications.size > a2uiLimits.lifetimeSurfaces) throw new Error('Display snapshot exceeds capacity');
        if (page.next.kind === 'live') {
          const previous = new Map(existing.map(publication => [publication.surfaceId, publication]));
          for (const publication of stage.publications.values()) merge(previous, publication);
          this.view = { kind: 'ready', scope, subscriptionId, publications: ordered([...stage.publications.keys()].map(id => previous.get(id)!)) };
          this.stage = null;
          this.resetAttempted = false;
        } else if (this.view.kind !== 'loading') {
          this.view = { kind: 'loading', scope, subscriptionId, publications: existing };
        }
      } else {
        if (cursor?.kind !== 'live') throw new Error('Display changes arrived before a complete snapshot');
        const publications = new Map(existing.map(publication => [publication.surfaceId, publication]));
        for (const change of page.changes) {
          if (!sameScope(change.publication.scope, scope)) throw new Error('Display scope mismatch');
          merge(publications, change.publication);
        }
        if (publications.size > a2uiLimits.lifetimeSurfaces) throw new Error('Display changes exceed capacity');
        const kind = displayPageNeedsFollowUp(page) ? 'loading' : 'ready';
        if (page.changes.length || this.view.kind !== kind) {
          this.view = { kind, scope, subscriptionId, publications: ordered([...publications.values()]) };
        }
      }
      this.current = { ...current, cursor: page.next };
      return canonicalJson(cursor) !== canonicalJson(page.next);
    } catch {
      return this.recover('Conversation surface data could not be validated. Refresh to retry.');
    }
  }

  disconnected(): void {
    if (this.view.kind === 'none' || this.view.kind === 'unavailable' || !this.view.publications.length) return;
    this.view = { ...this.view, kind: 'unavailable', reason: 'Connection to conversation surfaces was lost.' };
  }

  private recover(reason: string): boolean {
    const current = this.current;
    if (!current) return false;
    const { scope, subscriptionId } = current;
    const publications = this.view.kind === 'none' ? [] : this.view.publications;
    this.stage = null;
    if (this.resetAttempted) {
      this.view = { kind: 'unavailable', scope, subscriptionId, publications, reason };
      return false;
    }
    this.resetAttempted = true;
    this.current = { ...current, cursor: null };
    this.view = { kind: 'loading', scope, subscriptionId, publications };
    return true;
  }
}

function ordered(publications: DisplayPublication[]): readonly DisplayPublication[] {
  return publications.sort((a, b) => a.position - b.position);
}

function merge(publications: Map<string, DisplayPublication>, next: DisplayPublication): void {
  const prior = publications.get(next.surfaceId);
  if (prior && (!sameDisplaySurfaceIdentity(prior, next) ||
    prior.revision > next.revision || prior.revision === next.revision &&
    (prior.digest !== next.digest || prior.sequence !== next.sequence || prior.publicationId !== next.publicationId))) {
    throw new Error('Display surface identity changed');
  }
  if (!prior || prior.revision !== next.revision) publications.set(next.surfaceId, next);
}
