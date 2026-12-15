import type {
  ConversationScope, ExperienceBundle, Json, UiAcknowledgement, UiActionIdentity,
  UiContentIdentity, UiFeedPosition, UiRevisionReference, UiOperationIdentity, UiOperationReceipt, UiProfileIdentity,
  UiRevisionIdentity,
} from '@openpane/core';

/** Signed selection; builtin appearance is represented by experienceHash: null. */
export interface UiRevisionV1 extends UiProfileIdentity, UiRevisionIdentity, UiContentIdentity {
  readonly version: 1;
  readonly contractVersions: Readonly<Record<string, number>>;
  readonly signature: string;
}
/** The signed revision is the sole profile/epoch/sequence/hash authority.
 * A resume cursor combines that identity with the independent feed position.
 */
export interface ShellContext {
  readonly revision: UiRevisionV1;
  readonly cursor: UiFeedPosition & { readonly [K in keyof UiRevisionReference]?: never };
}
export interface ShellFeedEvent {
  readonly kind: 'snapshot' | 'reset' | 'change';
  readonly context: ShellContext;
}

/** Injected into shell-server, backed by authority outside restored UI state.
 * observeOwnership must verify the active phase/current instance and fail closed
 * when authority is missing. It must never initialize an existing profile to zero.
 */
export interface AuthorityEpochPort {
  observeOwnership(profile: UiProfileIdentity): Promise<{ readonly recoveryEpoch: number }>;
}

export interface CancellationSignal {
  readonly aborted: boolean;
  addEventListener(type: 'abort', listener: () => void, options?: { readonly once?: boolean }): void;
  removeEventListener(type: 'abort', listener: () => void): void;
}
export type CapabilityResult<T> =
  | { readonly kind: 'available'; readonly value: T }
  | { readonly kind: 'unsupported' | 'denied' | 'unavailable'; readonly reason: string };
export interface WindowRequest {
  readonly profile: UiProfileIdentity;
  readonly scope: ConversationScope;
  readonly transitionId: string;
  readonly geometry: { readonly width: number; readonly height: number };
  readonly policy: { readonly titlebar: 'native'; readonly resizable: boolean };
}
export interface WindowPort {
  openWindow(request: WindowRequest): Promise<CapabilityResult<{ readonly windowId: string; readonly transitionId: string }>>;
}
/** Native implementations allow only application-owned slots, excluding provider/owner credentials. */
export interface NativeBridgeV1 extends WindowPort {
  readonly version: 1;
  readonly capabilities: readonly ('keychain' | 'notify' | 'openWindow' | 'share')[];
  readonly keychain: {
    read(slot: string): Promise<CapabilityResult<string | null>>;
    write(slot: string, value: string | null): Promise<CapabilityResult<null>>;
  };
  notify(input: { readonly title: string; readonly body: string }): Promise<CapabilityResult<null>>;
  share(input: { readonly text: string }): Promise<CapabilityResult<null>>;
}
/** Fixed application routes; implementations bind one configured authority.
 * No caller-selected URLs, headers, redirects or credential material.
 */
export interface ShellRequestMap {
  readonly context: { readonly input: UiProfileIdentity; readonly output: ShellContext };
  readonly status: { readonly input: UiOperationIdentity; readonly output: UiOperationReceipt };
  readonly acknowledge: { readonly input: UiAcknowledgement; readonly output: UiOperationReceipt };
  readonly action: { readonly input: { readonly identity: UiActionIdentity; readonly body: Json }; readonly output: UiOperationReceipt };
}
/** Route handlers preserve input/output correlation for callers and implementers. */
export type ShellRequests = {
  readonly [K in keyof ShellRequestMap]: (input: ShellRequestMap[K]['input'], signal?: CancellationSignal) => Promise<ShellRequestMap[K]['output']>
};
export type ShellObservation =
  | { readonly kind: 'current'; readonly profile: UiProfileIdentity }
  | { readonly kind: 'resume'; readonly context: ShellContext };
export interface ShellTransport {
  readonly request: ShellRequests;
  /** Cancellation stops observation only; it never cancels an admitted operation.
   * Resume takes its profile and ordered identity exclusively from the signed context.
   */
  readonly observe: (request: ShellObservation, signal: CancellationSignal) => AsyncIterable<ShellFeedEvent>;
  readonly cancel: (identity: UiOperationIdentity) => Promise<UiOperationReceipt>;
}
/** Only the trusted loader may construct this after validating all resources. */
declare class VerifiedExperience {
  private readonly verifiedExperience: true;
  private constructor();
  readonly bundle: ExperienceBundle;
  readonly revision: UiRevisionV1;
}

export type { VerifiedExperience };
