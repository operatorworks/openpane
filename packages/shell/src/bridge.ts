import { parseScope } from '@openpane/core';
import type { UiProfileIdentity } from '@openpane/core';
import { boundedText, count, identifier, record, utf8Bytes } from '@openpane/core/decode';
import type { CapabilityResult, NativeBridgeV1, WindowRequest } from './contracts.js';

export const BRIDGE_LIMITS = Object.freeze({ title: 128, body: 4096, share: 16_384, keychainBytes: 16_384 });
/** Closed non-provider slots. Native implementations bind these to their own
 * service/account namespace; callers never choose a keychain service. */
export const APP_KEYCHAIN_SLOTS = Object.freeze(['shell.preferences'] as const);
export function validateKeychainSlot(value: unknown): typeof APP_KEYCHAIN_SLOTS[number] {
  if (value !== 'shell.preferences') throw new Error('Forbidden keychain slot');
  return value;
}
export function validateKeychainWrite(slot: unknown, value: unknown): { readonly slot: string; readonly value: string | null } {
  const safe = validateKeychainSlot(slot);
  if (value !== null && (typeof value !== 'string' || utf8Bytes(value) > BRIDGE_LIMITS.keychainBytes)) throw new Error('Invalid keychain value');
  return { slot: safe, value };
}
export function validateNotification(value: unknown): { readonly title: string; readonly body: string } {
  const input = record(value, ['title', 'body']);
  return { title: boundedText(input.title, BRIDGE_LIMITS.title), body: boundedText(input.body, BRIDGE_LIMITS.body) };
}
export function validateShare(value: unknown): { readonly text: string } {
  const input = record(value, ['text']);
  return { text: boundedText(input.text, BRIDGE_LIMITS.share) };
}
export function validateWindowRequest(value: unknown, configuredProfile: UiProfileIdentity): WindowRequest {
  const input = record(value, ['profile', 'scope', 'transitionId', 'geometry', 'policy']);
  const rawProfile = record(input.profile, ['installationId', 'profileId']);
  const profile = { installationId: identifier(rawProfile.installationId, 200), profileId: identifier(rawProfile.profileId, 200) };
  if (profile.installationId !== configuredProfile.installationId || profile.profileId !== configuredProfile.profileId) throw new Error('Foreign window profile');
  const geometry = record(input.geometry, ['width', 'height']), policy = record(input.policy, ['titlebar', 'resizable']);
  const width = count(geometry.width), height = count(geometry.height);
  if (width < 240 || width > 4096 || height < 200 || height > 4096 || policy.titlebar !== 'native' || typeof policy.resizable !== 'boolean') throw new Error('Invalid window policy');
  return { profile, scope: parseScope(input.scope), transitionId: identifier(input.transitionId, 200), geometry: { width, height }, policy: { titlebar: 'native', resizable: policy.resizable } };
}
function unsupported<T>(): Promise<CapabilityResult<T>> { return Promise.resolve({ kind: 'unsupported', reason: 'Native capability is unavailable in the browser' }); }
export function browserBridge(): NativeBridgeV1 {
  return Object.freeze({ version: 1, capabilities: Object.freeze([]), keychain: Object.freeze({ read: unsupported<string | null>, write: unsupported<null> }), notify: unsupported<null>, share: unsupported<null>, openWindow: unsupported<{ readonly windowId: string; readonly transitionId: string }> });
}
