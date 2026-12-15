import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { EXPERIENCE_LIMITS, parseExperience } from '@openpane/core';
import type { ExperienceBundle } from '@openpane/core';
import { createExperienceBundle } from '@openpane/shell/experience';

export async function readExperienceDirectory(directory: string): Promise<ExperienceBundle> {
  const root = await realpath(directory);
  const read = async (name: string, limit: number): Promise<Buffer> => {
    const path = await realpath(join(root, name));
    if (!path.startsWith(root + sep)) throw new Error('Experience asset escapes source directory');
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile()) throw new Error('Experience asset must be a regular file');
      if (stat.size > limit) throw new Error('Experience file exceeds limit');
      const bytes = Buffer.alloc(limit + 1);
      const { bytesRead } = await file.read(bytes, 0, limit + 1, 0);
      if (bytesRead > limit) throw new Error('Experience file exceeds limit');
      return bytes.subarray(0, bytesRead);
    } finally { await file.close(); }
  };
  const manifest = parseExperience(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await read('experience.json', EXPERIENCE_LIMITS.manifestBytes))));
  const stylesheet = manifest.stylesheet === null ? null : new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await read(manifest.stylesheet, EXPERIENCE_LIMITS.stylesheetBytes));
  const assets = await Promise.all(manifest.assets.filter(asset => asset.mimeType === 'image/png').map(async asset => ({ name: asset.name, base64: (await read(asset.name, asset.bytes)).toString('base64') })));
  return createExperienceBundle(manifest, stylesheet, assets);
}
