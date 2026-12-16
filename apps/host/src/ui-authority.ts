import { AsyncLocalStorage } from 'node:async_hooks';
import { generateKeyPairSync, createPrivateKey, createPublicKey, randomUUID, sign } from 'node:crypto';
import { closeSync, constants, copyFileSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { canonicalJson, parseCommand, parseUiActionIdentity } from '@openpane/core';
import { a2uiCommandId } from '@openpane/core/a2ui';
import type { UiProfileIdentity } from '@openpane/core';
import { count, hex, identifier, record } from '@openpane/core/decode';
import { sha256, verifyUiRevision } from '@openpane/shell';
import type { AuthorityEpochPort } from '@openpane/shell';
import type { SelectionSigningPort, ShellAdmissionPort, ShellRecoveryAdmissionPort, ShellRecoveryMarker, ShellStore, ShellActionJournalPort, ShellActionAdmission } from '@openpane/shell-server';
import { ShellRefusal, ShellUnavailable } from '@openpane/shell-server';
import { createSqliteShellStore } from '@openpane/shell-server/sqlite';

interface AuthorityRecord {
  readonly version: 1;
  readonly profile: UiProfileIdentity;
  readonly recoveryEpoch: number;
  readonly selectionPublicKey: string;
  readonly instanceId: string;
  readonly phase: 'initializing' | 'recovering' | 'active';
  readonly marker: ShellRecoveryMarker | null;
  readonly completed: readonly { readonly restoreId: string; readonly targetSnapshotDigest: string; readonly recoveryEpoch: number }[];
}
function owned(path: string, directory = false): void {
  const stat = lstatSync(path);
  if ((directory ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1) || stat.isSymbolicLink() || stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0) throw new Error('UI authority requires independent private owned storage');
}
function durableDirectory(directory: string): void { const fd = openSync(directory, constants.O_RDONLY); try { fsyncSync(fd); } finally { closeSync(fd); } }
function durableFile(path: string): void { const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW); try { fsyncSync(fd); } finally { closeSync(fd); } }
function parseAuthority(value: unknown): AuthorityRecord {
  const input = record(value, ['version', 'profile', 'recoveryEpoch', 'selectionPublicKey', 'instanceId', 'phase', 'marker', 'completed']);
  const profile = record(input.profile, ['installationId', 'profileId']);
  if (input.version !== 1 || !['initializing', 'recovering', 'active'].includes(String(input.phase))) throw new Error('Invalid UI authority');
  const result = { version: 1 as const, profile: { installationId: identifier(profile.installationId, 200), profileId: identifier(profile.profileId, 200) },
    recoveryEpoch: count(input.recoveryEpoch), selectionPublicKey: hex(input.selectionPublicKey, 64), instanceId: identifier(input.instanceId, 200),
    phase: input.phase as AuthorityRecord['phase'], marker: input.marker as ShellRecoveryMarker | null, completed: input.completed as AuthorityRecord['completed'] };
  if (!result.recoveryEpoch) throw new Error('Invalid UI authority epoch');
  if (result.phase === 'active' ? result.marker !== null : !result.marker || result.marker.targetRecoveryEpoch !== result.recoveryEpoch || canonicalJson(result.marker.profile) !== canonicalJson(result.profile)) throw new Error('Invalid UI authority phase');
  if (result.marker) { identifier(result.marker.restoreId, 200); hex(result.marker.targetSnapshotDigest, 64); identifier(result.marker.stagedTargetReference, 200); }
  if (!Array.isArray(result.completed)) throw new Error('Invalid completed restore history');
  const ids = new Set<string>();
  for (const item of result.completed) { identifier(item.restoreId, 200); hex(item.targetSnapshotDigest, 64); count(item.recoveryEpoch);
    if (!item.recoveryEpoch || item.recoveryEpoch > result.recoveryEpoch || ids.has(item.restoreId)) throw new Error('Invalid completed restore identity');
    ids.add(item.restoreId);
  }
  return result;
}
/** Construct only while ownDirectory's exclusive owner lock is held. The
 * authority/key are outside the UI snapshot. No browser or socket restore path. */
export function openUiAuthority(directory: string, installationId: string, purpose: 'startup' | 'maintenance' = 'startup', checkpoint: (phase: 'initialization-recorded' | 'authority-advanced' | 'target-installed' | 'reset-committed') => void = () => {}) {
  owned(directory, true);
  identifier(installationId, 200);
  const authorityPath = join(directory, 'ui-authority.json'), keyPath = join(directory, 'ui-selection-key.pem'), databasePath = join(directory, 'ui.sqlite'), stageDirectory = join(directory, 'ui-restore-staging');
  const journalPath = join(directory, 'ui-action-admissions.json');
  const instanceId = randomUUID();
  let store: ShellStore | undefined, closed = false, tail: Promise<unknown> = Promise.resolve();
  const admissionScope = new AsyncLocalStorage<{ mode: 'active' | 'recovery'; active: boolean }>();
  const persist = (value: AuthorityRecord) => {
    const temporary = join(directory, 'ui-authority-' + randomUUID() + '.tmp');
    try { writeFileSync(temporary, canonicalJson(value), { mode: 0o600, flag: 'wx' }); durableFile(temporary); renameSync(temporary, authorityPath); durableDirectory(directory); }
    finally { if (existsSync(temporary)) unlinkSync(temporary); }
  };
  if (!existsSync(authorityPath)) {
    if (existsSync(databasePath)) throw new Error('UI database exists without retained authority; explicit recovery is required');
    if (!existsSync(keyPath)) {
      const key = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
      writeFileSync(keyPath, key, { mode: 0o600, flag: 'wx' }); durableFile(keyPath); durableDirectory(directory);
    }
    owned(keyPath);
    const privateKey = createPrivateKey(readFileSync(keyPath)), publicKey = createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');
    const profile = { installationId, profileId: randomUUID() };
    if (existsSync(journalPath)) throw new Error('Retained action admissions exist without authority');
    persist({ version: 1, profile, recoveryEpoch: 1, selectionPublicKey: publicKey, instanceId, phase: 'initializing', completed: [],
      marker: { profile, targetRecoveryEpoch: 1, restoreId: randomUUID(), targetSnapshotDigest: sha256('OpenPane empty UI schema 6'), stagedTargetReference: 'initial', phase: 'initializing' } });
    checkpoint('initialization-recorded');
  }
  owned(authorityPath); owned(keyPath);
  const read = (): AuthorityRecord => { owned(authorityPath); return parseAuthority(JSON.parse(readFileSync(authorityPath, 'utf8'))); };
  let initial = read();
  if (initial.profile.installationId !== installationId) throw new Error('UI authority belongs to another installation');
  const privateKey = createPrivateKey(readFileSync(keyPath)), publicKey = createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');
  if (initial.selectionPublicKey !== publicKey) throw new Error('UI authority selection key mismatch');
  if (purpose === 'startup' && initial.phase === 'active' && !existsSync(databasePath)) throw new Error('Active UI authority has no database; offline restore/reset must advance authority');
  if (purpose === 'startup' && initial.phase === 'active' && lstatSync(databasePath).size === 0) throw new Error('Active UI database is empty; explicit offline recovery is required');
  // Only the durable fresh-provisioning marker may create a missing journal.
  // Established authority never recreates or adopts missing/malformed bindings.
  if (!existsSync(journalPath) && initial.phase === 'initializing' && initial.marker?.stagedTargetReference === 'initial' && !existsSync(databasePath)) {
    const temporary = join(directory, 'ui-admissions-' + randomUUID() + '.tmp');
    try { writeFileSync(temporary, canonicalJson({ version: 1, profile: initial.profile, rows: [] }), { mode: 0o600, flag: 'wx' });
      durableFile(temporary); renameSync(temporary, journalPath); durableDirectory(directory);
    } finally { if (existsSync(temporary)) unlinkSync(temporary); }
  }
  initial = { ...initial, instanceId }; persist(initial);
  const profile = initial.profile;
  function assertAdmission(input: UiProfileIdentity): void {
    if (!admissionScope.getStore()?.active || input.installationId !== profile.installationId || input.profileId !== profile.profileId) throw new Error('UI admission is required');
  }
  async function exclusive<T>(mode: 'active' | 'recovery', callback: () => Promise<T>): Promise<T> {
    if (admissionScope.getStore()) throw new Error('Nested UI admission');
    if (closed) throw new Error('UI authority is closed');
    const previous = tail; let release!: () => void;
    tail = new Promise<void>(resolve => { release = resolve; }); await previous;
    const scope = { mode, active: true };
    try { if (closed) throw new Error('UI authority is closed'); return await admissionScope.run(scope, callback); } finally { scope.active = false; release(); }
  }
  const authority: AuthorityEpochPort = { async observeOwnership(input) {
    assertAdmission(input); const current = read();
    if (admissionScope.getStore()?.mode !== 'active' || current.phase !== 'active' || current.instanceId !== instanceId || current.selectionPublicKey !== publicKey || canonicalJson(current.profile) !== canonicalJson(profile)) throw new Error('UI authority is unavailable');
    return { recoveryEpoch: current.recoveryEpoch };
  } };
  const admission: ShellAdmissionPort = { run: (input, callback) => exclusive('active', async () => { await authority.observeOwnership(input); return callback(); }) };
  const recoveryAdmission: ShellRecoveryAdmissionPort = {
    async pending(input) { if (input.installationId !== profile.installationId || input.profileId !== profile.profileId) throw new Error('Foreign recovery profile'); return read().marker; },
    reconcile: (input, callback) => exclusive('recovery', async () => {
      assertAdmission(input); const before = read();
      if (!before.marker || before.phase === 'active' || before.instanceId !== instanceId || !store) throw new Error('Restricted recovery is unavailable');
      const result = await store.transaction(profile, tx => callback({ marker: before.marker!, tx }));
      checkpoint('reset-committed');
      const after = read();
      if (canonicalJson(before) !== canonicalJson(after)) throw new Error('Authority changed during recovery');
      persist({ ...after, phase: 'active', marker: null, completed: [...after.completed, { restoreId: before.marker.restoreId, targetSnapshotDigest: before.marker.targetSnapshotDigest, recoveryEpoch: before.marker.targetRecoveryEpoch }] });
      if (before.marker.stagedTargetReference !== 'initial') {
        const stage = join(stageDirectory, before.marker.stagedTargetReference);
        if (existsSync(stage)) { owned(stage); unlinkSync(stage); durableDirectory(stageDirectory); }
      }
      return result;
    }),
  };
  const signer: SelectionSigningPort = { publicKey, sign(bytes) { assertAdmission(profile); return sign(null, bytes, privateKey).toString('hex'); } };
  // Immutable reservations are never pruned with UI receipts. The bounded file
  // refuses new admissions at capacity; it never forgets old effects.
  const journalLimit = 64 * 1024 * 1024;
  function validateAdmission(row: ShellActionAdmission): void {
    record(row, ['control', 'action', 'semanticDigest', 'admission']);
    if (!['uncertain', 'not-admitted'].includes(row.admission)) throw new Error('Invalid retained admission outcome');
    record(row.action, ['operationIdentity', 'recoveryEpoch', 'scope', 'actionId', 'surfaceId', 'componentId', 'revision', 'actor', 'digest', 'command', 'result', 'bytes', 'createdAt']);
    const identity = parseUiActionIdentity(row.action.operationIdentity);
    if (identity.actionId !== row.action.actionId || identity.surfaceId !== row.action.surfaceId || identity.surfaceRevision !== row.action.revision || canonicalJson(identity.scope) !== canonicalJson(row.action.scope)) throw new Error('Invalid retained action identity');
    count(row.action.recoveryEpoch); count(row.action.bytes); count(row.action.createdAt); identifier(row.action.operationIdentity.operationId, 128);
    count(row.action.operationIdentity.recoveryEpoch);
    if (row.action.operationIdentity.recoveryEpoch !== row.action.recoveryEpoch) throw new Error('Invalid retained action epoch');
    if (!row.action.recoveryEpoch || row.action.result !== null) throw new Error('Invalid retained action reservation');
    record(row.control, ['scope', 'surfaceId', 'publicationId', 'componentId', 'surfaceRevision']);
    identifier(row.control.publicationId, 200); identifier(row.control.surfaceId, 200); identifier(row.control.componentId, 200); count(row.control.surfaceRevision);
    identifier(row.action.actionId, 200); identifier(row.action.actor, 200); hex(row.semanticDigest, 64); hex(row.action.digest, 64);
    const command = parseCommand(row.action.command);
    if (command.clientCommandId !== a2uiCommandId(row.action.actionId) || canonicalJson(command.scope) !== canonicalJson(row.control.scope) || row.action.surfaceId !== row.control.surfaceId || row.action.componentId !== row.control.componentId || row.action.revision !== row.control.surfaceRevision || canonicalJson(row.action.scope) !== canonicalJson(row.control.scope) || row.action.operationIdentity.installationId !== profile.installationId || row.action.operationIdentity.profileId !== profile.profileId) throw new Error('Invalid retained action binding');
  }
  function readJournal(): ShellActionAdmission[] {
    owned(journalPath);
    if (lstatSync(journalPath).size > journalLimit) throw new Error('Retained action journal capacity exceeded');
    const value = record(JSON.parse(readFileSync(journalPath, 'utf8')), ['version', 'profile', 'rows']);
    if (value.version !== 1 || canonicalJson(value.profile) !== canonicalJson(profile) || !Array.isArray(value.rows)) throw new Error('Invalid retained action journal');
    const rows = value.rows as ShellActionAdmission[];
    const actions = new Set<string>(), controls = new Set<string>(), operations = new Set<string>();
    for (const row of rows) {
      validateAdmission(row);
      const control = canonicalJson(row.control);
      const operation = canonicalJson([row.action.recoveryEpoch, row.action.operationIdentity.operationId]);
      if (actions.has(row.action.actionId) || controls.has(control) || operations.has(operation)) throw new Error('Duplicate retained action binding');
      actions.add(row.action.actionId); controls.add(control); operations.add(operation);
    }
    return rows;
  }
  readJournal(); // Missing or unsafe retained state always fails closed.
  const actionJournal: ShellActionJournalPort = {
    async operation(input, epoch, id) { assertAdmission(input); return readJournal().find(row => row.action.recoveryEpoch === epoch && row.action.operationIdentity.operationId === id) ?? null; },
    async notAdmitted(input, actionId) {
      assertAdmission(input); await authority.observeOwnership(input);
      const rows = readJournal(), index = rows.findIndex(row => row.action.actionId === actionId);
      if (index < 0) throw new Error('Missing retained action');
      rows[index] = { ...rows[index]!, admission: 'not-admitted' }; persistJournal(rows);
    },
    async claimRetry(input, actionId) {
      assertAdmission(input); await authority.observeOwnership(input);
      const rows = readJournal(), index = rows.findIndex(row => row.action.actionId === actionId);
      if (index < 0 || rows[index]!.admission !== 'not-admitted') return false;
      rows[index] = { ...rows[index]!, admission: 'uncertain' }; persistJournal(rows); return true;
    },
    async action(input, actionId) { assertAdmission(input); return readJournal().find(row => row.action.actionId === actionId) ?? null; },
    async control(input, control) { assertAdmission(input); return readJournal().find(row => canonicalJson(row.control) === canonicalJson(control)) ?? null; },
    async reserve(input, row) {
      assertAdmission(input); await authority.observeOwnership(input);
      const rows = readJournal(), prior = rows.find(item => item.action.actionId === row.action.actionId || canonicalJson(item.control) === canonicalJson(row.control));
      if (prior) return { row: prior, inserted: false };
      if (rows.some(item => item.action.recoveryEpoch === row.action.recoveryEpoch && item.action.operationIdentity.operationId === row.action.operationIdentity.operationId)) throw new ShellRefusal('conflict', 'Operation identity belongs to a retained action');
      validateAdmission(row);
      persistJournal([...rows, row]);
      return { row: structuredClone(row), inserted: true };
    },
  };
  function persistJournal(rows: ShellActionAdmission[]): void {
    const encoded = canonicalJson({ version: 1, profile, rows });
    if (Buffer.byteLength(encoded) > journalLimit) throw new ShellRefusal('limit', 'Retained action journal full; admission refused');
    const temporary = join(directory, 'ui-admissions-' + randomUUID() + '.tmp');
    try {
      writeFileSync(temporary, encoded, { mode: 0o600, flag: 'wx' }); durableFile(temporary);
      owned(journalPath); renameSync(temporary, journalPath); durableDirectory(directory);
    } finally { if (existsSync(temporary)) unlinkSync(temporary); }
  }
  async function prepareDatabase(): Promise<void> {
    if (store) throw new Error('Database is already attached');
    await exclusive('recovery', async () => {
      const current = read(), marker = current.marker;
      if (!marker || marker.phase === 'initializing') return;
      // Check committed reset before touching retained staging. A crash after
      // reset commit must activate that reset, never reinstall the old target.
      if (existsSync(databasePath)) {
        owned(databasePath);
        let probe: ShellStore | undefined;
        try {
          probe = createSqliteShellStore(databasePath, assertAdmission);
          const row = await probe.readSnapshot(profile, tx => tx.profile.get());
          if (row?.completedRecovery?.restoreId === marker.restoreId && row.completedRecovery.targetSnapshotDigest === marker.targetSnapshotDigest && row.context.revision.recoveryEpoch === marker.targetRecoveryEpoch) return;
        } catch (error) {
          // A verified staged target can replace damaged/unsupported incumbent
          // SQL. Ownership, I/O and admission errors continue to fail closed.
          if (!(error instanceof SyntaxError || error instanceof ShellUnavailable && /Unsupported UI schema|UI database integrity failed|Stored shell record is invalid/.test(error.message)
            || error instanceof Error && 'errcode' in error && [11, 26].includes(Number(error.errcode)))) throw error;
        } finally { await probe?.close(); }
      }
      owned(stageDirectory, true);
      if (!/^[a-f0-9-]+\.sqlite$/.test(marker.stagedTargetReference)) throw new Error('Unsafe staged UI target');
      const stage = join(stageDirectory, marker.stagedTargetReference); owned(stage);
      if (sha256(readFileSync(stage)) !== marker.targetSnapshotDigest) throw new Error('Exact staged UI restore target is unavailable');
      const installation = join(directory, 'ui-install-' + randomUUID() + '.tmp');
      try { copyFileSync(stage, installation, constants.COPYFILE_EXCL); durableFile(installation);
        for (const suffix of ['-journal', '-wal', '-shm']) {
          const sidecar = databasePath + suffix;
          if (existsSync(sidecar)) { owned(sidecar); unlinkSync(sidecar); }
        }
        durableDirectory(directory); renameSync(installation, databasePath); durableDirectory(directory); checkpoint('target-installed'); }
      finally { if (existsSync(installation)) unlinkSync(installation); }
    });
  }
  async function beginRestore(reference: string | null, restoreId: string): Promise<void> {
    if (store) throw new Error('Offline UI restore requires a closed database');
    identifier(restoreId, 200);
    await exclusive('recovery', async () => {
      const current = read();
      if (current.phase !== 'active' && current.marker?.restoreId !== restoreId) throw new Error('Another UI restore is pending');
      mkdirSync(stageDirectory, { mode: 0o700, recursive: true }); owned(stageDirectory, true);
      const stagedTargetReference = randomUUID() + '.sqlite', stage = join(stageDirectory, stagedTargetReference);
      if (reference !== null) { owned(reference); copyFileSync(reference, stage, constants.COPYFILE_EXCL); }
      const validation = createSqliteShellStore(stage, assertAdmission);
      try {
        const row = await validation.readSnapshot(profile, tx => tx.profile.get());
        if (reference !== null && (!row || row.profile.installationId !== profile.installationId || row.profile.profileId !== profile.profileId || row.context.revision.recoveryEpoch > current.recoveryEpoch)) throw new Error('Restore target has another UI authority');
        if (row) verifyUiRevision(row.context.revision, publicKey);
      } finally { await validation.close(); }
      const targetSnapshotDigest = sha256(readFileSync(stage)); durableFile(stage); durableDirectory(stageDirectory);
      if (current.phase !== 'active') {
        unlinkSync(stage); durableDirectory(stageDirectory);
        if (current.marker?.targetSnapshotDigest !== targetSnapshotDigest) throw new Error('Restore identity has different target bytes');
        return;
      }
      const completed = current.completed.find(item => item.restoreId === restoreId);
      if (completed) {
        unlinkSync(stage); durableDirectory(stageDirectory);
        if (completed.targetSnapshotDigest !== targetSnapshotDigest) throw new Error('Restore identity has different target bytes');
        return;
      }
      if (current.recoveryEpoch === Number.MAX_SAFE_INTEGER) throw new Error('UI recovery epoch exhausted');
      const recoveryEpoch = current.recoveryEpoch + 1;
      persist({ ...current, recoveryEpoch, phase: 'recovering', marker: { profile, targetRecoveryEpoch: recoveryEpoch, restoreId, targetSnapshotDigest, stagedTargetReference, phase: 'recovering' } });
      checkpoint('authority-advanced');
    });
  }
  return { profile, authority, admission, recoveryAdmission, actionJournal, signer, assertAdmission, prepareDatabase, beginRestore,
    attachStore(value: ShellStore) { if (store) throw new Error('UI database already attached'); store = value; },
    close() { closed = true; return tail.then(() => {}); } };
}
