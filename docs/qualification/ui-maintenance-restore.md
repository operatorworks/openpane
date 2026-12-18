# Offline UI restore

The host must be stopped before maintenance. The command acquires the same
exclusive directory owner lock as startup and refuses a running owner. It never
restores the conversation database, client drafts or attachments.

Retain a private, closed copy of the current UI database before maintenance.
The snapshot must be an independent owner-only regular file in the current UI
schema with the same installation/profile and a valid selection signature.
Keep the host's retained authority, selection key and action admission journal
outside every UI snapshot. Do not copy them back with the snapshot.

Use the installed host entry and its matching browser artifact:

```sh
node <installed-host-entry> ui --data-dir <private-state> maintenance restore \
  --snapshot <closed-ui-snapshot> --restore-id <stable-restore-id>
```

For a deliberate empty UI reset, replace `--snapshot <closed-ui-snapshot>` with
`--builtin`. This discards UI publications from the target, while retaining
external action admissions and conversation state. The restore command is
available only in the offline host CLI; it is absent from agent argv, browser
routes and the UI socket protocol.

The command durably stages the exact target before advancing authority. It
then installs that target, commits one signed higher-epoch reset and activates
the retained authority. Retrying the same restore ID and target resumes or
returns the completed reset. A changed target under the same ID refuses.
After interruption, ordinary startup resumes the persisted target and reset.
If the staged target was lost, keep the host stopped and repair the exact
retained target; do not substitute another file or copy authority backwards.

Missing authority, selection key, journal or active UI SQL fails closed. A
missing UI database requires explicit offline restore/reset. A missing retained
authority or journal requires repair from its retained state; neither is
reconstructed from UI SQL. A pre-extraction UI schema is not adopted: retain it
privately and follow the deliberate move-aside/new-profile procedure before a
fresh start, preserving the conversation database.

`ui-action-admissions.json` is retained effect-admission state. Never remove its
rows to recover UI capacity. Rows have no expiry; the reference implementation
refuses new admissions at its 64 MiB file bound. A journaled action with no
authoritative receipt remains uncertain under its original action/command ID;
retrying it never submits again. Provider credentials and private signing keys
are not part of UI bundles, surfaces, receipts or restore output.

The automated fixture exercises the helper and built CLI in disposable state,
including owner-lock exclusion and completed-restore replay. This does not prove
client draft/attachment retention, real browser paint or native activation.
