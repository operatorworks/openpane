// Strict NodeNext declaration consumer, including Web Core's legacy type entry.
import { A2uiSurface, createComponentImplementation } from '@a2ui/react';
import { Catalog, DataModel, MessageProcessor } from '@a2ui/web_core';
import { A2uiRpcError, type A2uiError } from '@a2ui/web_core/errors';
import type { AnyComponentNode } from '@a2ui/web_core/types/types';

export const sdk = { A2uiSurface, createComponentImplementation, Catalog, DataModel, MessageProcessor };
export const rpcError: A2uiError = new A2uiRpcError('consumer', 'UNKNOWN_ERROR', 'call-1');
export type LegacyComponent = AnyComponentNode;
