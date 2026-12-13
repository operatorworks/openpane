import { A2UI_CATALOG_ID } from '@openpane/contracts/a2ui';

export const scope = { hostId: 'host', conversationId: 'chat' };
export const create = (surfaceId = 'survey', label = 'First') => ({
  version: '1.0', createSurface: { surfaceId, catalogId: A2UI_CATALOG_ID, components: [
    { id: 'root', component: 'Column', children: ['title', 'field', 'submit'] },
    { id: 'title', component: 'Text', text: { '@path': '/title' } },
    { id: 'field', component: 'TextField', label: 'Name', value: { '@path': '/form/name' } },
    { id: 'submit', component: 'Button', label: 'Submit', disabled: { '@path': '/disabled' },
      action: { event: { name: 'submit', context: { value: { '@path': '/form/name' } } } } },
  ], dataModel: { title: label, disabled: false, form: { name: 'Original' } } },
});
export const update = (surfaceId = 'survey', path = '/title', value = 'Updated') => ({
  version: '1.0', updateDataModel: { surfaceId, path, value },
});
export const activity = (surfaceId, operation = create(surfaceId)) => ({
  type: 'ACTIVITY_SNAPSHOT', activityType: 'a2ui-surface', replace: true,
  messageId: 'a2ui:fixture:' + surfaceId, content: { a2ui_operations: [operation] },
});
export const publication = ({ surfaceId = 'survey', revision = 1, sequence = 1, position = sequence, operation, target = scope } = {}) => ({
  scope: target, surfaceId, publicationId: 'pub-' + sequence, sequence, position, revision, publishedAtMs: sequence,
  digest: 'a'.repeat(64), event: activity(surfaceId, operation),
});
