import { build as esbuild } from 'esbuild';
import { desktopSourceModules } from './desktop-source-modules.mjs';
// Instrumented browser fixtures use one implementation graph, even when some
// imports enter through the public package and others inspect a source module.
export function build(options) {
  return esbuild({ jsx: 'automatic', ...options, loader: { '.png': 'dataurl', ...options.loader }, plugins: [...(options.plugins ?? []), desktopSourceModules] });
}
