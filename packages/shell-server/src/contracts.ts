import type { ApplyReceipt, ClientCommand, ConversationScope, DisplayPage, DisplayPublication, DisplayReceipt, DisplaySubscription, NativePlacementTarget, Receipt, SubmitResult, UiActionIdentity, UiAcknowledgement, UiOperationIdentity, UiOperationReceipt, UiProfileIdentity, WindowContext } from '@openpane/core';
import type { AuthorityEpochPort, CancellationSignal, ShellContext, ShellFeedEvent, ShellObservation } from '@openpane/shell';
import type { ShellStore, ShellTransaction, ShellVerifiedCandidate } from './storage.js';

export interface ShellOperationResult {
  readonly receipt: UiOperationReceipt;
  readonly requestDigest: string;
  readonly context: ShellContext;
  readonly delivery: ApplyReceipt | null;
  readonly action: ShellActionResult | null;
  readonly removed: readonly string[];
}
export type ShellActionResult = SubmitResult
  | { readonly kind: 'in-flight'; readonly requestId: string }
  | { readonly kind: 'not-admitted'; readonly requestId: string; readonly retryIdentity: UiActionIdentity }
  | { readonly kind: 'prior'; readonly requestId: string; readonly result: SubmitResult };
export type ShellSelectionRequest = { readonly identity: UiOperationIdentity; readonly expectedSequence: number } & ({ readonly candidate: ShellVerifiedCandidate } | { readonly sourceReference: string } | { readonly shellArtifactHash: string; readonly experienceHash: string | null });
export interface ShellRefreshRequest { readonly identity: UiOperationIdentity; readonly expectedSequence: number }
export interface ShellRestoreRequest extends ShellRefreshRequest { readonly expectedBuiltinRecoveryGeneration: number }
export interface ShellPruneRequest { readonly identity: UiOperationIdentity; readonly keep: number }
export interface ShellPresenceRequest { readonly profile: UiProfileIdentity; readonly recoveryEpoch: number; readonly documentId: string; readonly incarnation: string; readonly presenceSequence: number; readonly context: WindowContext; readonly visible: boolean; readonly nativePlacement: boolean; readonly placement: Pick<NativePlacementTarget, 'nativeTransitionId' | 'bindingRevision'> | null; readonly display: DisplaySubscription | null; readonly liveChildren?: readonly string[] }
export interface ShellPaintRequest { readonly context: ShellContext; readonly documentId: string; readonly incarnation: string }
export interface ShellPlacementRequest { readonly context: ShellContext; readonly documentId: string; readonly incarnation: string; readonly operationId: string; readonly transitionId: string }
export interface ShellDisplayRequest { readonly identity: UiOperationIdentity; readonly scope: ConversationScope; readonly expectedRevision: number; readonly operations: readonly import('@openpane/core/a2ui').A2uiMessage[] }
export interface ShellActionRequest { readonly identity: UiActionIdentity; readonly componentId: string; readonly value: string | undefined; readonly documentId: string; readonly incarnation: string; readonly subscriptionId: string }
/** Retained effect admission, outside restorable UI state. Calls require the
 * same active-owner admission as SQL. reserve is atomic across both indexes,
 * durable before returning, and never overwrites or evicts an existing row.
 * A duplicate action ID is returned even if its control/body differs, so the
 * service can report a conflict. Capacity exhaustion must refuse, never evict.
 */
export interface ShellControlIdentity {
  readonly scope: ConversationScope;
  readonly surfaceId: string;
  readonly publicationId: string;
  readonly componentId: string;
  readonly surfaceRevision: number;
}
export interface ShellActionAdmission {
  readonly admission: 'uncertain' | 'not-admitted';
  readonly control: ShellControlIdentity;
  readonly action: import('./display/storage.js').DisplayActionRow;
  readonly semanticDigest: string;
}
export interface ShellActionJournalPort {
  operation(profile: UiProfileIdentity, recoveryEpoch: number, operationId: string): Promise<ShellActionAdmission | null>;
  /** Persist a definite rejection; claim atomically makes a retry uncertain before dispatch. */
  notAdmitted(profile: UiProfileIdentity, actionId: string): Promise<void>;
  claimRetry(profile: UiProfileIdentity, actionId: string): Promise<boolean>;
  control(profile: UiProfileIdentity, control: ShellControlIdentity): Promise<ShellActionAdmission | null>;
  action(profile: UiProfileIdentity, actionId: string): Promise<ShellActionAdmission | null>;
  reserve(profile: UiProfileIdentity, row: ShellActionAdmission): Promise<{ readonly row: ShellActionAdmission; readonly inserted: boolean }>;
}
export interface ShellConversationPort {
  receipt(commandId: string): Promise<Receipt | null>;
  submit(command: ClientCommand, admission: { readonly withAdmission: <T>(admit: () => T) => Promise<T> }): Promise<SubmitResult>;
}
export interface ShellUiState {
  readonly fault: string | null;
  readonly context: ShellContext;
  readonly requestEpoch: number;
  readonly builtinRecoveryGeneration: number;
  readonly previousHealthy: { readonly shellArtifactHash: string; readonly experienceHash: string | null };
  readonly deliveries: readonly ApplyReceipt[];
}
export interface ShellService {
  reconcileInstalledExecutable(profile: UiProfileIdentity): Promise<ShellContext>;
  readUiState(profile: UiProfileIdentity): Promise<ShellUiState>;
  context(profile: UiProfileIdentity): Promise<ShellContext>;
  select(request: ShellSelectionRequest): Promise<ShellOperationResult>;
  status(identity: UiOperationIdentity): Promise<ShellOperationResult>;
  refresh(request: ShellRefreshRequest): Promise<ShellOperationResult>;
  restoreBuiltin(request: ShellRestoreRequest): Promise<ShellOperationResult>;
  acknowledge(ack: UiAcknowledgement): Promise<ShellOperationResult>;
  watch(request: ShellObservation, signal: CancellationSignal): AsyncIterable<ShellFeedEvent>;
  prune(request: ShellPruneRequest): Promise<ShellOperationResult>;
  readExperienceBundle(profile: UiProfileIdentity, digest: string): Promise<import('@openpane/core').ExperienceBundle>;
  present(request: ShellPresenceRequest): Promise<void>;
  recordPaint(request: ShellPaintRequest): Promise<void>;
  reservePlacement(request: ShellPlacementRequest & { readonly target: NativePlacementTarget }): Promise<ShellOperationResult>;
  idlePlacement(request: ShellPlacementRequest): Promise<ShellOperationResult>;
  failPlacement(request: ShellPlacementRequest & { readonly reason: string }): Promise<ShellOperationResult>;
  relay(request: { readonly main: Pick<ShellPresenceRequest, 'profile' | 'recoveryEpoch' | 'documentId' | 'incarnation' | 'context'>; readonly children: readonly ShellPresenceRequest[]; readonly departed: readonly string[] }): Promise<{ readonly context: ShellContext; readonly deliveries: readonly ApplyReceipt[] }>;
  publishDisplay(request: ShellDisplayRequest): Promise<DisplayReceipt>;
  displayStatus(identity: UiOperationIdentity, scope: ConversationScope): Promise<DisplayReceipt>;
  readDisplay(profile: UiProfileIdentity, recoveryEpoch: number, subscription: DisplaySubscription, limits?: { readonly items?: number; readonly bytes?: number }): Promise<DisplayPage>;
  latestDisplay(profile: UiProfileIdentity, scope: ConversationScope, surfaceId: string): Promise<DisplayPublication | null>;
  action(request: ShellActionRequest, conversation: ShellConversationPort): Promise<ShellOperationResult>;
  compact(request: { readonly profile: UiProfileIdentity; readonly expectedRecoveryEpoch: number; readonly expectedRequestEpoch: number; readonly abandonWaits: boolean }): Promise<{ readonly requestEpoch: number }>;
}
/** Admission precedes the connection lock and encloses authority observation and commit. */
export interface ShellAdmissionPort { run<T>(profile: UiProfileIdentity, callback: () => Promise<T>): Promise<T> }
export interface ShellRecoveryMarker {
  readonly profile: UiProfileIdentity;
  readonly targetRecoveryEpoch: number;
  readonly restoreId: string;
  readonly targetSnapshotDigest: string;
  readonly stagedTargetReference: string;
  readonly phase: 'initializing' | 'recovering';
}
export interface ShellRecoveryAdmissionPort {
  pending(profile: UiProfileIdentity): Promise<ShellRecoveryMarker | null>;
  reconcile<T>(profile: UiProfileIdentity, run: (input: { readonly marker: ShellRecoveryMarker; readonly tx: ShellTransaction }) => Promise<T>): Promise<T>;
}
export interface ShellRecoveryController { reconcileRecovery(profile: UiProfileIdentity): Promise<ShellContext> }
export interface ShellServer { readonly service: ShellService; readonly recovery: ShellRecoveryController; close(): Promise<void> }
export interface SelectionSigningPort { sign(bytes: Uint8Array): string; readonly publicKey: string }
export interface ShellSourcePort { read(reference: string, maximumBytes: number, signal?: CancellationSignal): Promise<Uint8Array> }
export interface ShellBuildPort { build(reference: string, source: ShellSourcePort, signal?: CancellationSignal): Promise<ShellVerifiedCandidate> }
export interface ShellAuthorizationPort { actionActor(profile: UiProfileIdentity, documentId: string, incarnation: string): Promise<string>; authorize(profile: UiProfileIdentity, operation: string, scope?: ConversationScope): Promise<void> }
export interface ShellClock { now(): number }
export interface ShellLimits { readonly operations: number; readonly metadataBytes: number; readonly historyBytes: number; readonly contentBytes: number; readonly contents: number; readonly cohort: number; readonly outbox: number; readonly presence: number; readonly pins: number }
export interface ShellServerOptions {
  readonly profile: UiProfileIdentity;
  readonly store: ShellStore;
  readonly authority: AuthorityEpochPort;
  readonly admission: ShellAdmissionPort;
  readonly recoveryAdmission: ShellRecoveryAdmissionPort;
  readonly actionJournal: ShellActionJournalPort;
  readonly signer: SelectionSigningPort;
  readonly releasePublicKey: string;
  readonly build: ShellBuildPort;
  readonly source: ShellSourcePort;
  readonly authorization: ShellAuthorizationPort;
  readonly clock: ShellClock;
  readonly limits: ShellLimits;
  readonly builtin: ShellVerifiedCandidate;
  readonly verifyContext: (context: ShellContext) => ShellContext;
}
