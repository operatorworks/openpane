// Keep qualified bundle inputs and the shell archive's required resources together.
export const shellBundledDependencies = Object.freeze({
  '@noble/curves': { version: '2.0.1', licenseFile: 'noble-curves-LICENSE' },
  '@noble/hashes': { version: '2.0.1', licenseFile: 'noble-hashes-LICENSE' },
  acorn: { version: '8.19.0', licenseFile: 'acorn-LICENSE' },
  postcss: { version: '8.5.33', licenseFile: 'postcss-LICENSE' },
  'postcss-value-parser': { version: '4.2.0', licenseFile: 'postcss-value-parser-LICENSE' },
  nanoid: { version: '3.3.20', licenseFile: 'nanoid-LICENSE' },
  picocolors: { version: '1.1.1', licenseFile: 'picocolors-LICENSE' },
});

export const shellNativeFiles = Object.freeze([
  'native/Cargo.toml',
  'native/Cargo.lock',
  'native/LICENSE',
  'native/README.md',
  'native/src/lib.rs',
  'native/src/chat_window_records.rs',
  'native/src/chat_window_storage.rs',
  'native/src/chat_windows.rs',
  'native/src/chat_windows/intents.rs',
  'native/src/chat_windows/types.rs',
  'native/src/chat_windows/ui.rs',
]);

export const shellPackageResources = Object.freeze([
  'THIRD_PARTY_NOTICES.md',
  ...Object.values(shellBundledDependencies).map(({ licenseFile }) => `licenses/${licenseFile}`),
  ...shellNativeFiles,
]);
