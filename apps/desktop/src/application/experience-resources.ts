import type { ShellUiClientSnapshot } from '@openpane/shell';
import { EXPERIENCE_LIMITS } from '@openpane/core';
import { scopeExperienceCss } from '@openpane/shell/experience';
import type { VerifiedExperienceResources } from '@openpane/react/application/ExperienceScope';
import { localUiLoader, readBoundedUiJson } from './ui-verification.js';

export async function stageLocalExperience(state: ShellUiClientSnapshot, signal: AbortSignal): Promise<VerifiedExperienceResources | null> {
  if (!state.bundle) return null;
  const loader = await localUiLoader();
  const maximum = 6 * (EXPERIENCE_LIMITS.manifestBytes + EXPERIENCE_LIMITS.stylesheetBytes) + 4 * Math.ceil(EXPERIENCE_LIMITS.assetBytes / 3) + 16384;
  const experience = loader.experience(state.context.revision, await readBoundedUiJson(`/ui-bundles/${state.bundle.digest}`, maximum, signal));
  const urls = new Map<string, string>(); let stylesheet: HTMLStyleElement | null = null, disposed = false;
  const dispose = () => { if (disposed) return; disposed = true; stylesheet?.remove(); for (const url of urls.values()) URL.revokeObjectURL(url); urls.clear(); };
  try {
    await Promise.all(experience.bundle.assets.map(async asset => {
      signal.throwIfAborted();
      const bytes = Uint8Array.from(atob(asset.base64), char => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' })); urls.set(asset.name, url);
      const image = new Image();
      const cancel = () => { image.src = ''; };
      signal.addEventListener('abort', cancel, { once: true });
      try { image.src = url; await image.decode(); signal.throwIfAborted(); }
      finally { signal.removeEventListener('abort', cancel); }
    }));
    signal.throwIfAborted();
    if (experience.bundle.stylesheet !== null) {
      stylesheet = document.createElement('style'); stylesheet.media = 'not all';
      stylesheet.textContent = scopeExperienceCss(experience.bundle.stylesheet, experience.bundle.digest, new Set(urls.keys()), name => {
        const url = urls.get(name); if (!url) throw new Error('Undeclared verified artwork'); return url;
      });
      document.head.append(stylesheet);
    }
    return { experience, stylesheet, assetUrls: urls, dispose };
  } catch (error) { dispose(); throw error; }
}
