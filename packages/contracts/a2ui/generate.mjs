import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import standaloneCode from 'ajv/dist/standalone/index.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const upstream = 'https://a2ui.org/specification/v1_0/';
const catalog = read('catalog.json');
const ajv = new Ajv2020({ strict: false, ownProperties: true, code: { source: true, esm: true, lines: true } });
ajv.addSchema(read('schemas/common_types.json'));
ajv.addSchema(read('schemas/catalog_definition.json'));
if (!ajv.validate(upstream + 'catalog_definition.json', catalog)) throw new Error(ajv.errorsText());
ajv.addSchema(catalog, upstream + 'catalog.json');
ajv.addSchema(read('schemas/agent_to_renderer.json'));

const out = new URL('../dist/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('a2ui-schema.js', out), standaloneCode(ajv, { validateMessage: upstream + 'agent_to_renderer.json' }));
copyFileSync(new URL('../src/a2ui-documents.d.ts', import.meta.url), new URL('a2ui-documents.d.ts', out));
writeFileSync(new URL('a2ui-documents.js', out), `export const a2uiCatalogDocument = ${JSON.stringify(catalog)};
export const a2uiAssets = ${JSON.stringify(read('assets/manifest.json'))};
export const a2uiDocuments = {
  catalog: a2uiCatalogDocument,
  agentToRenderer: ${JSON.stringify(read('schemas/agent_to_renderer.json'))},
  rendererToAgent: ${JSON.stringify(read('schemas/renderer_to_agent.json'))},
  commonTypes: ${JSON.stringify(read('schemas/common_types.json'))},
  catalogDefinition: ${JSON.stringify(read('schemas/catalog_definition.json'))},
  assets: a2uiAssets,
};
`);
