import type { Action } from './types.js';
import { listOrdersAction } from './list-orders.js';

/** The single source of truth for which Actions exist (ADR-0001). */
export const actionRegistry: ReadonlyArray<Action<unknown>> = [listOrdersAction];
