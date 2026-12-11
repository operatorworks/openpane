import { palettes } from './color-tokens.js';
import { paletteExtension, parsePaletteDocument, roles, type PaletteDocument } from './palette-profile.js';

export { isPaletteLogicalName, paletteColors, paletteExtension, parsePaletteDocument, type PaletteDocument, type PaletteLogicalName } from './palette-profile.js';
export { paletteRoles } from './generated/color-tokens.js';

export function canonicalPaletteText(document: PaletteDocument): string {
  return JSON.stringify(parsePaletteDocument(document));
}
export function starterPalette(): PaletteDocument {
  const group = (mode: 'light' | 'dark') => ({
    $type: 'color',
    ...Object.fromEntries(roles.map(role => [role, {
      $value: {
        colorSpace: 'srgb',
        components: [1, 3, 5].map(index => Number.parseInt(palettes[mode][role].slice(index, index + 2), 16) / 255),
      },
    }])),
  });
  return parsePaletteDocument({
    $extensions: { [paletteExtension]: { namespace: 'my-palette', name: 'starter', label: 'My palette' } },
    color: { light: group('light'), dark: group('dark') },
  });
}
