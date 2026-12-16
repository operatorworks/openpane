import postcss from 'postcss';
import valueParser from 'postcss-value-parser';
import { sourceText } from './executable.js';

/** PostCSS accepts bad-string tokens that browsers terminate at a newline.
 * Check the original source, including selectors and unknown at-rules. */
function validateStringTokens(text: string): string {
  let normalized = text;
  if (text.includes('\0')) throw new Error('Invalid shell CSS character');
  let quote = '', comment = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (comment) {
      if (char === '*' && text[index + 1] === '/') { comment = false; index++; }
    } else if (quote) {
      if (char === '\n' || char === '\r' || char === '\f') throw new Error('Newline in shell CSS string');
      if (char === '\\') {
        // CSS string continuations consume CRLF as a single newline.
        index++;
        if (text[index] === '\r' && text[index + 1] === '\n') index++;
      } else if (char === quote) quote = '';
    } else if (char === '/' && text[index + 1] === '*') {
      comment = true; index++;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '\\') throw new Error('Escaped shell CSS token');
    else if (/[a-zA-Z0-9_\u0080-\uffff-]/.test(char!)) {
      const start = index;
      while (index + 1 < text.length && /[a-zA-Z0-9_\u0080-\uffff-]/.test(text[index + 1]!)) index++;
      if (!['url', 'src'].includes(text.slice(start, index + 1).toLowerCase()) || text[index + 1] !== '(') continue;
      // The value parser special-cases lowercase url tokens. CSS function names
      // are case insensitive; normalize only names outside strings/comments.
      if (text.slice(start, index + 1).toLowerCase() === 'url') normalized = normalized.slice(0, start) + 'url' + normalized.slice(index + 1);
      // An unquoted CSS url-token includes apparent comment delimiters. Consume
      // the whole argument before the outer scanner can enter comment mode.
      index += 2;
      while (index < text.length && /[\t\n\f\r ]/.test(text[index]!)) index++;
      const argumentStart = index, argumentQuote = text[index];
      if (argumentQuote === '"' || argumentQuote === "'") {
        index++;
        while (index < text.length && text[index] !== argumentQuote) {
          if (/[\n\r\f]/.test(text[index]!)) throw new Error('Newline in shell CSS string');
          if (text[index] === '\\') throw new Error('Escaped shell CSS URL');
          index++;
        }
        if (index === text.length) throw new Error('Unclosed shell CSS URL');
        index++;
      } else {
        while (index < text.length && !/[\t\n\f\r )]/.test(text[index]!)) index++;
        // Token safety only; reference() below validates the resource grammar
        // when a declaration or at-rule can actually fetch inventory bytes.
        if (!/^[a-zA-Z0-9._/?#=-]+$/.test(text.slice(argumentStart, index))) throw new Error('Invalid shell CSS URL');
      }
      while (index < text.length && /[\t\n\f\r ]/.test(text[index]!)) index++;
      if (text[index] !== ')' || text.slice(argumentStart, index).includes('/*')) throw new Error('Invalid shell CSS URL');
    }
  }
  if (quote || comment) throw new Error('Unclosed shell CSS token');
  return normalized;
}

/** Stylesheets may only fetch declared assets relative to their own directory.
 * Escaped identifiers and URLs are refused rather than interpreted differently
 * by the verifier and the browser. */
export function validateStylesheetAssets(bytes: Uint8Array, path: string, assets: ReadonlySet<string>): void {
  const reference = (value: string): void => {
    // Query and fragment select the same declared bytes, never another inventory path.
    const match = /^([a-zA-Z0-9._/-]+)(?:\?[a-zA-Z0-9._=-]+)?(?:#[a-zA-Z0-9._-]+)?$/.exec(value);
    if (!match || value.startsWith('/')) throw new Error('Unsafe shell CSS reference');
    const resourcePath = match[1]!;
    if (['.', '..'].includes(resourcePath.split('/').at(-1)!)) throw new Error('Directory shell CSS reference');
    const parts = path.split('/').slice(0, -1);
    for (const part of resourcePath.split('/')) {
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
      if (['url', 'src'].includes(node.value.toLowerCase())) {
        if (node.nodes.some(item => item.type === 'comment')) throw new Error('Invalid shell CSS URL');
        const args = node.nodes.filter(item => item.type !== 'space');
        if (args.length !== 1 || args[0]?.type !== 'string' && args[0]?.type !== 'word') throw new Error('Invalid shell CSS URL');
        reference(args[0].value);
        return false;
      }
      if (['image-set', '-webkit-image-set'].includes(node.value.toLowerCase())) {
        // Only literal image references and type descriptors are supported.
        // Substitutions can turn a string from a custom property into a URL.
        valueParser.walk(node.nodes, item => {
          if (item.type === 'function' && !['url', 'src', 'type'].includes(item.value.toLowerCase())) throw new Error('Nonliteral shell CSS image');
        });
        for (const item of node.nodes) if (item.type === 'string') reference(item.value);
      }
    });
    return parsed.nodes.filter(node => node.type !== 'space' && node.type !== 'comment');
  };
  const text = sourceText(bytes);
  const normalized = validateStringTokens(text);
  const css = postcss.parse(normalized, { from: undefined });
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
