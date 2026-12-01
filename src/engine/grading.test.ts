import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DISPLAY_DASH,
  add,
  annualAverage,
  classAverage,
  compare,
  compositeSubjectMark,
  div,
  equals,
  formatDecimal,
  formatMark,
  makeRational,
  mul,
  rank,
  rankByStudent,
  remark,
  roundHalfUp,
  roundToScaledInt,
  studentAverage,
  sub,
  subjectMark,
  termAverage,
  toRational,
  weightedMark,
  type AssessmentScoreInput,
  type EngineAssessmentType,
} from './index';

const COUNTED_TYPES: readonly EngineAssessmentType[] = ['test', 'exam'];

describe('Exact BigInt rational arithmetic', () => {
  it('reduces fractions and normalizes signs', () => {
    expect(makeRational(6n, 8n)).toEqual({ num: 3n, den: 4n });
    expect(makeRational(6n, -8n)).toEqual({ num: -3n, den: 4n });
    expect(makeRational(-6n, -8n)).toEqual({ num: 3n, den: 4n });
    expect(makeRational(0n, 5n)).toEqual({ num: 0n, den: 1n });
    expect(makeRational(0n, -5n)).toEqual({ num: 0n, den: 1n });
  });

  it('throws on zero denominator or division by zero', () => {
    expect(() => makeRational(1n, 0n)).toThrow(RangeError);
    expect(() => div(toRational(10), toRational(0))).toThrow(RangeError);
  });

  it('parses decimal and scientific notation inputs without float drift', () => {
    expect(toRational(0.1)).toEqual({ num: 1n, den: 10n });
    expect(toRational(0.2)).toEqual({ num: 1n, den: 5n });
    expect(add(toRational(0.1), toRational(0.2))).toEqual({ num: 3n, den: 10n });
    expect(equals(sub(toRational('0.3'), toRational('0.1')), toRational('0.2'))).toBe(true);
    expect(toRational('1.25e-2')).toEqual({ num: 1n, den: 80n });
    expect(toRational('1.5e2')).toEqual({ num: 150n, den: 1n });
    expect(toRational(-0)).toEqual({ num: 0n, den: 1n });
    expect(compare(makeRational(87n, 7n), makeRational(96n, 7n))).toBe(-1);
    expect(mul(makeRational(15n, 1n), makeRational(3n, 1n))).toEqual({ num: 45n, den: 1n });
  });

  it('avoids classic IEEE-754 half-up rounding bugs', () => {
    // Raw JS floating point fails on these (e.g., (1.005).toFixed(2) === '1.00', (35.855).toFixed(2) === '35.85')
    expect(roundHalfUp(12.345, 2)).toBe(12.35);
    expect(formatMark(12.345)).toBe('12.35');
    expect(roundHalfUp(1.005, 2)).toBe(1.01);
    expect(formatMark(1.005)).toBe('1.01');
    expect(roundHalfUp(2.675, 2)).toBe(2.68);
    expect(formatMark(2.675)).toBe('2.68');
    expect(roundHalfUp(35.855, 2)).toBe(35.86);
    expect(formatMark(35.855)).toBe('35.86');
    expect(roundHalfUp(10.075, 2)).toBe(10.08);
    expect(formatMark(10.075)).toBe('10.08');
    expect(roundHalfUp(12.344, 2)).toBe(12.34);
    expect(formatMark(12.344)).toBe('12.34');
    expect(formatMark(0)).toBe('0.00');
    expect(formatMark(11.2)).toBe('11.20');
    expect(formatDecimal(makeRational(1n, 200n), 2)).toBe('0.01');
    expect(roundToScaledInt('12.345', 2)).toBe(1235n);
  });
});

describe('Section 7 grading engine test cases', () => {
  it('computes Student A, Student B, Student C, their ranks, and class average accurately', () => {
    // Student A: Maths test 14, exam 16 | English test 12 | Physics test 10, exam 8
    const aMaths = subjectMark(
      [
        { type: 'test', score: 14 },
        { type: 'exam', score: 16 },
      ],
      COUNTED_TYPES
    );
    const aEnglish = subjectMark([{ type: 'test', score: 12 }], COUNTED_TYPES);
    const aPhysics = subjectMark(
      [
        { type: 'test', score: 10 },
        { type: 'exam', score: 8 },
      ],
      COUNTED_TYPES
    );

    expect(aMaths).toEqual(makeRational(15n, 1n));
    expect(aEnglish).toEqual(makeRational(12n, 1n));
    expect(aPhysics).toEqual(makeRational(9n, 1n));
    expect(weightedMark(aMaths, 3)).toEqual(makeRational(45n, 1n));
    expect(weightedMark(aEnglish, 2)).toEqual(makeRational(24n, 1n));
    expect(weightedMark(aPhysics, 2)).toEqual(makeRational(18n, 1n));

    const avgA = studentAverage([
      { subjectId: 'maths', mark: aMaths, coefficient: 3 },
      { subjectId: 'english', mark: aEnglish, coefficient: 2 },
      { subjectId: 'physics', mark: aPhysics, coefficient: 2 },
    ]);
    expect(avgA).toEqual(makeRational(87n, 7n));
    expect(formatMark(avgA)).toBe('12.43');
    expect(roundHalfUp(avgA!, 2)).toBe(12.43);
    expect(remark(avgA)).toBe('Good');

    // Student B: Maths test 18, exam 14 | English test 10 | Physics test ABS, exam 14
    const bMaths = subjectMark(
      [
        { type: 'test', score: 18 },
        { type: 'exam', score: 14 },
      ],
      COUNTED_TYPES
    );
    const bEnglish = subjectMark([{ type: 'test', score: 10 }], COUNTED_TYPES);
    const bPhysics = subjectMark(
      [
        { type: 'test', score: null, absent: true },
        { type: 'exam', score: 14 },
      ],
      COUNTED_TYPES
    );

    expect(bMaths).toEqual(makeRational(16n, 1n));
    expect(bEnglish).toEqual(makeRational(10n, 1n));
    expect(bPhysics).toEqual(makeRational(14n, 1n));
    expect(weightedMark(bMaths, 3)).toEqual(makeRational(48n, 1n));
    expect(weightedMark(bEnglish, 2)).toEqual(makeRational(20n, 1n));
    expect(weightedMark(bPhysics, 2)).toEqual(makeRational(28n, 1n));

    const avgB = studentAverage([
      { subjectId: 'maths', mark: bMaths, coefficient: 3 },
      { subjectId: 'english', mark: bEnglish, coefficient: 2 },
      { subjectId: 'physics', mark: bPhysics, coefficient: 2 },
    ]);
    expect(avgB).toEqual(makeRational(96n, 7n));
    expect(formatMark(avgB)).toBe('13.71');
    expect(roundHalfUp(avgB!, 2)).toBe(13.71);
    expect(remark(avgB)).toBe('Good');

    // Student C: Maths test 8, exam 6 | English test 9 | Physics test 11, exam 9
    const cMaths = subjectMark(
      [
        { type: 'test', score: 8 },
        { type: 'exam', score: 6 },
      ],
      COUNTED_TYPES
    );
    const cEnglish = subjectMark([{ type: 'test', score: 9 }], COUNTED_TYPES);
    const cPhysics = subjectMark(
      [
        { type: 'test', score: 11 },
        { type: 'exam', score: 9 },
      ],
      COUNTED_TYPES
    );

    expect(cMaths).toEqual(makeRational(7n, 1n));
    expect(cEnglish).toEqual(makeRational(9n, 1n));
    expect(cPhysics).toEqual(makeRational(10n, 1n));
    expect(weightedMark(cMaths, 3)).toEqual(makeRational(21n, 1n));
    expect(weightedMark(cEnglish, 2)).toEqual(makeRational(18n, 1n));
    expect(weightedMark(cPhysics, 2)).toEqual(makeRational(20n, 1n));

    const avgC = studentAverage([
      { subjectId: 'maths', mark: cMaths, coefficient: 3 },
      { subjectId: 'english', mark: cEnglish, coefficient: 2 },
      { subjectId: 'physics', mark: cPhysics, coefficient: 2 },
    ]);
    expect(avgC).toEqual(makeRational(59n, 7n));
    expect(formatMark(avgC)).toBe('8.43');
    expect(roundHalfUp(avgC!, 2)).toBe(8.43);
    expect(remark(avgC)).toBe('Fail');

    // Ranks: B = 1, A = 2, C = 3
    expect(rank([avgA, avgB, avgC])).toEqual([2, 1, 3]);
    const mapRanks = rankByStudent([
      { studentId: 'A', average: avgA },
      { studentId: 'B', average: avgB },
      { studentId: 'C', average: avgC },
    ]);
    expect(mapRanks.get('B')).toBe(1);
    expect(mapRanks.get('A')).toBe(2);
    expect(mapRanks.get('C')).toBe(3);

    // Class average of the three = (87/7 + 96/7 + 59/7) / 3 = 242/21 = 11.5238... -> 11.52
    const clsAvg = classAverage([avgA, avgB, avgC]);
    expect(clsAvg).toEqual(makeRational(242n, 21n));
    expect(formatMark(clsAvg)).toBe('11.52');
    expect(roundHalfUp(clsAvg!, 2)).toBe(11.52);
  });

  it('handles standard competition tie ranking (1, 1, 3) on 2-decimal rounded averages', () => {
    expect(rank([14.0, 14.0, 12.0])).toEqual([1, 1, 3]);
    // Values that differ in the 3rd decimal place but round to the exact same 2-decimal average tie
    expect(rank([14.004, 14.001, 12.0])).toEqual([1, 1, 3]);
    // 14.005 rounds half-up to 14.01, so it beats 14.004 (14.00)
    expect(rank([14.004, 14.005, 12.0])).toEqual([2, 1, 3]);
    // Null averages are not ranked and do not shift subsequent ranks
    expect(rank([14.0, null, 14.0, 12.0])).toEqual([1, null, 1, 3]);
  });

  it('excludes missing subjects from both numerator and denominator', () => {
    // Missing subject: Maths 12 (coef 3), English no marks, Physics 10 (coef 2) -> 56/5 = 11.20
    const avg = studentAverage([
      { subjectId: 'maths', mark: 12, coefficient: 3 },
      { subjectId: 'english', mark: null, coefficient: 2 },
      { subjectId: 'physics', mark: 10, coefficient: 2 },
    ]);
    expect(avg).toEqual(makeRational(56n, 5n));
    expect(formatMark(avg)).toBe('11.20');
    expect(roundHalfUp(avg!, 2)).toBe(11.2);
    expect(remark(avg)).toBe('Fair');
  });

  it('computes composite subject marks as equal-weight average of components with a mark', () => {
    // Composite: Chemistry components 12 and 16 -> 14; with coefficient 2 -> weighted 28
    const chemMark = compositeSubjectMark([12, 16]);
    expect(chemMark).toEqual(makeRational(14n, 1n));
    expect(weightedMark(chemMark, 2)).toEqual(makeRational(28n, 1n));

    // Missing component is skipped; all-null returns null
    expect(compositeSubjectMark([12, null])).toEqual(makeRational(12n, 1n));
    expect(compositeSubjectMark([null, null])).toBeNull();
    expect(weightedMark(null, 2)).toBeNull();
  });

  it('computes term and annual averages from non-null period averages', () => {
    // Term: sequence averages 12.4286 and 14.0000 -> term average 13.21
    const fromDecimals = termAverage([12.4286, 14.0]);
    expect(formatMark(fromDecimals)).toBe('13.21');
    expect(roundHalfUp(fromDecimals!, 2)).toBe(13.21);

    // Exact rational sequence averages (87/7 and 14) -> 185/14 -> 13.21
    const fromExact = termAverage([makeRational(87n, 7n), makeRational(14n, 1n)]);
    expect(fromExact).toEqual(makeRational(185n, 14n));
    expect(formatMark(fromExact)).toBe('13.21');

    // Null sequence is ignored
    expect(termAverage([14, null])).toEqual(makeRational(14n, 1n));
    expect(termAverage([null, null])).toBeNull();

    // Annual average across 3 terms
    const annual = annualAverage([makeRational(185n, 14n), 14, 15]);
    expect(annual).toEqual(makeRational(591n, 42n));
    expect(formatMark(annual)).toBe('14.07');
    expect(remark(annual)).toBe('Very Good');
    expect(annualAverage([null, null, null])).toBeNull();
  });

  it('handles students with no marks at all: null average, dash display, not ranked', () => {
    const emptySubject = subjectMark(
      [
        { type: 'test', score: null, absent: true },
        { type: 'exam', score: null, absent: false },
      ],
      COUNTED_TYPES
    );
    expect(emptySubject).toBeNull();

    const emptyAvg = studentAverage([
      { subjectId: 'maths', mark: emptySubject, coefficient: 3 },
      { subjectId: 'english', mark: null, coefficient: 2 },
    ]);
    expect(emptyAvg).toBeNull();
    expect(formatMark(emptyAvg)).toBe(DISPLAY_DASH);
    expect(remark(emptyAvg)).toBeNull();
    expect(rank([emptyAvg])).toEqual([null]);
    expect(classAverage([emptyAvg])).toBeNull();
  });

  it('distinguishes score 0 from absent and filters by settings.countedTypes', () => {
    const assessments: readonly AssessmentScoreInput[] = [
      { type: 'quiz', score: 20 },
      { type: 'test', score: 0, absent: false },
      { type: 'exam', score: 10, absent: false },
    ];

    // Quiz ignored when countedTypes = ['test', 'exam']; 0 IS counted -> (0 + 10) / 2 = 5
    expect(subjectMark(assessments, ['test', 'exam'])).toEqual(makeRational(5n, 1n));
    // Quiz counted when included -> (20 + 0 + 10) / 3 = 10
    expect(subjectMark(assessments, ['quiz', 'test', 'exam'])).toEqual(makeRational(10n, 1n));
    // Absent flag skips even if a numeric score were present
    expect(
      subjectMark(
        [
          { type: 'test', score: 0, absent: true },
          { type: 'exam', score: 10, absent: false },
        ],
        ['test', 'exam']
      )
    ).toEqual(makeRational(10n, 1n));
  });

  it('evaluates every remark boundary cleanly', () => {
    expect(remark(0)).toBe('Fail');
    expect(remark(9.99)).toBe('Fail');
    expect(remark(9.994)).toBe('Fail');
    // 9.995 rounds half-up to 10.00 so displayed mark and remark stay consistent
    expect(remark(9.995)).toBe('Fair');
    expect(remark(10.0)).toBe('Fair');
    expect(remark(11.99)).toBe('Fair');
    expect(remark(11.995)).toBe('Good');
    expect(remark(12.0)).toBe('Good');
    expect(remark(13.99)).toBe('Good');
    expect(remark(13.995)).toBe('Very Good');
    expect(remark(14.0)).toBe('Very Good');
    expect(remark(15.99)).toBe('Very Good');
    expect(remark(15.995)).toBe('Excellent');
    expect(remark(16.0)).toBe('Excellent');
    expect(remark(20.0)).toBe('Excellent');
  });

  it('rejects non-positive subject coefficients', () => {
    expect(() =>
      studentAverage([{ subjectId: 'maths', mark: 12, coefficient: 0 }])
    ).toThrow(RangeError);
    expect(() =>
      studentAverage([{ subjectId: 'maths', mark: 12, coefficient: -2 }])
    ).toThrow(RangeError);
  });

  it('contains no Firebase imports anywhere in admin/src/engine', () => {
    const engineDir = dirname(fileURLToPath(import.meta.url));
    for (const filename of ['rational.ts', 'grading.ts', 'index.ts']) {
      const source = readFileSync(resolve(engineDir, filename), 'utf8');
      expect(source).not.toMatch(/firebase/i);
    }
  });
});
