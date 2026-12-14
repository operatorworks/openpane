import { IMAGE_FAILURE_KINDS } from './image.js';
export const SERVICE_FAILURE_KINDS = ['forbidden', 'invalid', 'unavailable', 'create-rejected', ...IMAGE_FAILURE_KINDS] as const;
export type ServiceFailureKind = typeof SERVICE_FAILURE_KINDS[number];
export class ServiceError extends Error {
  constructor(readonly kind: ServiceFailureKind, message: string) { super(message); }
}

export class ServiceProtocolError extends Error {}
export class ServiceConnectionLost extends ServiceError {
  constructor(message: string) { super('unavailable', message); }
}
export interface ServiceConnectionOptions {
  readonly requestTimeoutMs?: number;
  readonly onConnectionLost?: (error: ServiceConnectionLost) => void;
}
