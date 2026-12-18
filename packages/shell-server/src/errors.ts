import type { UiOperationOutcome } from '@openpane/core';
export type ShellRefusalReason = Extract<UiOperationOutcome, { kind: 'refused' }>['reason'];
/** Invalid syntax is rejected before admission; domain refusals carry core codes. */
export class ShellRefusal extends Error {
  constructor(readonly reason: ShellRefusalReason, message: string) { super(message); this.name = 'ShellRefusal'; }
}
/** Storage/authority failures must never masquerade as a missing operation. */
export class ShellUnavailable extends Error {
  constructor(message: string, readonly uncertain: boolean = false) { super(message); this.name = 'ShellUnavailable'; }
}

/** CAS conflict with the current sequence, for host transports that distinguish
 * stale expected revision from changed-body replay conflicts. */
export class ShellSelectionConflict extends ShellRefusal {
  constructor(readonly currentSequence: number) { super('conflict', `Current UI revision is ${currentSequence}`); }
}

/** Valid syntax whose domain payload fails bounded semantic validation. */
export class ShellInvalidInput extends Error {
  constructor(message: string) { super(message); this.name = 'ShellInvalidInput'; }
}

/** A stored content row cannot be decoded or disagrees with its independent key.
 * Only content damage permits signed builtin recovery; storage failures remain fatal. */
export class ShellContentDamaged extends ShellUnavailable {
  constructor(message: string) { super(message); this.name = 'ShellContentDamaged'; }
}
