export const contractVersion = 1;

export interface ConversationScope {
  readonly hostId: string;
  readonly conversationId: string;
}

export interface ProviderBinding {
  readonly namespace: string;
  readonly installationId: string;
  readonly opaqueSessionId: string;
}

export type RunAuthority =
  | { readonly kind: 'openpane-host'; readonly hostId: string; readonly binding: ProviderBinding }
  | { readonly kind: 'remote-provider'; readonly binding: ProviderBinding };

export interface RunIdentity {
  readonly conversation: ConversationScope;
  readonly runId: string;
  readonly authority: RunAuthority;
}

export { parseFrontendOffer, canonicalJson, copyJson, parseProviderBinding, parseRunAuthority, parseRunIdentity, JsonLimitError, DEFAULT_MAX_COMMAND_BYTES, JSON_MAX_NODES, JSON_MAX_DEPTH, parseCommand, parseScope, parseReceipt, parseDecision, parseDocument, FeedMismatchError, parseFeedItem, parseHostEvent, sameScope, foldDocument } from './durable.js';
export {
  CORE_CATALOG_PAGE, HOST_DEFAULT_PAGE_EVENTS, HOST_DEFAULT_PAGE_BYTES, HOST_DEFAULT_SNAPSHOT_BYTES,
  CORE_SNAPSHOT_ENVELOPE_RESERVE, CORE_SNAPSHOT_DOCUMENT_JSON_BUDGET,
} from './budgets.js';
export type {
  Json, CommandBody, ClientCommand, OfferedCommand, FrontendOffer, FrontendDefinition, ReceiptState, Receipt, SubmitResult, PendingDecision,
  ConversationDocument, HostEvent, Envelope, Snapshot, FeedItem, FeedEnd, Feed, ConversationPort, Projection,
} from './durable.js';

export * from './observation.js';

export { parseConversationPermissions, parsePermissionScope } from './permissions.js';
export type { ConversationPermission, ConversationPermissions, PermissionScope } from './permissions.js';

export * from './frontend-sends.js';

export * from './output.js';

export * from './experience.js';
export * from './experience-schema.js';
export * from './experience-parts.js';
export * from './ui-state.js';
export * from './editor-binding.js';
export * from './conversation-placement.js';
export * from './ui-receipt.js';

export * from './display.js';

export * from './delivery.js';
export * from './recovery.js';
export { ServiceError, ServiceProtocolError, ServiceConnectionLost, SERVICE_FAILURE_KINDS } from './service-error.js';
export type { ServiceFailureKind, ServiceConnectionOptions } from './service-error.js';
export const SERVICE_WIRE_VERSION = 17;
export const EXTENSION_SDK_VERSION = '0.14.0';
export type { NativeRuntimeIdentity, AppliedArtifactIdentity, HostCompatibility, ClientCompatibility, CompatibilityIssue, CompatibilityResult } from './compatibility.js';
export * from './ui-action.js';
