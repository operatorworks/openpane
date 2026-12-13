import { paletteExtension, starterPalette } from '@openpane/core/tokens';

export function paletteForTest({ namespace, name, label, colors }) {
  const { color } = starterPalette();
  const group = mode => ({
    ...color[mode],
    ...Object.fromEntries(Object.entries(colors[mode]).map(([role, hex]) => [role, {
      $value: { colorSpace: 'srgb', components: [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16) / 255) },
    }])),
  });
  return {
    $extensions: { [paletteExtension]: { namespace, name, label } },
    color: { light: group('light'), dark: group('dark') },
  };
}
