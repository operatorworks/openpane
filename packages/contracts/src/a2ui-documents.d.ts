interface Composition {
  readonly allowedChildren?: readonly string[];
  readonly allowedParents?: readonly string[];
}
interface Pattern { readonly pattern: string }
interface BindingDefinition { readonly properties: { readonly '@path': Pattern } }

export const a2uiCatalogDocument: {
  readonly components: Readonly<Record<string, Composition>> & {
    readonly List: Composition & { readonly allowedChildren: readonly string[] };
    readonly ListItem: Composition & { readonly allowedParents: readonly string[] };
  };
  readonly $defs: {
    readonly identifier: Pattern;
    readonly label: Pattern;
    readonly childList: { readonly maxItems: number };
    readonly binding: BindingDefinition;
    readonly field: BindingDefinition;
  };
};
export const a2uiAssets: {
  readonly 'openpane-mark': { readonly file: string; readonly width: number; readonly height: number };
};
export const a2uiDocuments: Readonly<Record<string, unknown>>;
