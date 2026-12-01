import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildClassReportSnapshots } from './reportSnapshots';
import type {
  AcademicYearDoc,
  AssessmentDoc,
  ClassDoc,
  ClassSubjectDoc,
  MarkDoc,
  StudentDoc,
  SubjectDoc,
} from '../types/models';

const YEAR: AcademicYearDoc = {
  id: 'yr_2026',
  label: '2026/2027',
  startDate: '2026-09-07',
  endDate: '2027-06-25',
  status: 'active',
  terms: [{ id: 'term_1', order: 1, startDate: '2026-09-07', endDate: '2026-12-18' }],
  sequences: [
    {
      id: 'seq_1',
      termId: 'term_1',
      order: 1,
      startDate: '2026-09-07',
      endDate: '2026-10-23',
      markDeadline: '2026-10-30',
      publishDate: '2026-11-06',
    },
  ],
};

const CLASS_4A: ClassDoc = { id: 'cls_4a', levelId: 'lvl_f4', name: 'Form 4A' };

const SUBJECTS: SubjectDoc[] = [
  { id: 's_math', name: 'Mathematics' },
  { id: 's_eng', name: 'English' },
  { id: 's_phy', name: 'Physics' },
  { id: 's_chem', name: 'Chemistry' },
  { id: 's_chem_t', name: 'Chemistry Theory', parentSubjectId: 's_chem' },
  { id: 's_chem_p', name: 'Chemistry Practical', parentSubjectId: 's_chem' },
];

const CLASS_SUBJECTS: ClassSubjectDoc[] = [
  { id: 'cs_m', classId: 'cls_4a', subjectId: 's_math', teacherId: 't1', coefficient: 3, yearId: 'yr_2026' },
  { id: 'cs_e', classId: 'cls_4a', subjectId: 's_eng', teacherId: 't2', coefficient: 2, yearId: 'yr_2026' },
  { id: 'cs_p', classId: 'cls_4a', subjectId: 's_phy', teacherId: 't3', coefficient: 2, yearId: 'yr_2026' },
  { id: 'cs_ct', classId: 'cls_4a', subjectId: 's_chem_t', teacherId: 't4', coefficient: 2, yearId: 'yr_2026' },
  { id: 'cs_cp', classId: 'cls_4a', subjectId: 's_chem_p', teacherId: 't4', coefficient: 2, yearId: 'yr_2026' },
];

const STUDENTS: StudentDoc[] = [
  { id: 'stu_a', firstName: 'Mercy', lastName: 'Bih', dob: '2011-05-14', gender: 'F', matricule: 'DSB-001', classId: 'cls_4a', status: 'active' },
  { id: 'stu_b', firstName: 'Brandon', lastName: 'Achu', dob: '2011-03-22', gender: 'M', matricule: 'DSB-002', classId: 'cls_4a', status: 'active' },
  { id: 'stu_c', firstName: 'Elvis', lastName: 'Fon', dob: '2011-08-11', gender: 'M', matricule: 'DSB-003', classId: 'cls_4a', status: 'active' },
];

describe('buildClassReportSnapshots', () => {
  it('computes exact Section 7 subject marks, composite Chemistry, weighted averages, ranks, remarks, and preserves comments', () => {
    const assessments: AssessmentDoc[] = [
      { id: 'a_mt', classSubjectId: 'cs_m', sequenceId: 'seq_1', type: 'test', title: 'T1', date: '2026-10-01', status: 'submitted' },
      { id: 'a_me', classSubjectId: 'cs_m', sequenceId: 'seq_1', type: 'exam', title: 'E1', date: '2026-10-20', status: 'submitted' },
      { id: 'a_et', classSubjectId: 'cs_e', sequenceId: 'seq_1', type: 'test', title: 'T1', date: '2026-10-02', status: 'submitted' },
      { id: 'a_pt', classSubjectId: 'cs_p', sequenceId: 'seq_1', type: 'test', title: 'T1', date: '2026-10-03', status: 'submitted' },
      { id: 'a_pe', classSubjectId: 'cs_p', sequenceId: 'seq_1', type: 'exam', title: 'E1', date: '2026-10-21', status: 'submitted' },
      { id: 'a_ct', classSubjectId: 'cs_ct', sequenceId: 'seq_1', type: 'test', title: 'T1', date: '2026-10-04', status: 'submitted' },
      { id: 'a_cp', classSubjectId: 'cs_cp', sequenceId: 'seq_1', type: 'test', title: 'P1', date: '2026-10-05', status: 'submitted' },
    ];

    const mk = (studentId: string, score: number | null, absent = false): MarkDoc => ({
      studentId,
      score,
      absent,
      enteredBy: 'u1',
      teacherOfRecord: 't1',
      source: 'teacher',
    });

    const marksMap = new Map<string, MarkDoc[]>([
      ['a_mt', [mk('stu_a', 14), mk('stu_b', 18), mk('stu_c', 8)]],
      ['a_me', [mk('stu_a', 16), mk('stu_b', 14), mk('stu_c', 6)]],
      ['a_et', [mk('stu_a', 12), mk('stu_b', 10), mk('stu_c', 9)]],
      ['a_pt', [mk('stu_a', 10), mk('stu_b', null, true), mk('stu_c', 11)]],
      ['a_pe', [mk('stu_a', 8), mk('stu_b', 14), mk('stu_c', 9)]],
      // Composite Chemistry for Student A: Theory 12, Practical 16 -> 14, coef 2 -> weighted 28
      ['a_ct', [mk('stu_a', 12)]],
      ['a_cp', [mk('stu_a', 16)]],
    ]);

    const snapshots = buildClassReportSnapshots({
      schoolName: 'Demo Secondary School, Bamenda',
      classDoc: CLASS_4A,
      academicYear: YEAR,
      periodType: 'sequence',
      periodId: 'seq_1',
      students: STUDENTS,
      subjects: SUBJECTS,
      classSubjects: CLASS_SUBJECTS,
      assessments,
      marksByAssessmentId: marksMap,
      countedTypes: ['test', 'exam'],
      showRank: true,
      existingCommentsByStudent: new Map([
        ['stu_a', { teacherComment: 'Steady progress.', principalComment: 'Keep it up.' }],
      ]),
    });

    const byStudent = new Map(snapshots.map((s) => [s.studentId, s.snapshot]));
    const snapA = byStudent.get('stu_a')!;
    const snapB = byStudent.get('stu_b')!;
    const snapC = byStudent.get('stu_c')!;

    // Student A: Maths 15 (45), Eng 12 (24), Phy 9 (18), Chem 14 (28) -> 115 / 9 = 12.78, Good
    const chemRow = snapA.subjects.find((s) => s.subjectName === 'Chemistry')!;
    expect(chemRow.mark).toBe(14);
    expect(chemRow.weighted).toBe(28);
    expect(chemRow.remark).toBe('Very Good');
    expect(snapA.average).toBe(12.78);
    expect(snapA.remark).toBe('Good');
    expect(snapA.rank).toBe(2);
    expect(snapA.teacherComment).toBe('Steady progress.');
    expect(snapA.principalComment).toBe('Keep it up.');

    // Student B: 96/7 = 13.71, Good, rank 1
    expect(snapB.average).toBe(13.71);
    expect(snapB.remark).toBe('Good');
    expect(snapB.rank).toBe(1);

    // Student C: 59/7 = 8.43, Fail, rank 3
    expect(snapC.average).toBe(8.43);
    expect(snapC.remark).toBe('Fail');
    expect(snapC.rank).toBe(3);
  });

  it('has zero Firebase imports in reportSnapshots.ts', () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(resolve(dir, 'reportSnapshots.ts'), 'utf8');
    expect(source).not.toMatch(/firebase/i);
  });
});
