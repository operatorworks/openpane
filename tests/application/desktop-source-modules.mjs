import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
const manifest = JSON.parse(readFileSync(new URL('../../packages/react/package.json', import.meta.url), 'utf8'));
export const desktopSourceModules = {
  name: 'one-react-source-graph',
  setup(builder) {
    builder.onResolve({ filter: /^@openpane\/react(?:\/|$)/ }, args => {
      const key = args.path === '@openpane/react' ? '.' : '.' + args.path.slice('@openpane/react'.length);
      const entry = manifest.exports[key];
      if (!entry) throw new Error(`Unknown React fixture entry: ${args.path}`);
      if (typeof entry === 'string') {
        if (key !== './styles.css') throw new Error(`Unsupported React fixture resource: ${key}`);
        return { path: `${root}packages/react/src/shell/styles.css` };
      }
      const base = `${root}packages/react/src/${entry.import.slice('./dist/'.length, -3)}`;
      const path = [base + '.ts', base + '.tsx'].find(path => existsSync(path));
      if (!path) throw new Error(`React fixture source is missing: ${key}`);
      return { path };
    });
  },
};
