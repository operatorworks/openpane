import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { assertCompileCases } from '../support/compile.mjs';

test('public asynchronous storage ports exclude mutation from coherent reads', async () => {
  await assertCompileCases({ config: 'packages/shell-server/tsconfig.json', prefix: `
import type { ShellService, ShellStore, ShellTransaction, ShellSnapshot, ShellServer, ShellServerOptions, ShellRecoveryAdmissionPort } from '@openpane/shell-server';
import type { UiProfileIdentity } from '@openpane/core';
import type { ShellTransport } from '@openpane/shell';
declare const store: ShellStore, profile: UiProfileIdentity, service: ShellService;
export type Ports = [ShellService, ShellStore, ShellTransaction, ShellSnapshot, ShellServer, ShellServerOptions, ShellRecoveryAdmissionPort];
`, cases: [
    [`export const read = store.readSnapshot(profile, async tx => await tx.profile.get());
export const write = store.transaction(profile, async tx => {
  const row = await tx.profile.get();
  if (row) return await tx.profile.compareAndSet({ recoveryEpoch: row.context.revision.recoveryEpoch, sequence: row.context.revision.sequence, deliveryGeneration: row.context.cursor.deliveryGeneration }, row);
  return false;
});
export const requests: Pick<ShellTransport['request'], 'context' | 'status' | 'acknowledge'> = {
 context: input => service.context(input), status: async input => (await service.status(input)).receipt,
 acknowledge: async input => (await service.acknowledge(input)).receipt,
};`, null],
    [`store.readSnapshot(profile, async tx => tx.profile.compareAndSet(null, undefined));`, /compareAndSet/],
    [`store.transaction(profile, tx => tx.profile.get);`, /not assignable/],
    [`export const invalid: Promise<unknown> = store.transaction(profile, async tx => tx.exec('DELETE'));`, /exec/],
  ] });
});
test('root runtime import does not load SQLite', () => {
  assert.doesNotThrow(() => execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { registerHooks } from 'node:module';
    registerHooks({ resolve(specifier, context, next) {
      if (specifier === 'node:sqlite') throw new Error('Root imported SQLite');
      return next(specifier, context);
    } });
    await import('@openpane/shell-server');
  `], { cwd: process.cwd(), stdio: 'pipe' }));
});
