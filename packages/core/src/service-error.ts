import type { ImageFailureKind } from './image.js';
export type ServiceFailureKind = 'forbidden' | 'invalid' | 'unavailable' | 'create-rejected' | ImageFailureKind;
export class ServiceError extends Error {
  constructor(readonly kind: ServiceFailureKind, message: string) { super(message); }
}
