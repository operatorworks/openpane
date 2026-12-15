import postcss from 'postcss';
import valueParser from 'postcss-value-parser';
import { sourceText } from './executable.js';

/** Stylesheets may only fetch declared assets relative to their own directory.
 * Escaped identifiers and URLs are refused rather than interpreted differently
 * by the verifier and the browser. */
export function validateStylesheetAssets(bytes: Uint8Array, path: string, assets: ReadonlySet<string>): void {
  const reference = (value: string): void => {
    if (!value || !/^[a-zA-Z0-9._/-]+$/.test(value) || value.startsWith('/')) throw new Error('Unsafe shell CSS reference');
    const parts = path.split('/').slice(0, -1);
    for (const part of value.split('/')) {
      if (part === '..') {
        if (!parts.length) throw new Error('Shell CSS reference escapes root');
        parts.pop();
      } else if (part !== '.') {
        if (!part) throw new Error('Unsafe shell CSS reference');
        parts.push(part);
      }
    }
    if (!assets.has(parts.join('/'))) throw new Error('Undeclared shell CSS asset');
  };
  const values = (text: string): valueParser.Node[] => {
    const parsed = valueParser(text);
    parsed.walk(node => {
      if ('unclosed' in node && node.unclosed) throw new Error('Unclosed shell CSS value');
      if (node.type === 'word' && node.value.includes('\\')) throw new Error('Escaped shell CSS identifier');
      if (node.type !== 'function') return;
      if (node.value.includes('\\')) throw new Error('Escaped shell CSS function');
      if (node.value.toLowerCase() === 'url') {
        const args = node.nodes.filter(item => item.type !== 'space' && item.type !== 'comment');
        if (args.length !== 1 || args[0]?.type !== 'string' && args[0]?.type !== 'word') throw new Error('Invalid shell CSS URL');
        reference(args[0].value);
        return false;
      }
      if (['image-set', '-webkit-image-set'].includes(node.value.toLowerCase())) {
        for (const item of node.nodes) if (item.type === 'string') reference(item.value);
      }
    });
    return parsed.nodes.filter(node => node.type !== 'space' && node.type !== 'comment');
  };
  const css = postcss.parse(sourceText(bytes), { from: undefined });
  css.walkDecls(declaration => { values(declaration.value); });
  css.walkAtRules(rule => {
    if (rule.name.includes('\\') || rule.params.includes('\\')) throw new Error('Escaped shell CSS at-rule');
    const nodes = values(rule.params);
    if (rule.name.toLowerCase() !== 'import') return;
    const target = nodes[0];
    if (target?.type === 'string') reference(target.value);
    else if (target?.type !== 'function' || target.value.toLowerCase() !== 'url') throw new Error('Invalid shell CSS import');
  });
}
