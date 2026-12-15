import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { identifier } from '@openpane/core/decode';
import { ownDirectory } from './ownership.js';
import { readArtifactBytes } from './artifact.js';
import { fixedShellCandidate, openUiShell } from './ui-shell.js';

/** Offline only: called by CLI before socket resolution. Never a UI request. */
export async function restoreUiOffline(input: { readonly directory: string; readonly assetsDirectory: string; readonly snapshot: string | null; readonly restoreId: string }) {
  const owner = ownDirectory(input.directory);
  try {
    const db = new DatabaseSync(join(owner.directory, 'host.sqlite'), { readOnly: true });
    let installationId: string;
    try { installationId = identifier(db.prepare('SELECT host FROM service_identity WHERE singleton=1').get()?.host, 200); } finally { db.close(); }
    const fixed = fixedShellCandidate(readArtifactBytes(input.assetsDirectory, 'browser-development').files);
    const shell = await openUiShell({ directory: owner.directory, installationId, fixed, restore: { snapshot: input.snapshot, restoreId: input.restoreId },
      authorization: { async authorize() {}, async actionActor() { throw new Error('Offline maintenance cannot admit actions'); } } });
    try { return { restored: true, context: await shell.service.context(shell.profile) }; } finally { await shell.close(); }
  } finally { owner.close(); }
}
