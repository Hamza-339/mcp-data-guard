/**
 * #7: every collection Action enforces this hard per-call row cap — there is
 * no parameter that raises it. A capped page always signals truncation
 * explicitly, alongside an opaque cursor, so the AI client never mistakes a
 * partial page for the complete result.
 */
export const MAX_ROWS_PER_PAGE = 100;

export interface Page<Row> {
  readonly rows: Row[];
  readonly nextCursor: string | null;
  readonly truncated: boolean;
}

/** Opaque to callers: just the last row's id, base64-encoded. */
export function encodeCursor(lastId: number): string {
  return Buffer.from(String(lastId), 'utf8').toString('base64');
}

export function decodeCursor(cursor: string): number {
  const id = Number(Buffer.from(cursor, 'base64').toString('utf8'));
  if (!Number.isInteger(id) || id < 0) {
    throw new Error('Invalid pagination cursor.');
  }
  return id;
}
