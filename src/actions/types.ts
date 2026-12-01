import type { z } from 'zod';
import type { QueryExecutor } from '../db/pool.js';

/**
 * ADR-0001: the curated set of Actions is the entire allow-list. Each Action
 * owns its own parameterized query; there is no generic/raw-SQL entry point.
 */
export interface Action<Input> {
  readonly name: string;
  readonly inputSchema: z.ZodType<Input>;
  run(db: QueryExecutor, input: Input): Promise<unknown>;
}
