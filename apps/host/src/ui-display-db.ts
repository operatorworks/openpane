import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { canonicalJson, parseDisplayPublication, parseDisplayReceipt, sameScope } from '@openpane/contracts';
import type { ConversationScope, DisplayPublication, DisplayReceipt } from '@openpane/contracts';
import { count } from '@openpane/contracts/decode';
import { UiRefusal } from './ui-protocol.js';

export const DISPLAY_HISTORY_BYTES = 32 * 1024 * 1024;
const TOMBSTONE_SCOPE_COPIES = 2;
const TOMBSTONE_BASE_BYTES = 1024;
const tombstoneReserveSql = `${TOMBSTONE_SCOPE_COPIES} * length(CAST(scope AS BLOB)) + ${TOMBSTONE_BASE_BYTES}`;

export const displayTombstoneReserve = (scope: ConversationScope): number =>
  TOMBSTONE_SCOPE_COPIES * Buffer.byteLength(displayScope(scope)) + TOMBSTONE_BASE_BYTES;

export const displayDigest = (value: unknown): string => createHash('sha256').update(canonicalJson(value)).digest('hex');
export const displayScope = (scope: ConversationScope): string => canonicalJson(scope);
export function displayText(value: unknown): string {
  if (typeof value !== 'string' || Buffer.byteLength(value) > 128 * 1024) throw new Error('Invalid stored display text');
  return value;
}
export function publicationReceipt({ event: _event, ...receipt }: DisplayPublication): DisplayReceipt { return receipt; }

export function displayMetadataUsage(db: DatabaseSync): { readonly entries: number; readonly bytes: number } {
  const row = db.prepare(`SELECT coalesce(sum(entries),0) AS entries, coalesce(sum(bytes),0) AS bytes FROM (
    SELECT (s.sequence IS NULL) AS entries,r.bytes FROM a2ui_display_receipts r
      LEFT JOIN a2ui_display_surfaces s ON s.sequence=r.sequence
    UNION ALL SELECT live,${tombstoneReserveSql} FROM a2ui_display_surfaces WHERE live=1
    UNION ALL SELECT (a.result IS NULL OR a.revision=CAST(json_extract(r.value,'$.revision') AS INTEGER)),a.bytes
      FROM a2ui_display_actions a
      JOIN a2ui_display_surfaces s ON s.scope=a.scope AND s.surface_id=a.surface_id
      JOIN a2ui_display_receipts r ON r.sequence=s.sequence
  )`).get()!;
  return { entries: count(row.entries), bytes: count(row.bytes) };
}

/** Publication sequence, surface and receipt writes share the caller's UI database transaction. */
export class DisplayDatabase {
  constructor(readonly db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS a2ui_display_meta (id INTEGER PRIMARY KEY CHECK(id=1), sequence INTEGER NOT NULL);
      INSERT OR IGNORE INTO a2ui_display_meta VALUES (1,0);
      CREATE TABLE IF NOT EXISTS a2ui_display_revisions (
        sequence INTEGER PRIMARY KEY, scope TEXT NOT NULL, surface_id TEXT NOT NULL,
        value TEXT NOT NULL, bytes INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS a2ui_revisions_scope_sequence ON a2ui_display_revisions(scope,sequence);
      CREATE INDEX IF NOT EXISTS a2ui_revisions_surface ON a2ui_display_revisions(scope,surface_id,sequence);
      CREATE TABLE IF NOT EXISTS a2ui_display_surfaces (
        scope TEXT NOT NULL, surface_id TEXT NOT NULL, sequence INTEGER NOT NULL REFERENCES a2ui_display_revisions(sequence),
        live INTEGER NOT NULL CHECK(live IN (0,1)), PRIMARY KEY(scope,surface_id));
      CREATE TABLE IF NOT EXISTS a2ui_display_receipts (
        scope TEXT NOT NULL, id TEXT NOT NULL, sequence INTEGER NOT NULL, input_digest TEXT NOT NULL, value TEXT NOT NULL,
        bytes INTEGER NOT NULL, PRIMARY KEY(scope,id));
      CREATE UNIQUE INDEX IF NOT EXISTS a2ui_receipts_sequence ON a2ui_display_receipts(sequence);`);
    this.sequence();
  }
  sequence(): number {
    const row = this.db.prepare(`SELECT sequence,(SELECT coalesce(max(sequence),0) FROM a2ui_display_revisions) AS last
      FROM a2ui_display_meta WHERE id=1`).get()!;
    const sequence = count(row.sequence);
    if (sequence < count(row.last)) throw new Error('Display sequence moved behind retained revisions');
    return sequence;
  }
  nextSequence(): number {
    const sequence = this.sequence() + 1;
    if (!Number.isSafeInteger(sequence)) throw new UiRefusal('capacity', 'Display sequence exhausted');
    return sequence;
  }
  usage(scope: ConversationScope) {
    const totals = this.db.prepare('SELECT count(*) AS total,coalesce(sum(live),0) AS live FROM a2ui_display_surfaces WHERE scope=?').get(displayScope(scope))!;
    return { total: count(totals.total), live: count(totals.live) };
  }
  save(publication: DisplayPublication, inputDigest: string, live: boolean, previous: boolean,
    capacity: (bytes: number, entries: number) => void): void {
    const value = canonicalJson(publication), bytes = Buffer.byteLength(value);
    const { scope, surfaceId, sequence, publicationId } = publication, scoped = displayScope(scope);
    // Each live surface reserves enough room for its own encoded tombstone and receipt.
    const reserve = displayTombstoneReserve(scope);
    const reserveChange = previous ? (live ? 0 : -reserve) : reserve;
    const totals = this.db.prepare(`SELECT
      (SELECT coalesce(sum(bytes),0) FROM a2ui_display_revisions) +
      (SELECT coalesce(sum(${tombstoneReserveSql}),0) FROM a2ui_display_surfaces WHERE live=1)
      AS bytes`).get()!;
    if (count(totals.bytes) + bytes + reserveChange > DISPLAY_HISTORY_BYTES) throw new UiRefusal('capacity', 'Display history is full. Run maintenance compact');
    const receipt = canonicalJson(publicationReceipt(publication));
    const receiptBytes = Buffer.byteLength(receipt) + Buffer.byteLength(scoped) + Buffer.byteLength(publicationId) + 80;
    capacity(receiptBytes + reserveChange, live ? 1 : 0);
    this.db.prepare('INSERT INTO a2ui_display_revisions VALUES (?,?,?,?,?)').run(sequence, scoped, surfaceId, value, bytes);
    this.db.prepare(`INSERT INTO a2ui_display_surfaces VALUES (?,?,?,?) ON CONFLICT(scope,surface_id)
      DO UPDATE SET sequence=excluded.sequence,live=excluded.live`).run(scoped, surfaceId, sequence, live ? 1 : 0);
    this.db.prepare('INSERT INTO a2ui_display_receipts VALUES (?,?,?,?,?,?)')
      .run(scoped, publicationId, sequence, inputDigest, receipt, receiptBytes);
    this.db.prepare('UPDATE a2ui_display_meta SET sequence=? WHERE id=1').run(sequence);
  }
  receipt(scope: ConversationScope, id: string): { receipt: DisplayReceipt; inputDigest: string } | null {
    const row = this.db.prepare('SELECT value,input_digest FROM a2ui_display_receipts WHERE scope=? AND id=?').get(displayScope(scope), id);
    if (!row) return null;
    const receipt = parseDisplayReceipt(JSON.parse(displayText(row.value)));
    if (!sameScope(scope, receipt.scope) || id !== receipt.publicationId) throw new Error('Stored receipt identity changed');
    return { receipt, inputDigest: displayText(row.input_digest) };
  }
  latest(scope: ConversationScope, surfaceId: string): DisplayPublication | null {
    const row = this.db.prepare('SELECT sequence FROM a2ui_display_surfaces WHERE scope=? AND surface_id=?').get(displayScope(scope), surfaceId);
    return row ? this.publication(scope, count(row.sequence)) : null;
  }
  publication(scope: ConversationScope, sequence: number): DisplayPublication {
    const row = this.db.prepare('SELECT value,surface_id FROM a2ui_display_revisions WHERE scope=? AND sequence=?').get(displayScope(scope), sequence);
    const publication = parseDisplayPublication(JSON.parse(displayText(row?.value)));
    if (!sameScope(publication.scope, scope) || publication.sequence !== sequence || publication.surfaceId !== row?.surface_id ||
      publication.digest !== displayDigest(publication.event) ||
      canonicalJson(publicationReceipt(publication)) !== canonicalJson(this.receipt(scope, publication.publicationId)?.receipt ?? null)) throw new Error('Stored publication identity changed');
    return publication;
  }
  compact(): void {
    this.db.exec(`DELETE FROM a2ui_display_revisions WHERE sequence NOT IN (SELECT sequence FROM a2ui_display_surfaces);
      DELETE FROM a2ui_display_receipts WHERE sequence NOT IN (SELECT sequence FROM a2ui_display_surfaces);`);
  }
}
