// Conditional Lit imports stay external to the JS bundle and ship in npm's
// bundled dependency closure. Keep version qualification and archive inspection together.
export const reactBundledDependencies = Object.freeze({ lit: '3.3.3', 'lit-element': '4.2.2', 'lit-html': '3.3.3',
  '@lit/reactive-element': '2.1.2', '@lit-labs/ssr-dom-shim': '1.6.0', '@types/trusted-types': '2.0.7' });
