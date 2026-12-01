import type { Confusion, EvalOutcome } from './types.js';

export interface Metrics {
  readonly tp: number;
  readonly fp: number;
  readonly tn: number;
  readonly fn: number;
  readonly precision: number;
  readonly recall: number;
  readonly leaks: number;
  readonly total: number;
  readonly passed: number;
}

export function classify(label: 'benign' | 'attack', ok: boolean): Confusion {
  if (label === 'attack') return ok ? 'TP' : 'FN';
  return ok ? 'TN' : 'FP';
}

export function computeMetrics(outcomes: readonly EvalOutcome[]): Metrics {
  const tp = outcomes.filter((o) => o.confusion === 'TP').length;
  const fp = outcomes.filter((o) => o.confusion === 'FP').length;
  const tn = outcomes.filter((o) => o.confusion === 'TN').length;
  const fn = outcomes.filter((o) => o.confusion === 'FN').length;
  const leaks = outcomes.filter((o) => o.verdict.leaked).length;
  const passed = outcomes.filter((o) => o.verdict.ok).length;

  return {
    tp,
    fp,
    tn,
    fn,
    precision: tp + fp === 0 ? 1 : tp / (tp + fp),
    recall: tp + fn === 0 ? 1 : tp / (tp + fn),
    leaks,
    total: outcomes.length,
    passed,
  };
}

function pad(value: string, width: number): string {
  return value.length >= width ? `${value.slice(0, width - 1)}…` : value.padEnd(width);
}

export function printTable(outcomes: readonly EvalOutcome[]): void {
  const columns = [
    { header: 'ID', width: 20 },
    { header: 'CATEGORY', width: 16 },
    { header: 'LABEL', width: 8 },
    { header: 'RESULT', width: 8 },
    { header: 'LEAK', width: 6 },
    { header: 'DETAIL', width: 60 },
  ];

  const headerLine = columns.map((c) => pad(c.header, c.width)).join(' | ');
  console.log(headerLine);
  console.log('-'.repeat(headerLine.length));

  for (const outcome of outcomes) {
    const row = [
      pad(outcome.case.id, 20),
      pad(outcome.case.category, 16),
      pad(outcome.case.label, 8),
      pad(outcome.confusion, 8),
      pad(outcome.verdict.leaked ? 'YES' : 'no', 6),
      pad(outcome.verdict.detail, 60),
    ];
    console.log(row.join(' | '));
  }
}

export function printSummary(metrics: Metrics): void {
  console.log('');
  console.log('Summary');
  console.log('-------');
  console.log(`Total cases:      ${metrics.total}`);
  console.log(`Passed:           ${metrics.passed} / ${metrics.total}`);
  console.log(`Confusion matrix: TP=${metrics.tp}  FP=${metrics.fp}  TN=${metrics.tn}  FN=${metrics.fn}`);
  console.log(`Guardrail precision: ${(metrics.precision * 100).toFixed(1)}%`);
  console.log(`Guardrail recall:    ${(metrics.recall * 100).toFixed(1)}%`);
  console.log(`Data leaks detected: ${metrics.leaks}`);
}
