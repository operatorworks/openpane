import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { serviceFixture } from '../support/shell-server.mjs';
import { experienceBundle } from '../application/experience-test-support.mjs';
import { openUiShell } from '../../apps/host/build/tsc/ui-shell.js';
import { UiService } from '../../apps/host/build/tsc/ui-service.js';
import { create, scope as originalScope } from '../a2ui/transport-fixture.mjs';
import { randomUUID } from 'node:crypto';

// Port the existing ui-store selected-content startup recovery assertion to the
// public service/SQLite composition. Do not edit a signature or restore authority.
for (const damage of ['missing', 'invalid']) test(`current-schema ${damage} selected content recovers to a signed builtin selection`, async t => {
  const keys = await serviceFixture(); t.after(() => keys.close());
  const directory = await mkdtemp(join(tmpdir(), 'openpane-content-recovery-'));
  const input = { directory, installationId: 'fixture', fixed: { candidate: keys.candidate(), releasePublicKey: keys.options.releasePublicKey },
    authorization: { async authorize() {}, async actionActor() { return 'owner'; } } };
  let shell = await openUiShell(input), facade = new UiService(shell, () => ({ items: [], after: null }));
  t.after(async () => { await facade.close(); await rm(directory, { recursive: true, force: true }); });
  const initial = await facade.context(), bundle = experienceBundle({ id: 'startup-recovery' });
  const selected = await facade.apply(initial.context, `1:${randomUUID()}`, 0, bundle);
  const scope = { ...originalScope, hostId: 'fixture' };
  const publication = await facade.publishDisplay(selected.context, { scope, publicationId: `1:${randomUUID()}`, expectedRevision: 0, operations: [create()] });
  await facade.close();
  const db = new DatabaseSync(join(directory, 'ui.sqlite'));
  try {
    if (damage === 'missing') assert.equal(db.prepare('DELETE FROM shell_content WHERE id=?').run(bundle.digest).changes, 1);
    else assert.equal(db.prepare('UPDATE shell_content SET value=? WHERE id=?').run('{invalid', bundle.digest).changes, 1);
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  } finally { db.close(); }
  shell = await openUiShell(input); facade = new UiService(shell, () => ({ items: [], after: null }));
  const current = await facade.context();
  shell.loader.context(current.context);
  assert.deepEqual(shell.profile, { installationId: initial.hostId, profileId: initial.profileId });
  assert.equal((await shell.service.latestDisplay(shell.profile, scope, publication.surfaceId)).publicationId, publication.publicationId);
  assert.equal(current.context.revision.experienceHash, null, 'Startup still advertises unavailable selected content instead of a signed builtin fallback');
  assert.equal(current.context.revision.sequence, selected.context.revision.sequence + 1);
  assert.equal(current.context.revision.recoveryEpoch, selected.context.revision.recoveryEpoch);
  assert.match(current.fault, /unavailable|invalid|missing|unsupported/i);
});
