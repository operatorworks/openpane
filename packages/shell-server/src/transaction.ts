import { AsyncLocalStorage } from 'node:async_hooks';
import type { UiProfileIdentity } from '@openpane/core';
import type { ShellSnapshot, ShellStore, ShellTransaction } from './storage.js';

/** Adapter-owned connection boundary. Repository methods never BEGIN or COMMIT. */
export interface ShellConnection {
  begin(profile: UiProfileIdentity, readOnly: boolean): Promise<ShellTransaction>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  close(): Promise<void>;
}
const readMethods: Readonly<Record<string, readonly string[]>> = {
  profile: ['get'], content: ['usage', 'get', 'listUnreferenced'], operations: ['list', 'usage', 'get'],
  deliveries: ['list'], presence: ['highest', 'get', 'list'], pins: ['list'], outbox: ['readAfter'],
  display: ['lease', 'leases', 'head', 'usage', 'metadataUsage', 'receipt', 'latest', 'publication', 'after', 'snapshot', 'action', 'controlAction', 'actionCount'],
};

/** One connection queue for reads and writes, below the owner's admission lock. */
export function createTransactionStore(connection: ShellConnection, assertAdmitted: (profile: UiProfileIdentity) => void): ShellStore {
  const scope = new AsyncLocalStorage<boolean>();
  let tail: Promise<unknown> = Promise.resolve(), closed = false, closing: Promise<void> | undefined;
  async function run<T>(profile: UiProfileIdentity, readOnly: boolean, callback: (tx: ShellTransaction) => Promise<T>): Promise<T> {
    assertAdmitted(profile);
    if (scope.getStore()) throw new Error('Nested shell transaction');
    if (closed) throw new Error('Shell store is closed');
    const previous = tail;
    let release!: () => void;
    tail = new Promise<void>(resolve => { release = resolve; });
    await previous;
    try {
      assertAdmitted(profile);
      return await scope.run(true, async () => {
        const raw = await connection.begin(profile, readOnly);
        let active = true;
        const pending = new Set<Promise<unknown>>();
        const guarded = Object.fromEntries(Object.entries(raw).map(([repository, methods]) => [repository,
          Object.fromEntries(Object.entries(methods).filter(([name]) => !readOnly || readMethods[repository]?.includes(name)).map(([name, method]) => [name,
            (...args: unknown[]) => {
              if (!active) return Promise.reject(new Error('Shell transaction has ended'));
              assertAdmitted(profile);
              const result = Promise.resolve().then(() => {
                if (!active) throw new Error('Shell transaction has ended');
                return (method as (...args: unknown[]) => Promise<unknown>).apply(methods, args);
              });
              pending.add(result);
              // Attach both handlers so ignored repository rejections are drained safely.
              void result.then(() => pending.delete(result), () => pending.delete(result));
              return result;
            },
          ])),
        ])) as unknown as ShellTransaction;
        try {
          const result = await callback(guarded);
          active = false;
          if (pending.size) {
            await Promise.allSettled(pending);
            throw new Error('Shell repository calls must be awaited');
          }
          assertAdmitted(profile);
          await connection.commit();
          return result;
        } catch (error) {
          active = false;
          await Promise.allSettled(pending);
          await connection.rollback();
          throw error;
        }
      });
    } finally { release(); }
  }
  return {
    transaction: (profile, callback) => run(profile, false, callback),
    readSnapshot: <T>(profile: UiProfileIdentity, callback: (snapshot: ShellSnapshot) => Promise<T>) => run(profile, true, callback),
    close() {
      if (scope.getStore()) return Promise.reject(new Error('Cannot close within shell transaction'));
      if (!closing) { closed = true; closing = tail.then(() => connection.close()); }
      return closing;
    },
  };
}
