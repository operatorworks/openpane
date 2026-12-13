import type { ClientCompatibility } from '@openpane/core';
import { SERVICE_WIRE_VERSION, EXTENSION_SDK_VERSION } from '@openpane/core';
import { RECORDED_RUNTIME, CODEX_RUNTIME, CODEX_SDK_RUNTIME, CLAUDE_SDK_RUNTIMES, PI_RUNTIME } from './runtimes.js';
export const RECORDED_CLIENT_COMPATIBILITY: ClientCompatibility = Object.freeze({
  supportedWireVersions: Object.freeze([SERVICE_WIRE_VERSION]),
  supportedExtensionSdkVersions: Object.freeze([EXTENSION_SDK_VERSION]),
  supportedNativeRuntimes: Object.freeze([RECORDED_RUNTIME]), expectedArtifactId: null,
});
export const SOLO_CLIENT_COMPATIBILITY: ClientCompatibility = Object.freeze({
  ...RECORDED_CLIENT_COMPATIBILITY,
  supportedNativeRuntimes: Object.freeze([RECORDED_RUNTIME, CODEX_RUNTIME, CODEX_SDK_RUNTIME, ...Object.values(CLAUDE_SDK_RUNTIMES), PI_RUNTIME]),
});

