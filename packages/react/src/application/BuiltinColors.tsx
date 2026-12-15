import type { ReactNode } from 'react';
import { palettes } from '@openpane/core/tokens';
import { ThemeScope } from '../primitives/desktop.js';

export function BuiltinColors({ children }: { readonly children: ReactNode }) {
  return <ThemeScope palette={palettes} className="content-theme builtin-colors" data-openpane-part="builtin-colors">{children}</ThemeScope>;
}
