import type { ReactNode } from 'react';
import { palettes } from '@openpane/core/tokens';
import { ThemeScope } from '@openpane/ui-primitives/desktop';

export function BuiltinColors({ children }: { readonly children: ReactNode }) {
  return <ThemeScope palette={palettes} className="content-theme builtin-colors">{children}</ThemeScope>;
}
