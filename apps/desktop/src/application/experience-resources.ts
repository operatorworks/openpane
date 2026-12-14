import type { UiClientSnapshot } from '@openpane/core';
export async function stageLocalExperience(state: UiClientSnapshot, signal: AbortSignal): Promise<HTMLLinkElement | null> {
  if (!state.bundle) return null;
  const { manifest, digest } = state.bundle;
  await Promise.all(manifest.assets.filter(asset => asset.mimeType === 'image/png').map(async asset => {
    const image = new Image();
    const abort = () => { image.src = ''; };
    signal.addEventListener('abort', abort, { once: true });
    try {
      signal.throwIfAborted();
      image.src = `/ui-assets/${digest}/${asset.name}`;
      await image.decode();
      signal.throwIfAborted();
      if (image.naturalWidth > 2048 || image.naturalHeight > 2048) throw new Error('Experience artwork dimensions exceed limits');
    } finally { signal.removeEventListener('abort', abort); }
  }));
  signal.throwIfAborted();
  if (!manifest.stylesheet) return null;
  const link = document.createElement('link'); link.rel = 'stylesheet'; link.media = 'not all'; link.href = `/ui-assets/${digest}/${manifest.stylesheet}`;
  await new Promise<void>((resolve, reject) => {
    const abort = () => { link.remove(); reject(new Error('Experience staging superseded')); };
    signal.addEventListener('abort', abort, { once: true });
    link.onload = () => { signal.removeEventListener('abort', abort); resolve(); };
    link.onerror = () => { signal.removeEventListener('abort', abort); link.remove(); reject(new Error('Experience stylesheet is unavailable')); };
    document.head.append(link);
  });
  return link;
}
