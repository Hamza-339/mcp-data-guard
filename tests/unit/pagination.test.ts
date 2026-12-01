import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor } from '../../src/actions/pagination.js';

describe('decodeCursor', () => {
  it('round-trips a value encoded by encodeCursor', () => {
    expect(decodeCursor(encodeCursor(42))).toBe(42);
  });

  it('rejects an empty string cursor instead of treating it as "start over"', () => {
    // Number('') is 0, not NaN — decodeCursor must not fall for that.
    expect(() => decodeCursor('')).toThrow(/Invalid pagination cursor/);
  });

  it('rejects a cursor that decodes to a blank/whitespace-only string', () => {
    expect(() => decodeCursor(Buffer.from('   ', 'utf8').toString('base64'))).toThrow(/Invalid pagination cursor/);
  });

  it('rejects a cursor that decodes to non-numeric content', () => {
    expect(() => decodeCursor(Buffer.from('abc123', 'utf8').toString('base64'))).toThrow(/Invalid pagination cursor/);
  });

  it('rejects a cursor that decodes to a negative number', () => {
    expect(() => decodeCursor(Buffer.from('-5', 'utf8').toString('base64'))).toThrow(/Invalid pagination cursor/);
  });

  it('rejects content that is not valid base64 at all', () => {
    expect(() => decodeCursor('not-a-real-cursor')).toThrow(/Invalid pagination cursor/);
  });
});
