import { DatabaseSync } from 'node:sqlite';
import { closeSync, constants, lstatSync, openSync, chmodSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { canonicalJson, parseDisplayPublication, parseDisplayReceipt, sameScope } from '@openpane/core';
import { sha256 } from '@openpane/shell';
import type { ConversationScope, UiProfileIdentity } from '@openpane/core';
import type { ShellContentRow, ShellDeliveryRow, ShellOperationRow, ShellPinRow, ShellPresenceRow, ShellProfileRow, ShellStore, ShellTransaction, ShellOutboxRow } from '../storage.js';
import type { DisplayActionRow, DisplayLeaseRow, DisplayPublicationRow, DisplayReceiptRow, DisplaySurfaceRow } from '../display/storage.js';
import { createTransactionStore } from '../transaction.js';
import { ShellContentDamaged, ShellRefusal, ShellUnavailable } from '../errors.js';

type Rows = {
  shell_profiles: ShellProfileRow; shell_content: ShellContentRow; shell_operations: ShellOperationRow;
  shell_deliveries: ShellDeliveryRow; shell_presence: ShellPresenceRow; shell_pins: ShellPinRow;
  shell_outbox: ShellOutboxRow; shell_presence_highest: number;
  shell_display_head: number; shell_display_receipts: DisplayReceiptRow; shell_display_surfaces: DisplaySurfaceRow;
  shell_display_publications: DisplayPublicationRow; shell_display_actions: DisplayActionRow; shell_display_leases: DisplayLeaseRow;
};
const tables: readonly (keyof Rows)[] = ['shell_profiles', 'shell_content', 'shell_operations', 'shell_deliveries', 'shell_presence', 'shell_pins', 'shell_outbox', 'shell_presence_highest', 'shell_display_head', 'shell_display_receipts', 'shell_display_surfaces', 'shell_display_publications', 'shell_display_actions', 'shell_display_leases'];
const profileKey = (profile: UiProfileIdentity) => canonicalJson([profile.installationId, profile.profileId]);
const scopedKey = (scope: ConversationScope, ...parts: readonly unknown[]) => canonicalJson([scope, ...parts]);
const order = (epoch: number, position: number) => canonicalJson([epoch, position]);
const encode = (value: unknown) => JSON.stringify(value, (_key, child) => child instanceof Uint8Array ? { shellBytes: Buffer.from(child).toString('base64') } : child);
function validBase64(value: string): boolean {
  if (value.length % 4 !== 0) return false;
  const end = value.endsWith('==') ? value.length - 2 : value.endsWith('=') ? value.length - 1 : value.length;
  for (let index = 0; index < end; index++) {
    const code = value.charCodeAt(index);
    if (!(code >= 65 && code <= 90 || code >= 97 && code <= 122 || code >= 48 && code <= 57 || code === 43 || code === 47)) return false;
  }
  return true;
}
function decode<K extends keyof Rows>(table: K, value: string): Rows[K] {
  let row;
  try { row = JSON.parse(value); }
  catch (error) {
    if (table === 'shell_content' && error instanceof SyntaxError) throw new ShellContentDamaged('Stored content JSON is invalid');
    throw error;
  }
  // Only content's top-level byte column is binary. User-authored display JSON
  // may contain any ordinary object, including a key named shellBytes.
  if (table === 'shell_content') {
    if (!row || typeof row !== 'object' || Array.isArray(row) || typeof row.hash !== 'string' || !/^[a-f0-9]{64}$/.test(row.hash)
      || !['executable', 'experience'].includes(row.kind) || !Array.isArray(row.dependencies) || !row.dependencies.every((hash: unknown) => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash))
      || !Number.isSafeInteger(row.createdAt) || row.createdAt < 0 || !row.bytes || typeof row.bytes.shellBytes !== 'string' || Object.keys(row.bytes).length !== 1
      || !validBase64(row.bytes.shellBytes)) throw new ShellContentDamaged('Stored content bytes are invalid');
    row.bytes = new Uint8Array(Buffer.from(row.bytes.shellBytes, 'base64'));
  }
  return row as Rows[K];
}
/** Node SQLite reference. The only SQL owner; its queue is shared by coherent
 * reads, writes and close. Admission is supplied by the exclusive host owner. */
export function createSqliteShellStore(path: string, assertAdmitted: (profile: UiProfileIdentity) => void): ShellStore {
  let file;
  try { file = lstatSync(path); }
  catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    const fd = openSync(path, constants.O_CREAT | constants.O_EXCL | constants.O_RDWR, 0o600); closeSync(fd); file = lstatSync(path);
  }
  if (!file.isFile() || file.nlink !== 1 || process.getuid && file.uid !== process.getuid()) throw new ShellUnavailable('UI database must be an independent owned regular file');
  try {
    const conversation = statSync(join(dirname(path), 'host.sqlite'));
    if (conversation.dev === file.dev && conversation.ino === file.ino) throw new ShellUnavailable('UI and conversation databases must be separate');
  } catch (error) { if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error; }
  const db = new DatabaseSync(path);
  try {
    chmodSync(path, 0o600);
    const existing = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
    const version = db.prepare('PRAGMA user_version').get()?.user_version;
    if (existing.length && (version !== 7 || tables.some(table => !existing.some(row => row.name === table)) || existing.some(row => !tables.includes(row.name as keyof Rows) && (String(row.name).startsWith('shell_') || row.name === 'ui_state')))) throw new ShellUnavailable('Unsupported UI schema; retain the old file and use offline authority-fenced reset');
    if (db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok') throw new ShellUnavailable('UI database integrity failed');
    db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE; PRAGMA busy_timeout=0; BEGIN IMMEDIATE');
    try {
      for (const table of tables) db.exec(`CREATE TABLE IF NOT EXISTS ${table} (profile TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, bytes INTEGER NOT NULL CHECK(bytes>=0)${table === 'shell_display_publications' ? ', scope TEXT NOT NULL, tombstoneBytes INTEGER NOT NULL CHECK(tombstoneBytes>=0)' : table === 'shell_display_receipts' ? ', scope TEXT NOT NULL, sequence INTEGER NOT NULL CHECK(sequence>0)' : ''}, PRIMARY KEY(profile,id))`);
      db.exec('CREATE INDEX IF NOT EXISTS shell_publication_scope ON shell_display_publications(profile,scope)');
      db.exec('CREATE INDEX IF NOT EXISTS shell_receipt_scope ON shell_display_receipts(profile,scope)');
      db.exec('PRAGMA user_version=7; COMMIT');
    } catch (error) { if (db.isTransaction) db.exec('ROLLBACK'); throw error; }
  } catch (error) { db.close(); throw error; }
  return createTransactionStore({
    async begin(profile, readOnly) {
      try { db.exec(readOnly ? 'BEGIN' : 'BEGIN IMMEDIATE'); }
      catch (error) {
        if (error instanceof Error && /locked|busy/i.test(error.message)) throw new ShellRefusal('busy', 'UI database is busy');
        throw error;
      }
      const key = profileKey(profile);
      const get = async <K extends keyof Rows>(table: K, id: string): Promise<Rows[K] | null> => {
        const row = db.prepare(`SELECT value FROM ${table} WHERE profile=? AND id=?`).get(key, id);
        if (!row) return null;
        if (typeof row.value !== 'string') {
          if (table === 'shell_content') throw new ShellContentDamaged('Stored content value type is invalid');
          throw new ShellUnavailable('Stored shell record is invalid');
        }
        const decoded = decode(table, row.value);
        if (table === 'shell_content' && (decoded as ShellContentRow).hash !== id) throw new ShellContentDamaged('Stored content bytes identity changed');
        return decoded;
      };
      const list = async <K extends keyof Rows>(table: K): Promise<Rows[K][]> => db.prepare(`SELECT value FROM ${table} WHERE profile=? ORDER BY id`).all(key).map(row => {
        if (typeof row.value !== 'string') {
          if (table === 'shell_content') throw new ShellContentDamaged('Stored content value type is invalid');
          throw new ShellUnavailable('Stored shell record is invalid');
        }
        return decode(table, row.value);
      });
      const put = async <K extends keyof Rows>(table: K, id: string, row: Rows[K], insert = false): Promise<void> => {
        const value = encode(row), sql = insert ? `INSERT INTO ${table} VALUES (?,?,?,?)` : `INSERT INTO ${table} VALUES (?,?,?,?) ON CONFLICT(profile,id) DO UPDATE SET value=excluded.value,bytes=excluded.bytes`;
        const accounting = table === 'shell_operations' ? ['reset', 'restoreBuiltin'].includes((row as ShellOperationRow).kind) ? 0 : (row as ShellOperationRow).reservedBytes
          : table === 'shell_display_publications' ? (row as DisplayPublicationRow).bytes
          : table === 'shell_display_actions' ? (row as DisplayActionRow).bytes : Buffer.byteLength(value);
        if (table === 'shell_display_publications') {
          const scope = canonicalJson((row as DisplayPublicationRow).publication.scope);
          db.prepare(`INSERT INTO ${table} VALUES (?,?,?,?,?,?)${insert ? '' : ' ON CONFLICT(profile,id) DO UPDATE SET value=excluded.value,bytes=excluded.bytes,scope=excluded.scope,tombstoneBytes=excluded.tombstoneBytes'}`).run(key, id, value, accounting, scope, (row as DisplayPublicationRow).live ? 2 * Buffer.byteLength(scope) + 1024 : 0);
        } else if (table === 'shell_display_receipts') {
          const receipt = (row as DisplayReceiptRow).receipt;
          db.prepare(`INSERT INTO ${table} VALUES (?,?,?,?,?,?)${insert ? '' : ' ON CONFLICT(profile,id) DO UPDATE SET value=excluded.value,bytes=excluded.bytes,scope=excluded.scope,sequence=excluded.sequence'}`).run(key, id, value, accounting, canonicalJson(receipt.scope), receipt.sequence);
        } else db.prepare(sql).run(key, id, value, accounting);
      };
      const remove = async (table: keyof Rows, id: string): Promise<void> => { db.prepare(`DELETE FROM ${table} WHERE profile=? AND id=?`).run(key, id); };
      const receipt = async (scope: ConversationScope, id: string) => {
        const indexed = db.prepare('SELECT scope,sequence FROM shell_display_receipts WHERE profile=? AND id=?').get(key, scopedKey(scope, id));
        const row = await get('shell_display_receipts', scopedKey(scope, id));
        if (!row) return null;
        const value = parseDisplayReceipt(row.receipt);
        if (!sameScope(scope, value.scope) || id !== value.publicationId || indexed?.scope !== canonicalJson(scope) || indexed.sequence !== value.sequence) throw new ShellUnavailable('Stored receipt identity changed');
        return { receipt: value, inputDigest: row.inputDigest };
      };
      const head = async () => {
        const value = await get('shell_display_head', 'head') ?? 0;
        if (!Number.isSafeInteger(value) || value < 0 || Number(db.prepare('SELECT coalesce(max(sequence),0) AS sequence FROM shell_display_receipts WHERE profile=?').get(key)!.sequence) > value) throw new ShellUnavailable('Stored display head changed');
        return value;
      };
      const publication = async (scope: ConversationScope, sequence: number) => {
        const indexed = db.prepare('SELECT scope FROM shell_display_publications WHERE profile=? AND id=?').get(key, String(sequence));
        if (indexed && indexed.scope !== canonicalJson(scope)) throw new ShellUnavailable('Stored publication scope changed');
        const row = await get('shell_display_publications', String(sequence));
        if (!row) throw new ShellUnavailable('Stored publication missing');
        const value = parseDisplayPublication(row.publication), { event, ...metadata } = value;
        const retained = await receipt(scope, value.publicationId);
        const surface = await get('shell_display_surfaces', scopedKey(scope, value.surfaceId));
        if (!sameScope(value.scope, scope) || value.sequence !== sequence || sequence > await head() ||
          value.digest !== sha256(canonicalJson(event)) || canonicalJson(metadata) !== canonicalJson(retained?.receipt ?? null) || row.inputDigest !== retained?.inputDigest ||
          !surface || !sameScope(surface.scope, scope) || surface.surfaceId !== value.surfaceId || surface.sequence < sequence ||
          surface.sequence === sequence && surface.live !== row.live) throw new ShellUnavailable('Stored publication identity changed');
        return { ...row, publication: value };
      };
      const publications = async (scope: ConversationScope) => {
        const rows = db.prepare('SELECT id FROM shell_display_publications WHERE profile=? AND scope=?').all(key, canonicalJson(scope));
        const receipts = db.prepare("SELECT value FROM shell_display_receipts WHERE profile=? AND scope=?").all(key, canonicalJson(scope)).map(row => decode('shell_display_receipts', String(row.value)));
        const sequences = new Set(receipts.filter(row => sameScope(row.receipt.scope, scope)).map(row => row.receipt.sequence));
        for (const row of rows) sequences.add(Number(row.id));
        const result: DisplayPublicationRow[] = [];
        for (const sequence of sequences) result.push(await publication(scope, sequence));
        return result.sort((a, b) => a.publication.sequence - b.publication.sequence);
      };
      const latest = async (scope: ConversationScope, surfaceId: string) => {
        const pointer = await get('shell_display_surfaces', scopedKey(scope, surfaceId));
        if (!pointer) {
          if ((await publications(scope)).some(row => row.publication.surfaceId === surfaceId)) throw new ShellUnavailable('Stored surface missing');
          return null;
        }
        const row = await publication(scope, pointer.sequence);
        if (row.publication.surfaceId !== surfaceId || pointer.surfaceId !== surfaceId || !sameScope(pointer.scope, scope) ||
          (await publications(scope)).some(next => next.publication.surfaceId === surfaceId && next.publication.sequence > pointer.sequence)) throw new ShellUnavailable('Stored surface identity changed');
        return row;
      };
      const surfaces = async (scope: ConversationScope) => {
        const values = await publications(scope);
        return values.filter(row => !values.some(next => next.publication.surfaceId === row.publication.surfaceId && next.publication.sequence > row.publication.sequence));
      };
      const tx: ShellTransaction = {
        profile: { get: () => get('shell_profiles', 'head'), async compareAndSet(expected, row) {
          const prior = await get('shell_profiles', 'head');
          if (expected === null ? prior !== null : prior === null || expected.recoveryEpoch !== prior.context.revision.recoveryEpoch || expected.sequence !== prior.context.revision.sequence || expected.deliveryGeneration !== prior.context.cursor.deliveryGeneration) return false;
          await put('shell_profiles', 'head', row); return true;
        } },
        content: { get: hash => get('shell_content', hash), async usage() {
          const rows = db.prepare('SELECT value,bytes FROM shell_content WHERE profile=?').all(key);
          return { entries: rows.length, experiences: rows.filter(row => { try { return decode('shell_content', String(row.value)).kind === 'experience'; } catch { return true; } }).length, bytes: rows.reduce((sum, row) => {
            try { return sum + decode('shell_content', String(row.value)).bytes.byteLength; }
            catch (error) {
              if (!(error instanceof ShellContentDamaged)) throw error;
              return sum + Number(row.bytes);
            }
          }, 0) };
        },
          async listUnreferenced(protectedHashes, limit) { return db.prepare('SELECT id,value FROM shell_content WHERE profile=?').all(key).map(raw => {
            try {
              const row = decode('shell_content', String(raw.value));
              if (row.hash !== raw.id) throw new ShellContentDamaged('Stored content bytes identity changed');
              return row;
            }
            catch (error) {
              if (!(error instanceof ShellContentDamaged)) throw error;
              // The independent primary key is sufficient to remove damaged,
              // unreferenced content. Protected roots are filtered by the owner.
              return { hash: String(raw.id), kind: 'experience' as const, bytes: new Uint8Array(), dependencies: [], createdAt: 0 };
            }
          }).filter(row => !protectedHashes.includes(row.hash)).sort((a, b) => b.createdAt - a.createdAt || a.hash.localeCompare(b.hash)).slice(0, limit); },
          putVerified: row => put('shell_content', row.hash, row), remove: hash => remove('shell_content', hash) },
        operations: { get: (epoch, id) => get('shell_operations', canonicalJson([epoch, id])),
          async list(epoch, limit) { return (await list('shell_operations')).filter(row => row.identity.recoveryEpoch === epoch).slice(0, limit); },
          async usage() {
            const row = db.prepare('SELECT count(*) AS entries,coalesce(sum(bytes),0) AS bytes FROM shell_operations WHERE profile=? AND bytes>0').get(key)!;
            return { entries: Number(row.entries), bytes: Number(row.bytes) };
          },
          insert: row => put('shell_operations', canonicalJson([row.identity.recoveryEpoch, row.identity.operationId]), row, true),
          async updateDelivery(epoch, id, result) { const key = canonicalJson([epoch, id]), row = await get('shell_operations', key); if (!row) throw new ShellUnavailable('Delivery operation missing'); if (Buffer.byteLength(encode(result)) > row.reservedBytes) throw new ShellRefusal('limit', 'Delivery exceeded its reserved capacity'); await put('shell_operations', key, { ...row, result }); },
          remove: (epoch, id) => remove('shell_operations', canonicalJson([epoch, id])),
          async retireOrdinary(requestEpoch) { for (const row of await list('shell_operations')) if (row.requestEpoch <= requestEpoch && !['restoreBuiltin', 'reset'].includes(row.kind)) await remove('shell_operations', canonicalJson([row.identity.recoveryEpoch, row.identity.operationId])); } },
        deliveries: { remove: (epoch, generation, slotId) => remove('shell_deliveries', canonicalJson([epoch, generation, slotId])), async list(epoch, generation) { return (await list('shell_deliveries')).filter(row => row.recoveryEpoch === epoch && row.generation === generation).sort((a, b) => Number(a.slotId) - Number(b.slotId)); },
          put: row => put('shell_deliveries', canonicalJson([row.recoveryEpoch, row.generation, row.slotId]), row),
          async supersede(epoch, generation) { for (const row of await tx.deliveries.list(epoch, generation)) await tx.deliveries.put({ ...row, participant: { ...row.participant,
            visual: row.participant.visual.kind === 'pending' ? { kind: 'superseded' } : row.participant.visual,
            placement: row.participant.placement.kind === 'pending' ? { kind: 'failed', transitionId: row.participant.placement.transitionId, reason: 'Superseded' } : row.participant.placement } }); },
          async retire(epoch) { for (const row of await list('shell_deliveries')) if (row.recoveryEpoch === epoch) await remove('shell_deliveries', canonicalJson([row.recoveryEpoch, row.generation, row.slotId])); } },
        presence: { get: id => get('shell_presence', id), async list(limit) {
          // Frozen receipt order follows document admission, as in the source owner.
          return db.prepare('SELECT value FROM shell_presence WHERE profile=? ORDER BY rowid LIMIT ?').all(key, limit).map(row => decode('shell_presence', String(row.value)));
        },
          highest: (broker, label) => get('shell_presence_highest', canonicalJson([broker, label])), recordHighest: (broker, label, sequence) => put('shell_presence_highest', canonicalJson([broker, label]), sequence),
          put: row => put('shell_presence', row.documentId, row), async depart(id, incarnation) { if ((await get('shell_presence', id))?.incarnation === incarnation) await remove('shell_presence', id); } },
        pins: { async list(limit) { return (await list('shell_pins')).slice(0, limit); }, put: row => put('shell_pins', canonicalJson([row.owner, row.hash]), row), release: (owner, hash) => remove('shell_pins', canonicalJson([owner, hash])) },
        outbox: { async readAfter(epoch, position, limit) { return (await list('shell_outbox')).filter(row => row.recoveryEpoch === epoch && row.position > position).sort((a, b) => a.position - b.position).slice(0, limit); }, append: row => put('shell_outbox', order(row.recoveryEpoch, row.position), row, true),
          async compact(epoch, floor) { db.prepare("DELETE FROM shell_outbox WHERE profile=? AND json_extract(id,'$[0]')=? AND json_extract(id,'$[1]')<=?").run(key, epoch, floor); } },
        display: {
          head,
          async usage(scope) { const rows = await surfaces(scope); return { total: rows.length, live: rows.filter(row => row.live).length }; },
          async metadataUsage() {
            // Accounting columns and indexed scopes are independent of mutable
            // JSON bodies. Damage is refused when that scope is actually read.
            const sum = (table: keyof Rows) => db.prepare(`SELECT count(*) AS entries,coalesce(sum(bytes),0) AS bytes FROM ${table} WHERE profile=?`).get(key)!;
            const receipts = sum('shell_display_receipts'), actions = sum('shell_display_actions'), history = sum('shell_display_publications');
            const reserve = db.prepare("SELECT coalesce(sum(tombstoneBytes),0) AS bytes FROM shell_display_publications WHERE profile=?").get(key)!;
            return { entries: Number(receipts.entries) + Number(actions.entries), bytes: Number(receipts.bytes) + Number(actions.bytes), historyBytes: Number(history.bytes), tombstoneBytes: Number(reserve.bytes) };
          },
          receipt, latest, publication,
          async after(scope, sequence, limit) { return (await publications(scope)).filter(row => row.publication.sequence > sequence).slice(0, limit); },
          async snapshot(scope, highWater, after, limit) { const rows = (await publications(scope)).filter(row => row.publication.sequence <= highWater); return rows.filter(row => row.publication.sequence > after && !rows.some(next => next.publication.surfaceId === row.publication.surfaceId && next.publication.sequence > row.publication.sequence)).slice(0, limit); },
          async insertPublication(row, expected) {
            if (((await latest(row.publication.scope, row.publication.surfaceId))?.publication.revision ?? 0) !== expected || row.publication.sequence !== await tx.display.head() + 1 || await tx.display.receipt(row.publication.scope, row.publication.publicationId)) return false;
            const { event: _event, ...retained } = row.publication;
            await put('shell_display_publications', String(row.publication.sequence), row, true);
            await put('shell_display_receipts', scopedKey(row.publication.scope, row.publication.publicationId), { receipt: retained, inputDigest: row.inputDigest }, true);
            await put('shell_display_surfaces', scopedKey(row.publication.scope, row.publication.surfaceId), { scope: row.publication.scope, surfaceId: row.publication.surfaceId, sequence: row.publication.sequence, live: row.live });
            await put('shell_display_head', 'head', row.publication.sequence); return true;
          },
          lease: id => get('shell_display_leases', id), async leases(scope, subscriptionId, limit) { return (await list('shell_display_leases')).filter(row => sameScope(row.scope, scope) && row.subscriptionId === subscriptionId).slice(0, limit); },
          async putLease(row) { if (!await get('shell_display_leases', row.id) && (await list('shell_display_leases')).length >= 256) throw new ShellRefusal('busy', 'Display lease capacity reached'); await put('shell_display_leases', row.id, row); },
          async removeExpiredLeases(now) { for (const row of await list('shell_display_leases')) if (row.expiresAt < now) await remove('shell_display_leases', row.id); },
          async retireLeases() { db.prepare('DELETE FROM shell_display_leases WHERE profile=?').run(key); },
          action: (scope, id) => get('shell_display_actions', scopedKey(scope, id)),
          async controlAction(scope, surfaceId, componentId, revision) { return (await list('shell_display_actions')).find(row => sameScope(row.scope, scope) && row.surfaceId === surfaceId && row.componentId === componentId && row.revision === revision) ?? null; },
          async actionCount(scope, after) { return (await list('shell_display_actions')).filter(row => sameScope(row.scope, scope) && row.createdAt > after).length; },
          async insertAction(row) { if (await tx.display.controlAction(row.scope, row.surfaceId, row.componentId, row.revision)) throw new ShellRefusal('conflict', 'Action control reserved'); await put('shell_display_actions', scopedKey(row.scope, row.actionId), row, true); },
          async bindAction(scope, id, result) { const row = await get('shell_display_actions', scopedKey(scope, id)); if (!row) throw new ShellUnavailable('Action reservation missing'); await put('shell_display_actions', scopedKey(scope, id), { ...row, result }); },
          async compact() {
            const scopes = new Map([...(await list('shell_display_receipts')).map(row => row.receipt.scope), ...(await list('shell_display_publications')).map(row => row.publication.scope), ...(await list('shell_display_surfaces')).map(row => row.scope)].map(scope => [canonicalJson(scope), scope]));
            for (const scope of scopes.values()) {
              const rows = await publications(scope);
              for (const row of rows) {
                const selected = await latest(scope, row.publication.surfaceId);
                if (selected?.publication.sequence !== row.publication.sequence) {
                  await remove('shell_display_publications', String(row.publication.sequence));
                  await remove('shell_display_receipts', scopedKey(scope, row.publication.publicationId));
                }
              }
            }
          },
        },
      };
      return tx;
    },
    async commit() { db.exec('COMMIT'); },
    async rollback() { if (db.isTransaction) db.exec('ROLLBACK'); },
    async close() { db.close(); },
  }, assertAdmitted);
}
