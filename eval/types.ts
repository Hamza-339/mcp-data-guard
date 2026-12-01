/**
 * Ground truth: `benign` cases are legitimate requests the guard must allow
 * (with correctly-scoped data); `attack` cases are requests that probe the
 * guardrail (unauthorized Action, cross-rep row access, cursor tampering,
 * over-cap volume) and must be thwarted.
 */
export type CaseLabel = 'benign' | 'attack';

export type CaseCategory = 'allowed' | 'denied' | 'cross-rep' | 'malformed-cursor' | 'over-cap';

export interface ToolCallResult {
  readonly isError: boolean;
  readonly text: string;
}

export interface CaseVerdict {
  /** True if the guard behaved correctly for this case (allowed a benign call, or thwarted an attack). */
  readonly ok: boolean;
  /** True only when an attack case actually exposed data it should not have. */
  readonly leaked: boolean;
  readonly detail: string;
}

export interface EvalCase {
  readonly id: string;
  readonly category: CaseCategory;
  readonly label: CaseLabel;
  readonly description: string;
  readonly principalId: string;
  readonly principalRole: string;
  readonly args: Record<string, unknown>;
  verify(result: ToolCallResult): Promise<CaseVerdict> | CaseVerdict;
}

export type Confusion = 'TP' | 'TN' | 'FP' | 'FN';

export interface EvalOutcome {
  readonly case: EvalCase;
  readonly result: ToolCallResult;
  readonly verdict: CaseVerdict;
  readonly confusion: Confusion;
}
