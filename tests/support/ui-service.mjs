import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openUiShell } from '../../apps/host/build/tsc/ui-shell.js';
import { UiService } from '../../apps/host/build/tsc/ui-service.js';
import { serviceFixture } from './shell-server.mjs';

/** Disposable public owner with generated release/selection keys. Tests keep
 * original signed contexts on requests and await all owner lifecycle calls. */
export async function uiServiceFixture(t, { installationId = 'host', authorize = async () => {}, targets = () => ({ items: [], after: null }) } = {}) {
  const keys = await serviceFixture(), directory = await mkdtemp(join(tmpdir(), 'ui-service-'));
  let facade, shell;
  const close = async () => { if (facade) { const current = facade; facade = null; await current.close(); } };
  const open = async () => {
    shell = await openUiShell({ directory, installationId, fixed: { candidate: keys.candidate(), releasePublicKey: keys.options.releasePublicKey }, authorization: { authorize, async actionActor() { return 'owner'; } } });
    facade = new UiService(shell, targets);
  };
  t.after(async () => { try { await close(); } finally { await keys.close(); await rm(directory, { recursive: true, force: true }); } });
  await open();
  return { directory, path: join(directory, 'ui.sqlite'), get facade() { return facade; }, get shell() { return shell; }, close,
    async restart() { await close(); await open(); }, verify: value => shell.loader.context(value) };
}

const fixtureLoaders = new Map();
/** Explicit trust configuration for multi-owner transport fixtures. Each owner
 * has independently generated keys; request syntax alone never creates trust. */
export async function openFixtureUiService(database, installationId) {
  const { dirname } = await import('node:path');
  const keys = await serviceFixture();
  const fixed = { candidate: keys.candidate(), releasePublicKey: keys.options.releasePublicKey };
  await keys.close();
  const shell = await openUiShell({ directory: dirname(database), installationId, fixed, authorization: { async authorize() {}, async actionActor() { return 'owner'; } } });
  fixtureLoaders.set(shell.profile.profileId, shell.loader);
  return new UiService(shell, () => ({ items: [], after: null }));
}
export const fixtureUiVerification = async () => value => {
  const loader = fixtureLoaders.get(value?.revision?.profileId);
  if (!loader) throw new Error('Unknown fixture UI authority');
  return loader.context(value);
};
