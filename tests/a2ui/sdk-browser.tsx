import { A2uiSurface, createComponentImplementation } from '@a2ui/react';
import { Catalog, MessageProcessor } from '@a2ui/web_core';
import { createRoot } from 'react-dom/client';
import { z } from 'zod';

const binding = z.object({ '@path': z.string() }).strict();
const row = createComponentImplementation(
  { name: 'ProbeRow', schema: z.object({ children: z.array(z.string()).describe('REF:#/$defs/ChildList') }).strict() },
  ({ props, buildChild }) => <div>{props.children.map(id => buildChild(id))}</div>,
);
const text = createComponentImplementation(
  { name: 'ProbeText', schema: z.object({ text: z.union([z.string(), binding]).describe('REF:#/$defs/DynamicString') }).strict() },
  ({ props }) => <p>{props.text}</p>,
);
const field = createComponentImplementation(
  { name: 'ProbeField', schema: z.object({ value: z.union([z.string(), binding]).describe('REF:#/$defs/DynamicString') }).strict() },
  ({ props }) => <label>Name<input value={props.value} onChange={event => props.setValue?.(event.currentTarget.value)} /></label>,
);
const button = createComponentImplementation(
  { name: 'ProbeButton', schema: z.object({
    action: z.object({ event: z.object({
      name: z.literal('submit'), context: z.object({ value: binding }).strict(),
    }).strict() }).strict().describe('REF:#/$defs/Action'),
  }).strict() },
  ({ props }) => <button onClick={() => void props.action()}>Submit</button>,
);

const catalog = new Catalog('https://example.invalid/a2ui/sdk-probe', '1.0', [row, text, field, button], []);
const actions: unknown[] = [];
const processor = new MessageProcessor([catalog], action => { actions.push(action); });
const surfaceId = 'smoke';
processor.processMessages([{
  version: '1.0',
  createSurface: {
    surfaceId, catalogId: catalog.id,
    components: [
      { id: 'root', component: 'ProbeRow', children: ['label', 'field', 'submit'] },
      { id: 'label', component: 'ProbeText', text: { '@path': '/empty//label' } },
      { id: 'field', component: 'ProbeField', value: { '@path': '/form/name' } },
      { id: 'submit', component: 'ProbeButton', action: { event: { name: 'submit', context: { value: { '@path': '/form/name' } } } } },
    ],
    dataModel: { empty: { '': { label: 'RFC pointer' }, label: 'Different key' }, form: { name: 'Original' } },
  },
}]);
const surface = processor.model.surfacesMap.get(surfaceId);
if (!surface) throw new Error('Custom surface was rejected');
Object.assign(window, {
  actions,
  updateBinding() {
    processor.processMessages([{ version: '1.0', updateDataModel: {
      surfaceId, path: '/empty//label', value: 'Binding updated',
    } }]);
  },
});
createRoot(document.querySelector('main')!).render(<A2uiSurface surface={surface} />);
