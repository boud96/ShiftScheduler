import type { RuleId, Sink } from './types';

// What the rules of a person hand to the sink. Call each of these only when there is a sink: the
// generator evaluates with none, and then no finding, array or text is to be built.

/** Hands a finding at the red level to the sink. */
export function reportMust(
  sink: Sink,
  rule: RuleId,
  person: number | null,
  days: number[],
  message: string,
  penalty: number,
): void {
  sink({ rule, severity: 'must', person, days, message, penalty });
}

/** Hands a warning to the sink. */
export function reportWarning(
  sink: Sink,
  rule: RuleId,
  person: number | null,
  days: number[],
  message: string,
  penalty: number,
): void {
  sink({ rule, severity: 'warning', person, days, message, penalty });
}

/** The indices from `from` to `to`, both included. */
export function span(from: number, to: number): number[] {
  const found: number[] = [];
  for (let i = from; i <= to; i++) found.push(i);
  return found;
}
