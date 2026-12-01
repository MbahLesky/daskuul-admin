import {
  add,
  div,
  formatDecimal,
  makeRational,
  mul,
  roundToScaledInt,
  toRational,
  type NumericInput,
  type Rational,
} from './rational';

export type EngineAssessmentType = 'quiz' | 'test' | 'exam';

export type Remark = 'Fail' | 'Fair' | 'Good' | 'Very Good' | 'Excellent';

export interface AssessmentScoreInput {
  readonly type: EngineAssessmentType;
  readonly score: NumericInput | null;
  readonly absent?: boolean;
}

export interface SubjectGradeInput {
  readonly subjectId?: string;
  readonly mark: NumericInput | null;
  readonly coefficient: NumericInput;
}

export interface RankedAverageInput {
  readonly studentId: string;
  readonly average: NumericInput | null;
}

const DEFAULT_COUNTED_TYPES: readonly EngineAssessmentType[] = ['test', 'exam'];

function meanRationals(values: readonly (NumericInput | null)[]): Rational | null {
  let sum: Rational = { num: 0n, den: 1n };
  let count = 0n;

  for (const item of values) {
    if (item === null) {
      continue;
    }
    sum = add(sum, toRational(item));
    count += 1n;
  }

  if (count === 0n) {
    return null;
  }
  return div(sum, makeRational(count, 1n));
}

/**
 * Average of counted-type scores in the sequence (types in settings.countedTypes).
 * Absent and null scores are skipped. Zero (0) with absent=false IS counted.
 * Returns null if no counted scores exist.
 */
export function subjectMark(
  assessments: readonly AssessmentScoreInput[],
  countedTypes: readonly EngineAssessmentType[] = DEFAULT_COUNTED_TYPES
): Rational | null {
  const allowed = new Set<EngineAssessmentType>(countedTypes);
  const validScores: NumericInput[] = [];

  for (const assessment of assessments) {
    if (!allowed.has(assessment.type)) {
      continue;
    }
    if (assessment.absent === true || assessment.score === null) {
      continue;
    }
    validScores.push(assessment.score);
  }

  return meanRationals(validScores);
}

/**
 * Composite subject mark: equal-weight average of components that have a non-null mark.
 * Returns null if no component has a mark.
 */
export function compositeSubjectMark(
  componentMarks: readonly (NumericInput | null)[]
): Rational | null {
  return meanRationals(componentMarks);
}

/**
 * Weighted subject score: mark x coefficient (exact rational), or null if mark is null.
 */
export function weightedMark(
  mark: NumericInput | null,
  coefficient: NumericInput
): Rational | null {
  if (mark === null) {
    return null;
  }
  return mul(toRational(mark), toRational(coefficient));
}

/**
 * Weighted student average: sum(mark x coefficient) / sum(coefficient)
 * across subjects that have a non-null mark. Returns null if none.
 */
export function studentAverage(subjects: readonly SubjectGradeInput[]): Rational | null {
  let weightedSum: Rational = { num: 0n, den: 1n };
  let coefficientSum: Rational = { num: 0n, den: 1n };

  for (const subject of subjects) {
    if (subject.mark === null) {
      continue;
    }
    const coef = toRational(subject.coefficient);
    if (coef.num <= 0n) {
      throw new RangeError('Subject coefficient must be greater than zero.');
    }
    weightedSum = add(weightedSum, mul(toRational(subject.mark), coef));
    coefficientSum = add(coefficientSum, coef);
  }

  if (coefficientSum.num === 0n) {
    return null;
  }
  return div(weightedSum, coefficientSum);
}

/**
 * Mean of non-null sequence averages; null if none.
 */
export function termAverage(
  sequenceAverages: readonly (NumericInput | null)[]
): Rational | null {
  return meanRationals(sequenceAverages);
}

/**
 * Mean of non-null term averages; null if none.
 */
export function annualAverage(
  termAverages: readonly (NumericInput | null)[]
): Rational | null {
  return meanRationals(termAverages);
}

/**
 * Mean of non-null student averages in a class; null if none.
 */
export function classAverage(
  studentAverages: readonly (NumericInput | null)[]
): Rational | null {
  return meanRationals(studentAverages);
}

/**
 * Standard competition ranking (1, 1, 3) on averages rounded half-up to 2 decimals.
 * Null averages are not ranked (return null at their index).
 */
export function rank(averages: readonly (NumericInput | null)[]): (number | null)[] {
  const indexed = averages
    .map((avg, index) => ({
      index,
      cents: avg === null ? null : roundToScaledInt(avg, 2),
    }))
    .filter((entry): entry is { index: number; cents: bigint } => entry.cents !== null);

  indexed.sort((a, b) => {
    if (a.cents > b.cents) return -1;
    if (a.cents < b.cents) return 1;
    return a.index - b.index;
  });

  const ranks: (number | null)[] = new Array<number | null>(averages.length).fill(null);

  let currentRank = 0;
  let previousCents: bigint | null = null;

  for (let pos = 0; pos < indexed.length; pos += 1) {
    const entry = indexed[pos];
    if (!entry) {
      continue;
    }
    if (previousCents === null || entry.cents !== previousCents) {
      currentRank = pos + 1;
      previousCents = entry.cents;
    }
    ranks[entry.index] = currentRank;
  }

  return ranks;
}

/**
 * Standard competition ranking keyed by studentId.
 */
export function rankByStudent(
  entries: readonly RankedAverageInput[]
): Map<string, number | null> {
  const computed = rank(entries.map((e) => e.average));
  const result = new Map<string, number | null>();
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (entry) {
      result.set(entry.studentId, computed[i] ?? null);
    }
  }
  return result;
}

/**
 * Academic remark evaluated on the 2-decimal half-up rounded average:
 *   < 10.00      -> Fail
 *   10.00..11.99 -> Fair
 *   12.00..13.99 -> Good
 *   14.00..15.99 -> Very Good
 *   >= 16.00     -> Excellent
 *   null         -> null
 */
export function remark(avg: NumericInput | null): Remark | null {
  if (avg === null) {
    return null;
  }
  const cents = roundToScaledInt(avg, 2);
  if (cents < 1000n) {
    return 'Fail';
  }
  if (cents < 1200n) {
    return 'Fair';
  }
  if (cents < 1400n) {
    return 'Good';
  }
  if (cents < 1600n) {
    return 'Very Good';
  }
  return 'Excellent';
}

export function formatMark(value: NumericInput | null): string {
  return formatDecimal(value, 2);
}
