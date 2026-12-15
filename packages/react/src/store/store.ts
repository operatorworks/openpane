import { CommandNotDispatched } from '../conversation-source.js';
import { parseCommand, parseScope, sameScope, applyDelivery, createDeliveryState, decodeReceipt, DeliveryError } from '@openpane/core';
import type { CommandBody, DeliveryState, Feed, Receipt, SubmitResult } from '@openpane/core';
import { utf8Bytes } from '@openpane/core/decode';
import { IMAGE_MAX_BYTES, IMAGE_MAX_NAME_BYTES, parseImageAttachment, parseImageName, parseUploadId } from '@openpane/core/image';
import type { ImageFailureKind } from '@openpane/core/image';
import { copyCanonicalJson, immutable, restore } from './local-state.js';
import type { FrontendJournal, FrontendRecoveryReference, ComposerImage, ComposerImageRecord, DraftImageChange, ClientView, ConnectionState, ConversationStore, LocalRecords, OutboxEntry, StoreOptions } from './types.js';

type ReplayCause = { readonly kind: 'cold' | 'invalid' } | { readonly kind: 'mismatch'; readonly reason: string };
type ReplayState<P> = { readonly delivery: DeliveryState<P> } &
  ({ readonly kind: 'valid' } | { readonly kind: 'untrusted'; readonly cause: ReplayCause });
function baseline<P>(replay: ReplayState<P>): DeliveryState<P> {
  if (replay.kind === 'valid') return replay.delivery;
  return createDeliveryState(replay.delivery.document);
}

function acknowledgementBoundary(): Promise<void> { return Promise.resolve(); }
function settled(receipt: Receipt): boolean {
  return receipt.state.kind !== 'pending' && receipt.state.kind !== 'uncertain';
}
function settle(local: LocalRecords, receipt: Receipt): LocalRecords {
  if (!settled(receipt)) return local;
  const entry = local.outbox.find(value => value.command.clientCommandId === receipt.clientCommandId);
  if (!entry) return local;
  const body = entry.command.body;
  const sent = (receipt.state.kind === 'accepted' || receipt.state.kind === 'completed') && entry.draftRevision !== null && body.kind === 'send';
  const clearDraft = sent && entry.draftRevision === local.draftRevision && body.text === local.draft;
  const clearImage = sent && 'imageId' in body && body.imageId !== undefined && local.image?.attachment?.imageId === body.imageId;
  return immutable({ ...local, draft: clearDraft ? '' : local.draft, image: clearImage ? null : local.image,
    outbox: local.outbox.filter(value => value.command.clientCommandId !== receipt.clientCommandId) });
}
const IMAGE_FAILURES: Record<ImageFailureKind, string> = {
  'image-unsupported': 'This agent cannot receive images. Remove the image to send.',
  'invalid-image': 'This image could not be read. Choose a different PNG or JPEG.',
  'image-capacity': 'The host has no room for more images. Remove older conversations or try a smaller image.',
  'image-upload-conflict': 'This upload no longer matches the selected image. Remove it and choose the image again.',
  'image-scope': 'This conversation cannot accept the image.',
  'image-integrity': 'The host could not verify this image. Try again.',
};
function uploadFailure(error: unknown): string {
  const kind: unknown = error && typeof error === 'object' && 'kind' in error ? error.kind : null;
  return typeof kind === 'string' && Object.hasOwn(IMAGE_FAILURES, kind) ? IMAGE_FAILURES[kind as ImageFailureKind] : 'Couldn’t upload this image. Try again.';
}
function imageType(bytes: Uint8Array): boolean {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  return png.every((value, index) => bytes[index] === value) || (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff);
}
function imageName(value: string): string {
  let name = '';
  for (const character of value.replace(/[\p{Cc}\p{Cs}]/gu, '').trim()) {
    if (utf8Bytes(name + character) > IMAGE_MAX_NAME_BYTES) break;
    name += character;
  }
  if (!name.trim()) throw new Error('The image needs a file name.');
  return parseImageName(name.trim());
}
export class FrontendImagesUnsupportedError extends Error {
  readonly kind = 'frontend-images-unsupported';
  constructor() { super('Images cannot be sent with captured frontend tools.'); this.name = 'FrontendImagesUnsupportedError'; }
}
export function createConversationStore<E, P>(options: StoreOptions<E, P>): ConversationStore<P> {
  const { port, projection, drafts, createCommandId } = options;
  const createImageId = options.createImageId ?? createCommandId;
  const scope = immutable(parseScope(options.scope));
  if (!sameScope(scope, port.scope)) throw new Error('Port scope mismatch');
  let local = restore(null, scope);
  let replay: ReplayState<P> = { kind: 'untrusted', cause: { kind: 'cold' },
    delivery: createDeliveryState(immutable({ domain: projection.initial(), receipts: {}, decisions: {} })) };
  let connection: ConnectionState = { kind: 'disconnected' };
  const inFlight = new Set<string>();
  // Disposal drains fresh durable writes and their cleanup, without waiting for backend replies.
  const preparations = new Set<Promise<void>>();
  let uploading: { readonly selectionId: string; promise?: Promise<void> } | null = null;
  let failure: { readonly selectionId: string; readonly reason: string } | null = null;
  let view: ClientView<P> = makeView();
  const listeners = new Set<() => void>();
  let feed: Feed | null = null;
  let generation = 0, closed = false;
  let disposal: Promise<void> | null = null;
  function makeView(): ClientView<P> {
    const applied = replay.delivery;
    return Object.freeze({ document: applied.document, cursor: applied.cursor, draft: local.draft, outbox: local.outbox, connection: Object.freeze(connection), submitting: Object.freeze([...inFlight]), image: composerImage() });
  }
  function composerImage(): ComposerImage | null {
    const image = local.image;
    if (!image) return null;
    const { selectionId, name, byteLength, attachment } = image;
    if (attachment) return Object.freeze({ selectionId, name, byteLength, status: 'ready', attachment });
    if (uploading?.selectionId === selectionId) return Object.freeze({ selectionId, name, byteLength, status: 'uploading' });
    return Object.freeze(failure?.selectionId === selectionId ? { selectionId, name, byteLength, status: 'failed', reason: failure.reason }
      : { selectionId, name, byteLength, status: 'interrupted' });
  }
  function publish(): void {
    view = makeView();
    for (const listener of listeners) listener();
  }
  const ready = drafts.load(scope).then(value => { local = restore(value, scope); publish(); });
  void ready.catch(error => {
    connection = { kind: 'failed', reason: error instanceof Error ? error.message : 'Local storage load failed' };
    publish();
  }).catch(() => undefined);
  let saves: Promise<void> = ready;
  // Snapshot pending edits at Send, so a failed edit cannot silently restore removed content.
  const composerEdits = new Set<Promise<unknown>>();
  function editComposer<T>(operation: () => Promise<T>): Promise<T> {
    const result = enqueue(operation);
    composerEdits.add(result);
    void result.then(() => composerEdits.delete(result), () => composerEdits.delete(result));
    return result;
  }
  function enqueue<T>(operation: () => Promise<T>, duringClose = false): Promise<T> {
    if (closed && !duringClose) return Promise.reject(new Error('This conversation store has closed.'));
    const result = saves.then(async () => {
      await ready;
      return operation();
    });
    saves = result.then(() => undefined, () => undefined);
    return result;
  }
  function requireOpen(): void { if (closed) throw new Error('This conversation store has closed.'); }
  async function persist(next: LocalRecords, put?: DraftImageChange['put']): Promise<void> {
    const previous = local.image?.selectionId;
    const remove = previous !== undefined && previous !== next.image?.selectionId ? [previous] : [];
    if (put || remove.length) await drafts.save(next, { ...(put ? { put } : {}), ...(remove.length ? { remove } : {}) });
    else await drafts.save(next);
    local = next;
  }
  function revised(changes: Partial<Pick<LocalRecords, 'draft' | 'image'>>): LocalRecords {
    if (local.draftRevision === Number.MAX_SAFE_INTEGER) throw new Error('Draft revision exhausted');
    return immutable({ ...local, ...changes, draftRevision: local.draftRevision + 1 });
  }
  function upload(image: ComposerImageRecord, bytes: Uint8Array): Promise<void> {
    requireOpen();
    if (uploading?.selectionId === image.selectionId && uploading.promise) return uploading.promise;
    const flight: { readonly selectionId: string; promise?: Promise<void> } = { selectionId: image.selectionId };
    uploading = flight;
    failure = null;
    publish();
    flight.promise = (async () => {
      try {
        requireOpen();
        if (!options.images) throw new Error('Image uploads are unavailable');
        const attachment = immutable(parseImageAttachment(copyCanonicalJson(await options.images.upload({ scope, uploadId: image.uploadId, name: image.name, bytes }))));
        if (attachment.name !== image.name || attachment.byteLength !== image.byteLength) throw new Error('Image upload response mismatch');
        await enqueue(async () => {
          const current = local.image;
          if (current?.selectionId !== image.selectionId || current.attachment) return;
          await persist(immutable({ ...local, image: { ...current, attachment } }));
        });
      } catch (error) {
        if (!closed && local.image?.selectionId === image.selectionId) failure = { selectionId: image.selectionId, reason: uploadFailure(error) };
      } finally {
        if (uploading === flight) uploading = null;
        if (!closed) publish();
      }
    })();
    return flight.promise;
  }
  function composerBody(): CommandBody {
    const image = local.image;
    if (!image) return { kind: 'send', text: local.draft };
    if (!image.attachment) throw new Error(uploading?.selectionId === image.selectionId ? 'Wait for the image to finish uploading.' : 'Retry or remove the image before sending.');
    return { kind: 'send', text: local.draft, imageId: image.attachment.imageId };
  }
  const journal: FrontendJournal = {
    read: () => local.frontendSends,
    unavailable: id => updateFrontend(id, 'unavailable-pending'),
    acknowledged: id => updateFrontend(id, 'unavailable-confirmed'),
  };
  function updateFrontend(id: string, state: 'unavailable-pending' | 'unavailable-confirmed'): Promise<void> {
    return enqueue(async () => {
      await persist(immutable({ ...local, frontendSends: local.frontendSends.map(entry => entry.command.clientCommandId === id && entry.state !== 'unavailable-confirmed' ? { ...entry, state } : entry) }));
      publish();
    }, preparations.size > 0);
  }
  function requireWritableRetryStorage(): Promise<void> { return drafts.save(local); }
  function requireCompatible(): void {
    if (replay.kind === 'untrusted' && replay.cause.kind === 'mismatch') throw new Error(replay.cause.reason);
  }
  function invalidate(cause: ReplayCause): void {
    if (replay.kind === 'untrusted' && replay.cause.kind === 'mismatch' && cause.kind !== 'mismatch') cause = replay.cause;
    replay = { kind: 'untrusted', delivery: replay.delivery, cause };
  }
  function stop(next: ConnectionState): void {
    generation++;
    const previous = feed;
    feed = null;
    connection = next;
    previous?.close();
    publish();
  }
  function reserve(id: string): void {
    if (inFlight.has(id)) throw new Error('Command submission already in progress');
    inFlight.add(id);
  }
  async function dispatch(entry: OutboxEntry, admission: 'known-absent' | 'unknown-or-observed', prepared: () => void = () => {}): Promise<SubmitResult> {
    const id = entry.command.clientCommandId;
    let dispatched = false, cancelledBeforeDispatch = false;
    try {
      requireCompatible();
      publish();
      requireOpen();
      if (entry.command.version === 2 && !options.frontend?.canRetry(entry.command)) throw new Error('Original captured tools are unavailable. Release or reconnect before continuing.');
      requireOpen();
      dispatched = true;
      const pending = port.dispatch ? port.dispatch(entry.command, prepared) : port.submit(entry.command);
      if (!port.dispatch) prepared();
      const result = await pending.catch(error => {
        if (error instanceof CommandNotDispatched) {
          dispatched = false;
          if (error.originalError !== undefined) { cancelledBeforeDispatch = true; throw error.originalError; }
          return { kind: 'rejected' as const, reason: error.message };
        }
        throw error;
      });
      requireOpen();
      if (result.kind === 'rejected') {
        if (admission === 'known-absent') await enqueue(async () => {
          await persist(immutable({ ...local, outbox: local.outbox.filter(value => value.command.clientCommandId !== id) }));
          publish();
        });
        if (admission === 'known-absent' && entry.command.version === 2) await options.frontend?.rejected(id);
        return result;
      }
      if (result.kind !== 'receipt') throw new Error('Unsupported submit result');
      const receipt = immutable(decodeReceipt(copyCanonicalJson(result.receipt), scope));
      if (receipt.clientCommandId !== id) throw new Error('Submit receipt command ID mismatch');
      await enqueue(async () => {
        const next = settle(local, receipt);
        if (next !== local) { await persist(next); publish(); }
      });
      return { kind: 'receipt', receipt };
    } catch (error) {
      if (!dispatched && (closed || cancelledBeforeDispatch) && admission === 'known-absent') {
        await enqueue(async () => {
          await persist(immutable({ ...local, outbox: local.outbox.filter(value => value.command.clientCommandId !== id) }));
          publish();
        }, true);
        if (entry.command.version === 2) await options.frontend?.rejected(id);
      }
      throw error;
    } finally { prepared(); inFlight.delete(id); publish(); }
  }
  function submit(body: CommandBody | null): Promise<SubmitResult> {
    let finish!: () => void;
    const preparation = new Promise<void>(resolve => { finish = resolve; });
    preparations.add(preparation);
    const prepared = () => { preparations.delete(preparation); finish(); };
    const task = submitFresh(body, prepared);
    void task.then(prepared, prepared);
    return task;
  }
  async function submitFresh(body: CommandBody | null, prepared: () => void): Promise<SubmitResult> {
    if (closed) await ready;
    const edits = body === null ? Promise.all(composerEdits) : null;
    void edits?.catch(() => {});
    const entry = await enqueue(async () => {
      await edits;
      requireOpen();
      requireCompatible();
      const intent = body ?? composerBody();
      port.admit?.(intent);
      const id = createCommandId();
      if (local.outbox.some(value => value.command.clientCommandId === id) || local.frontendSends.some(value => value.command.clientCommandId === id) || Object.hasOwn(view.document.receipts, id)) throw new Error('Command ID generator reused an existing ID');
      const capture = intent.kind === 'send' ? options.frontend?.capture(id) : null;
      try {
        if (capture && 'imageId' in intent) throw new FrontendImagesUnsupportedError();
        const command = immutable(parseCommand(capture ? { version: 2, scope, clientCommandId: id, body: { ...intent, frontend: capture.offer } }
          : { version: 1, scope, clientCommandId: id, body: intent }));
        const created = immutable({ command, draftRevision: body === null ? local.draftRevision : null });
        const offered = capture && command.version === 2 ? { capture, command } : null;
        const reference: FrontendRecoveryReference[] = offered ? [{ command: offered.command, ownerId: offered.capture.ownerId, state: 'retained' }] : [];
        reserve(id);
        await persist(immutable({ ...local, outbox: [...local.outbox, created], frontendSends: [...local.frontendSends, ...reference] }));
        if (closed) {
          await persist(immutable({ ...local, outbox: local.outbox.filter(value => value.command.clientCommandId !== id),
            frontendSends: local.frontendSends.filter(value => value.command.clientCommandId !== id) }));
          requireOpen();
        }
        if (offered && !offered.capture.commit(offered.command, journal)) {
          await persist(immutable({ ...local, frontendSends: local.frontendSends.map(entry => entry.command.clientCommandId === id ? { ...entry, state: 'unavailable-pending' } : entry) }));
          throw new Error('The capture session changed before sending. Reconnect to recover.');
        }
        publish();
        return created;
      } catch (error) { capture?.release(); inFlight.delete(id); publish(); throw error; }
    });
    return dispatch(entry, 'known-absent', prepared);
  }
  return {
    ready,
    frontendJournal: journal,
    dispose() {
      if (!disposal) {
        closed = true;
        disposal = Promise.allSettled([saves, ...preparations]).then(() => undefined);
        try { stop(connection.kind === 'failed' ? connection : { kind: 'disconnected' }); }
        catch (error) { disposal = disposal.then(() => { throw error; }); }
      }
      return disposal;
    },
    getSnapshot: () => view,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setDraft(text) {
      return editComposer(async () => {
        await persist(revised({ draft: text }));
        publish();
      });
    },
    captureDraft: () => enqueue(async () => ({ text: local.draft, revision: local.draftRevision })),
    replaceDraft: (expected, text) => enqueue(async () => {
      if (local.draft !== expected.text || local.draftRevision !== expected.revision) return false;
      await persist(revised({ draft: text })); publish(); return true;
    }),
    transferDraft: (expected, text, transfer) => enqueue(async () => {
      const matches = local.draft === expected.text && local.draftRevision === expected.revision;
      if (!matches && (transfer.kind !== 'release')) return 'changed';
      if (!drafts.commitTransfer) throw new Error('This storage cannot atomically transfer a draft');
      const next = matches && text !== local.draft ? revised({ draft: text }) : local;
      if (transfer.kind === 'receive-copy') {
        if (!await drafts.commitTransfer(next, { outcome: 'copy-received', source: transfer.source })) return 'cancelled';
        local = next; publish(); return 'committed';
      }
      if (transfer.kind === 'release-copy') {
        if (!await drafts.commitTransfer(next, { outcome: 'copy-cleared', target: transfer.target, targetViewId: transfer.targetViewId, text: expected.text })) return 'cancelled';
        local = next; publish(); return 'committed';
      }
      const outcome = transfer.kind === 'receive' ? 'received' : matches ? 'cleared' : 'changed';
      if (!await drafts.commitTransfer(next, { source: transfer.source, requestId: transfer.requestId, outcome })) return 'cancelled';
      local = next; publish(); return matches ? 'committed' : 'changed';
    }),
    async selectImage(file, signal) {
      if (closed) await ready;
      const incoming = file.bytes instanceof Uint8Array ? file.bytes.slice() : file.bytes.then(bytes => bytes.slice());
      void Promise.resolve(incoming).catch(() => {});
      // Close and placement drain the admitted read until it completes or the user cancels it.
      const started = await editComposer(async () => {
        let bytes: Uint8Array, name: string;
        let cancel = () => {};
        try {
          const cancelled = new Promise<null>(resolve => { cancel = () => resolve(null); });
          signal?.addEventListener('abort', cancel, { once: true });
          if (signal?.aborted) cancel();
          const read = await Promise.race([incoming, cancelled]);
          if (read === null || signal?.aborted) return { done: Promise.resolve() };
          bytes = read;
          if (!bytes.byteLength) throw new Error('This image file is empty.');
          if (bytes.byteLength > IMAGE_MAX_BYTES) throw new Error('Choose an image of at most 4 MB.');
          if (!imageType(bytes)) throw new Error('Choose a PNG or JPEG image.');
          name = imageName(file.name);
        } catch (error) { if (signal?.aborted) return { done: Promise.resolve() }; if (local.image) throw error; return { error }; }
        finally { signal?.removeEventListener('abort', cancel); }
        const image: ComposerImageRecord = immutable({ selectionId: createImageId(), uploadId: parseUploadId(createImageId()), name, byteLength: bytes.byteLength, attachment: null });
        await persist(revised({ image }), { selectionId: image.selectionId, bytes });
        return { done: closed ? Promise.resolve() : upload(image, bytes) };
      });
      if ('error' in started) throw started.error;
      await started.done;
    },
    async retryImage() {
      await ready;
      requireOpen();
      const image = local.image;
      if (!image || image.attachment) return;
      if (uploading?.selectionId === image.selectionId && uploading.promise) return uploading.promise;
      let bytes: Uint8Array | null;
      try { bytes = await drafts.loadImage(scope, image.selectionId); }
      catch (error) {
        requireOpen();
        if (local.image?.selectionId !== image.selectionId) return;
        throw error;
      }
      requireOpen();
      if (local.image?.selectionId !== image.selectionId) return;
      if (bytes?.byteLength !== image.byteLength) {
        failure = { selectionId: image.selectionId, reason: 'This image is no longer saved on this device. Remove it and choose it again.' };
        publish();
        return;
      }
      return upload(image, bytes);
    },
    async removeImage() {
      if (closed) await ready;
      await editComposer(async () => {
        if (!local.image) return;
        await persist(revised({ image: null }));
        publish();
      });
    },
    send: text => submit(text === undefined ? null : { kind: 'send', text }),
    approve: (pendingId, choiceId) => submit({ kind: 'approve', pendingId, choiceId }),
    revokePermission: (permissionId, scope) => submit({ kind: 'revoke-permission', permissionId, scope }),
    cancel: runId => submit({ kind: 'cancel', runId }),
    async retry(clientCommandId) {
      await ready;
      const entry = await enqueue(async () => {
        requireOpen();
        requireCompatible();
        const found = local.outbox.find(value => value.command.clientCommandId === clientCommandId);
        if (!found) throw new Error('Command is not in the outbox');
        port.admit?.(found.command.body);
        await requireWritableRetryStorage();
        reserve(clientCommandId);
        return found;
      });
      return dispatch(entry, 'unknown-or-observed');
    },
    async refreshReceipt(clientCommandId, read) {
      await ready;
      requireOpen();
      const value = read ? await read(clientCommandId) : await port.receipt(clientCommandId);
      requireOpen();
      if (value === null) return null;
      const receipt = immutable(decodeReceipt(copyCanonicalJson(value), scope));
      if (receipt.clientCommandId !== clientCommandId) throw new Error('Lookup receipt command ID mismatch');
      await enqueue(async () => {
        const next = settle(local, receipt);
        if (next !== local) { await persist(next); publish(); }
      });
      return receipt;
    },
    async connect() {
      requireOpen();
      stop({ kind: 'connecting' });
      const current = generation;
      let receiving = false;
      try {
        await ready;
        if (current !== generation) return;
        const after = baseline(replay).cursor;
        const opened = port.watch({ after, projectionVersion: projection.version }, async item => {
          if (current !== generation) return;
          if (receiving) { invalidate({ kind: 'invalid' }); stop({ kind: 'failed', reason: 'Host delivered concurrent callbacks' }); return; }
          receiving = true;
          try {
            const previous = baseline(replay);
            const next = applyDelivery(previous, item, scope, projection);
            await acknowledgementBoundary();
            if (current !== generation) return;
            if (next === previous && connection.kind === 'connected') return;
            replay = { kind: 'valid', delivery: { ...next, document: immutable(next.document) } };
            connection = { kind: 'connected' };
            publish();
          } catch (error) {
            if (current === generation) {
              invalidate(error instanceof DeliveryError && error.kind === 'mismatch' ? { kind: 'mismatch', reason: error.message } : { kind: 'invalid' });
              stop({ kind: error instanceof DeliveryError ? error.kind : 'resync', reason: error instanceof Error ? error.message : 'Feed delivery failed' });
            }
            throw error;
          } finally { receiving = false; }
        });
        if (current !== generation) { opened.close(); return; }
        feed = opened;
        void opened.ended.then(end => {
          if (current !== generation) return;
          const next: ConnectionState = end.kind === 'closed' ? { kind: 'disconnected' }
            : { kind: end.kind === 'refused' ? 'mismatch' : end.kind, reason: end.reason };
          if (end.kind === 'resync' || end.kind === 'refused') invalidate(end.kind === 'refused' ? { kind: 'mismatch', reason: end.reason } : { kind: 'invalid' });
          stop(next);
        }, error => {
          if (current === generation) stop({ kind: 'failed', reason: error instanceof Error ? error.message : 'Feed failed' });
        });
      } catch (error) {
        if (current === generation) stop({ kind: 'failed', reason: error instanceof Error ? error.message : 'Connection failed' });
        throw error;
      }
    },
    disconnect() { if (connection.kind !== 'disconnected') stop({ kind: 'disconnected' }); },
  };
}
