// Keep qualified bundle inputs and the shell archive's required resources together.
export const shellBundledDependencies = Object.freeze({
  '@noble/curves': { version: '2.0.1', licenseFile: 'noble-curves-LICENSE' },
  '@noble/hashes': { version: '2.0.1', licenseFile: 'noble-hashes-LICENSE' },
  acorn: { version: '8.19.0', licenseFile: 'acorn-LICENSE' },
  postcss: { version: '8.5.33', licenseFile: 'postcss-LICENSE' },
  'postcss-value-parser': { version: '4.2.0', licenseFile: 'postcss-value-parser-LICENSE' },
  nanoid: { version: '3.3.20', licenseFile: 'nanoid-LICENSE' },
  picocolors: { version: '1.1.1', licenseFile: 'picocolors-LICENSE' },
  'pako': { version: '2.1.0', licenseFile: 'pako-LICENSE', sourceLicense: 'LICENSE' },
  'buffer': { version: '6.0.3', licenseFile: 'buffer-LICENSE', sourceLicense: 'LICENSE' },
  'base64-js': { version: '1.5.1', licenseFile: 'base64-js-LICENSE', sourceLicense: 'LICENSE' },
  'ieee754': { version: '1.2.1', licenseFile: 'ieee754-LICENSE', sourceLicense: 'LICENSE' },
  'pngjs': { version: '7.0.0', licenseFile: 'pngjs-LICENSE', sourceLicense: 'LICENSE' },
  'postcss-selector-parser': { version: '7.1.8', licenseFile: 'postcss-selector-parser-LICENSE', sourceLicense: 'LICENSE-MIT' },
  'util-deprecate': { version: '1.0.2', licenseFile: 'util-deprecate-LICENSE', sourceLicense: 'LICENSE' },
});

export const shellNativeFiles = Object.freeze([
  'native/Cargo.toml',
  'native/Cargo.lock',
  'native/LICENSE',
  'native/README.md',
  'native/src/lib.rs',
  'native/src/ui_delivery.rs',
  'native/src/chat_window_records.rs',
  'native/src/chat_window_storage.rs',
  'native/src/chat_windows.rs',
  'native/src/chat_windows/intents.rs',
  'native/src/chat_windows/types.rs',
  'native/src/chat_windows/ui.rs',
]);

export const shellPackageResources = Object.freeze([
  'THIRD_PARTY_NOTICES.md',
  'licenses/pngjs-browser-NOTICES',
  'licenses/pako-zlib-NOTICE',
  ...Object.values(shellBundledDependencies).map(({ licenseFile }) => `licenses/${licenseFile}`),
  ...shellNativeFiles,
]);
