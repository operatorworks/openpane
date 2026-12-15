import { canonicalJson } from '@openpane/core';
import type { ShellActionAdmission, ShellActionJournalPort, ShellAdmissionPort } from './contracts.js';
import type { UiProfileIdentity } from '@openpane/core';

/** Runner-neutral retained admission qualification. Use an empty, disposable
 * journal. reopen must close/reopen its durable owner, preserving retained state.
 * The supplied row must be a valid service-produced admission. */
export async function runActionJournalConformance(input: {
  readonly profile: UiProfileIdentity;
  readonly admission: ShellAdmissionPort;
  readonly journal: ShellActionJournalPort;
  readonly reopen: () => Promise<{ readonly admission: ShellAdmissionPort; readonly journal: ShellActionJournalPort }>;
}, row: ShellActionAdmission): Promise<void> {
  const equal = (actual: unknown, expected: unknown) => {
    if (canonicalJson(actual) !== canonicalJson(expected)) throw new Error('Retained action journal conformance failed');
  };
  await input.admission.run(input.profile, async () => {
    equal(await input.journal.action(input.profile, row.action.actionId), null);
    equal(await input.journal.control(input.profile, row.control), null);
    equal(await input.journal.reserve(input.profile, row), { row, inserted: true });
    equal(await input.journal.reserve(input.profile, row), { row, inserted: false });
    equal(await input.journal.reserve(input.profile, { ...row, action: { ...row.action, actionId: 'fresh-action' } }), { row, inserted: false });
    equal(await input.journal.reserve(input.profile, { ...row, control: { ...row.control, componentId: 'changed' } }), { row, inserted: false });
  });
  const reopened = await input.reopen();
  await reopened.admission.run(input.profile, async () => {
    equal(await reopened.journal.action(input.profile, row.action.actionId), row);
    equal(await reopened.journal.control(input.profile, row.control), row);
    equal(await reopened.journal.reserve(input.profile, row), { row, inserted: false });
  });
}
