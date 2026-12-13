import { ServiceError } from '@openpane/core';
export class ServiceProtocolError extends Error {}
export class ServiceConnectionLost extends ServiceError {
  constructor(message: string) { super('unavailable', message); }
}
export interface ServiceConnectionOptions {
  readonly requestTimeoutMs?: number;
  readonly onConnectionLost?: (error: ServiceConnectionLost) => void;
}
