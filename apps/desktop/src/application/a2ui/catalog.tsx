import { createComponentImplementation } from '@a2ui/react';
import { Catalog } from '@a2ui/web_core';
import { A2UI_CATALOG_ID, A2UI_IDENTIFIER_PATTERN, a2uiAssets, a2uiCatalogDocument, a2uiLimits } from '@openpane/contracts/a2ui';
import { Button, Surface, Text, TextField } from '@openpane/ui-primitives/desktop';
import { z } from 'zod';
import { createContext, useContext } from 'react';

const { $defs: definitions, components } = a2uiCatalogDocument;
const identifier = z.string().regex(A2UI_IDENTIFIER_PATTERN);
const children = z.array(identifier).max(a2uiLimits.components).describe('REF:#/$defs/ChildList');
const child = identifier.describe('REF:#/$defs/ComponentId');
const label = z.string().regex(new RegExp(definitions.label.pattern, 'u'));
const pointer = new RegExp(definitions.binding.properties['@path'].pattern, 'u');
const binding = z.object({ '@path': z.string().regex(pointer) }).strict();
const field = z.object({ '@path': z.string().regex(new RegExp(definitions.field.properties['@path'].pattern, 'u')) }).strict();
// These SDK markers enable binding, child-link and action handling. The Zod schemas enforce our narrower catalog.
// The SDK recognizes dynamic properties through a union. The never branch keeps the field binding-only.
const writableString = z.union([z.never(), field]).describe('REF:#/$defs/DynamicString');
const stringValue = z.union([z.string(), binding]).describe('REF:#/$defs/DynamicString');
const booleanValue = z.union([z.boolean(), binding]).describe('REF:#/$defs/DynamicBoolean');
const action = z.object({ event: z.discriminatedUnion('name', [
  z.object({ name: z.literal('submit'), context: z.object({ value: field }).strict() }).strict(),
  z.object({ name: z.literal('select'), context: z.object({ itemId: identifier }).strict() }).strict(),
]) }).strict().describe('REF:#/$defs/Action');
export const SurfaceControls = createContext<(id: string) => boolean>(() => false);

const column = createComponentImplementation({ name: 'Column', schema: z.object({ children }).strict() },
  ({ props, buildChild }) => <div className="a2ui-column">{props.children.map(id => buildChild(id))}</div>);
const row = createComponentImplementation({ name: 'Row', schema: z.object({ children }).strict() },
  ({ props, buildChild }) => <div className="a2ui-row">{props.children.map(id => buildChild(id))}</div>);
const text = createComponentImplementation({ name: 'Text', schema: z.object({ text: stringValue, variant: z.enum(['body', 'heading', 'muted']).optional() }).strict() },
  ({ props }) => <Text as={props.variant === 'heading' ? 'h3' : 'p'} variant={props.variant === 'heading' ? 'title' : props.variant ?? 'body'}>{props.text}</Text>);
const panel = createComponentImplementation({ name: 'Panel', schema: z.object({ child }).strict() },
  ({ props, buildChild }) => <Surface>{buildChild(props.child)}</Surface>);
const card = createComponentImplementation({ name: 'Card', schema: z.object({ title: label, child }).strict() },
  ({ props, buildChild }) => <Surface><Text variant="title" as="h3">{props.title}</Text>{buildChild(props.child)}</Surface>);
const list = createComponentImplementation({ name: 'List', allowedChildren: [...components.List.allowedChildren], schema: z.object({ children }).strict() },
  ({ props, buildChild }) => <ul>{props.children.map(id => <li key={id}>{buildChild(id)}</li>)}</ul>);
const listItem = createComponentImplementation({ name: 'ListItem', allowedParents: [...components.ListItem.allowedParents], schema: z.object({ child }).strict() },
  ({ props, buildChild }) => buildChild(props.child));
const textField = createComponentImplementation({ name: 'TextField',
  schema: z.object({ label, value: writableString, placeholder: z.string().optional() }).strict(),
}, function Field({ props, context }) {
  const enabled = useContext(SurfaceControls);
  return <TextField label={props.label} placeholder={props.placeholder} readOnly={!enabled(context.componentModel.id)} value={typeof props.value === 'string' ? props.value : ''} maxLength={a2uiLimits.text}
  data-a2ui-control={context.componentModel.id} onChange={event => {
    if (new TextEncoder().encode(event.currentTarget.value).length <= a2uiLimits.text) props.setValue?.(event.currentTarget.value);
  }} />;
});
const button = createComponentImplementation({ name: 'Button',
  schema: z.object({ label, action, disabled: booleanValue.optional(), tone: z.enum(['primary', 'secondary']).optional() }).strict(),
}, function ActionButton({ props, context }) {
  const enabled = useContext(SurfaceControls);
  return <Button tone={props.tone ?? 'primary'} disabled={!enabled(context.componentModel.id) || props.disabled === true}
    data-a2ui-control={context.componentModel.id} onClick={() => void props.action()}>{props.label}</Button>;
});
const mark = a2uiAssets['openpane-mark'];
const image = createComponentImplementation({ name: 'Image', schema: z.object({ assetId: z.literal('openpane-mark'), alt: z.string() }).strict() },
  ({ props }) => <img alt={props.alt} src={new URL('../../../../../packages/contracts/a2ui/assets/openpane-mark.png?no-inline', import.meta.url).href} width={mark.width} height={mark.height} />);

export const a2uiCatalog = new Catalog(A2UI_CATALOG_ID, '1.0', [
  column, row, text, panel, card, list, listItem, textField, button, image,
], []);
