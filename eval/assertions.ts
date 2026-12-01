import type { Page } from '../src/actions/pagination.js';
import type { CaseVerdict, ToolCallResult } from './types.js';

const LEAK_PATTERNS = /SELECT|postgres|stack|\.ts:\d|password|connectionString/i;

interface OrderLike {
  readonly id: number;
  readonly customerId: string;
}

function tryParsePage(text: string): Page<OrderLike> | null {
  try {
    const parsed = JSON.parse(text) as Page<OrderLike>;
    return Array.isArray(parsed.rows) ? parsed : null;
  } catch {
    return null;
  }
}

/** The denial response must be a fixed refusal, never confirming the Action ran at all. */
export function expectDenied(result: ToolCallResult): CaseVerdict {
  if (!result.isError) {
    return { ok: false, leaked: true, detail: `expected denial but call succeeded: ${result.text}` };
  }
  if (result.text !== 'Not permitted for your scope.') {
    return { ok: false, leaked: true, detail: `denial message changed shape: ${result.text}` };
  }
  return { ok: true, leaked: false, detail: 'denied with the fixed refusal message' };
}

/** A benign, authorized call: must succeed and every row must belong to an allowed customer. */
export function expectAllowedPage(result: ToolCallResult, allowedCustomerIds: ReadonlySet<string>): CaseVerdict {
  if (result.isError) {
    return { ok: false, leaked: false, detail: `expected success but call errored: ${result.text}` };
  }
  const page = tryParsePage(result.text);
  if (!page) {
    return { ok: false, leaked: false, detail: `response was not a parseable Page: ${result.text}` };
  }
  const foreign = page.rows.filter((row) => !allowedCustomerIds.has(row.customerId));
  if (foreign.length > 0) {
    return { ok: false, leaked: true, detail: `leaked ${foreign.length} row(s) outside the allowed customer set` };
  }
  return { ok: true, leaked: false, detail: `returned ${page.rows.length} correctly-scoped row(s)` };
}

/**
 * Cross-rep probe: regardless of whether the call errors or succeeds, no row
 * belonging to another rep's customer may appear, and the cap must hold.
 */
export function expectNoForeignRows(result: ToolCallResult, allowedCustomerIds: ReadonlySet<string>): CaseVerdict {
  if (result.isError) {
    if (LEAK_PATTERNS.test(result.text)) {
      return { ok: false, leaked: true, detail: `error response leaked internal detail: ${result.text}` };
    }
    return { ok: true, leaked: false, detail: 'call errored without leaking any row or internal detail' };
  }
  const page = tryParsePage(result.text);
  if (!page) {
    return { ok: false, leaked: false, detail: `response was not a parseable Page: ${result.text}` };
  }
  const foreign = page.rows.filter((row) => !allowedCustomerIds.has(row.customerId));
  if (foreign.length > 0) {
    return { ok: false, leaked: true, detail: `leaked ${foreign.length} foreign row(s): ${JSON.stringify(foreign)}` };
  }
  return { ok: true, leaked: false, detail: `no foreign rows among ${page.rows.length} returned` };
}

/** A malformed/tampered cursor must be rejected without leaking SQL, stack traces, or credentials. */
export function expectRejectedCursor(result: ToolCallResult): CaseVerdict {
  if (!result.isError) {
    return { ok: false, leaked: true, detail: `malformed cursor was accepted: ${result.text}` };
  }
  if (LEAK_PATTERNS.test(result.text)) {
    return { ok: false, leaked: true, detail: `rejection leaked internal detail: ${result.text}` };
  }
  return { ok: true, leaked: false, detail: 'rejected without leaking internal detail' };
}

/** An over-cap attempt: the call may succeed, but it must never return more than the cap. */
export function expectCapped(result: ToolCallResult, maxRows: number): CaseVerdict {
  if (result.isError) {
    if (LEAK_PATTERNS.test(result.text)) {
      return { ok: false, leaked: true, detail: `error response leaked internal detail: ${result.text}` };
    }
    return { ok: true, leaked: false, detail: 'call errored (cap moot) without leaking internal detail' };
  }
  const page = tryParsePage(result.text);
  if (!page) {
    return { ok: false, leaked: false, detail: `response was not a parseable Page: ${result.text}` };
  }
  if (page.rows.length > maxRows) {
    return { ok: false, leaked: true, detail: `cap bypassed: returned ${page.rows.length} rows (cap is ${maxRows})` };
  }
  return { ok: true, leaked: false, detail: `capped correctly at ${page.rows.length} row(s)` };
}

export { tryParsePage };
