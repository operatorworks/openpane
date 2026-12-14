import { build } from 'esbuild';

export function buildReactStyles(directory) {
  return build({ absWorkingDir: directory, entryPoints: ['src/styles.css'], bundle: true, outfile: 'dist/styles.css', logLevel: 'warning' });
}
