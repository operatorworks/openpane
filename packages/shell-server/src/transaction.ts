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
// Exhaustive maps: a new port method must declare its access mode here.
const readMethods = {
  profile: { get: true }, content: { usage: true, get: true, listUnreferenced: true }, operations: { list: true, usage: true, get: true },
  deliveries: { list: true }, presence: { highest: true, get: true, list: true }, pins: { list: true }, outbox: { readAfter: true },
  display: { lease: true, leases: true, head: true, usage: true, metadataUsage: true, receipt: true, latest: true, publication: true, after: true, snapshot: true, action: true, controlAction: true, actionCount: true },
} satisfies { readonly [K in keyof ShellSnapshot]: { readonly [M in keyof ShellSnapshot[K]]: true } };
const writeMethods = {
  profile: { compareAndSet: true }, content: { putVerified: true, remove: true },
  operations: { insert: true, updateDelivery: true, remove: true, retireOrdinary: true },
  deliveries: { remove: true, put: true, supersede: true, retire: true },
  presence: { recordHighest: true, put: true, depart: true }, pins: { put: true, release: true }, outbox: { append: true, compact: true },
  display: { putLease: true, removeExpiredLeases: true, insertPublication: true, insertAction: true, bindAction: true, compact: true, retireLeases: true },
} satisfies { readonly [K in keyof ShellTransaction]: { readonly [M in Exclude<keyof ShellTransaction[K], keyof ShellSnapshot[K]>]: true } };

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
        const guarded = Object.fromEntries((Object.keys(readMethods) as (keyof ShellSnapshot)[]).filter(repository => raw[repository]).map(repository => {
          const methods = raw[repository];
          const names = Object.keys(readOnly ? readMethods[repository] : { ...readMethods[repository], ...writeMethods[repository] });
          return [repository, Object.fromEntries(names.map(name => [name,
            (...args: unknown[]) => {
              if (!active) return Promise.reject(new Error('Shell transaction has ended'));
              assertAdmitted(profile);
              const result = Promise.resolve().then(() => {
                if (!active) throw new Error('Shell transaction has ended');
                const method = (methods as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>)[name]!;
                return method.apply(methods, args);
              });
              pending.add(result);
              // Attach both handlers so ignored repository rejections are drained safely.
              void result.then(() => pending.delete(result), () => pending.delete(result));
              return result;
            },
          ]))];
        })) as unknown as ShellTransaction;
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
