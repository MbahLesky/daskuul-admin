import { describe, expect, it } from 'vitest';
import {
  CSV_TEMPLATES,
  UNASSIGNED_TEACHER_ID,
  UTF8_BOM,
  buildErrorReportCsv,
  buildTemplateCsv,
  exportAttendanceCsv,
  exportLinkCodesCsv,
  exportResultsCsv,
  exportStudentsCsv,
  exportTeachersCsv,
  parseCsvText,
  validateAssignmentsCsv,
  validateMarksCsv,
  validatePromotionsCsv,
  validateStudentsCsv,
  validateTeachersCsv,
  type CsvImportKind,
  type CsvSchoolContext,
} from './index';
import { chunkItems, FIRESTORE_BATCH_CHUNK_SIZE } from '../firebase/batch';
import type {
  AcademicYearDoc,
  AssessmentDoc,
  AttendanceRecordDoc,
  AttendanceSessionDoc,
  ClassDoc,
  ClassSubjectDoc,
  LinkCodeDoc,
  MarkDoc,
  StudentDoc,
  SubjectDoc,
  TeacherDoc,
} from '../types/models';

const ACTIVE_YEAR: AcademicYearDoc = {
  id: 'yr_2026',
  label: '2026/2027',
  startDate: '2026-09-07',
  endDate: '2027-06-25',
  status: 'active',
  terms: [
    { id: 'term_1', order: 1, startDate: '2026-09-07', endDate: '2026-12-18' },
  ],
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
    {
      id: 'seq_2',
      termId: 'term_1',
      order: 2,
      startDate: '2026-10-26',
      endDate: '2026-12-18',
      markDeadline: '2026-12-11',
      publishDate: '2026-12-15',
    },
  ],
};

const CLASSES: ClassDoc[] = [
  { id: 'cls_4a', levelId: 'lvl_f4', name: 'Form 4A' },
  { id: 'cls_4b', levelId: 'lvl_f4', name: 'Form 4B' },
  { id: 'cls_5a', levelId: 'lvl_f5', name: 'Form 5A' },
];

const SUBJECTS: SubjectDoc[] = [
  { id: 'sub_math', name: 'Mathematics' },
  { id: 'sub_eng', name: 'English' },
  { id: 'sub_phy', name: 'Physics' },
  { id: 'sub_chem', name: 'Chemistry' },
  { id: 'sub_chem_th', name: 'Chemistry Theory', parentSubjectId: 'sub_chem' },
  { id: 'sub_chem_pr', name: 'Chemistry Practical', parentSubjectId: 'sub_chem' },
];

const TEACHERS: TeacherDoc[] = [
  {
    id: 'tch_1',
    firstName: 'Emmanuel',
    lastName: 'Tabe',
    email: 'emmanuel.tabe@demo.cm',
    phone: '+237 670 000 001',
    status: 'active',
  },
  {
    id: 'tch_2',
    firstName: 'Éléonore',
    lastName: 'Ndi',
    email: 'eleonore.ndi@demo.cm',
    phone: '+237 670 000 002',
    status: 'active',
  },
  {
    id: 'tch_3',
    firstName: 'Paul',
    lastName: 'Nfor',
    email: 'paul.nfor1@demo.cm',
    status: 'active',
  },
  {
    id: 'tch_4',
    firstName: 'Paul',
    lastName: 'Nfor',
    email: 'paul.nfor2@demo.cm',
    status: 'active',
  },
];

const CLASS_SUBJECTS: ClassSubjectDoc[] = [
  {
    id: 'cs_4a_math',
    classId: 'cls_4a',
    subjectId: 'sub_math',
    teacherId: 'tch_1',
    coefficient: 3,
    yearId: 'yr_2026',
  },
  {
    id: 'cs_4a_eng',
    classId: 'cls_4a',
    subjectId: 'sub_eng',
    teacherId: 'tch_2',
    coefficient: 2,
    yearId: 'yr_2026',
  },
  {
    id: 'cs_4a_phy',
    classId: 'cls_4a',
    subjectId: 'sub_phy',
    teacherId: 'tch_1',
    coefficient: 2,
    yearId: 'yr_2026',
  },
  {
    id: 'cs_4b_math',
    classId: 'cls_4b',
    subjectId: 'sub_math',
    teacherId: UNASSIGNED_TEACHER_ID,
    coefficient: 3,
    yearId: 'yr_2026',
  },
];

const STUDENTS: StudentDoc[] = [
  {
    id: 'stu_a',
    firstName: 'Mercy',
    lastName: 'Bih',
    dob: '2011-05-14',
    gender: 'F',
    matricule: 'DSB-2026-001',
    classId: 'cls_4a',
    status: 'active',
  },
  {
    id: 'stu_b',
    firstName: 'Brandon',
    lastName: 'Achu',
    dob: '2011-03-22',
    gender: 'M',
    matricule: 'DSB-2026-002',
    classId: 'cls_4a',
    status: 'active',
  },
  {
    id: 'stu_c',
    firstName: 'Éléonore',
    lastName: 'Ndé',
    dob: '2011-09-01',
    gender: 'F',
    classId: 'cls_4a',
    status: 'active',
  },
];

const ASSESSMENTS: AssessmentDoc[] = [
  {
    id: 'asm_locked',
    classSubjectId: 'cs_4a_math',
    sequenceId: 'seq_1',
    type: 'test',
    title: 'Locked Test',
    date: '2026-10-05',
    status: 'submitted',
  },
  {
    id: 'asm_draft',
    classSubjectId: 'cs_4a_math',
    sequenceId: 'seq_1',
    type: 'test',
    title: 'Test 1',
    date: '2026-10-10',
    status: 'draft',
  },
];

const BASE_CTX: CsvSchoolContext = {
  activeYear: ACTIVE_YEAR,
  classes: CLASSES,
  subjects: SUBJECTS,
  classSubjects: CLASS_SUBJECTS,
  students: STUDENTS,
  teachers: TEACHERS,
  assessments: ASSESSMENTS,
};

describe('CSV templates and UTF-8 BOM', () => {
  it('generates UTF-8 BOM templates that round-trip via PapaParse for all 5 import kinds', () => {
    const kinds: readonly CsvImportKind[] = [
      'students',
      'teachers',
      'assignments',
      'marks',
      'promotions',
    ];
    for (const kind of kinds) {
      const csv = buildTemplateCsv(kind);
      expect(csv.startsWith(UTF8_BOM)).toBe(true);
      const parsed = parseCsvText(csv);
      expect(parsed.parseErrors).toEqual([]);
      expect(parsed.headers).toEqual(CSV_TEMPLATES[kind].columns.map((c) => c.key));
      expect(parsed.rows.length).toBeGreaterThan(0);
    }
  });
});

describe('Students CSV validation & duplicate detection', () => {
  it('validates valid rows, preserves accents, catches invalid rows, and detects duplicates by matricule or name+dob+class', () => {
    const csv = [
      'firstName,lastName,dob,gender,className,matricule,status',
      'Grace,Nche,14/03/2011,F,Form 4A,DSB-2026-010,active',
      'René,Fru,2011-06-18,M,Form 4B,,active',
      'Vanessa,Nfor,05/11/2010,F,Form 7C,DSB-2026-011,active',
      'Stephanie,Kuma,,F,Form 4A,DSB-2026-012,active',
      'Paul,Nfor,2011-02-30,M,Form 4A,DSB-2026-013,active',
      'Glory,Buh,25/02/2011,F,Form 4A,DSB-2026-001,active',
      'Éléonore,Ndé,2011-09-01,F,Form 4A,,active',
      'Collins,Tabe,14 May 2011,M,Form 4A,DSB-2026-010,active',
      'René,Fru,2011-06-18,M,Form 4B,,active',
    ].join('\n');

    const parsed = parseCsvText(csv);
    const result = validateStudentsCsv(parsed.rows, BASE_CTX);

    expect(result.totalRows).toBe(9);
    expect(result.validCount).toBe(2);
    expect(result.problemCount).toBe(7);

    // Row 1 & 2 valid
    expect(result.rows[0]?.valid).toBe(true);
    expect(result.rows[0]?.parsed?.dob).toBe('2011-03-14');
    expect(result.rows[1]?.valid).toBe(true);
    expect(result.rows[1]?.parsed?.firstName).toBe('René');

    // Row 3: unknown class
    expect(result.rows[2]?.problems).toContain('Class not found');
    // Row 4: missing dob
    expect(result.rows[3]?.problems).toContain('Missing date of birth');
    // Row 5: impossible calendar date
    expect(result.rows[4]?.problems[0]).toMatch(/Invalid date of birth/i);
    // Row 6: existing matricule duplicate
    expect(result.rows[5]?.problems).toContain('Matricule already exists');
    // Row 7: existing name + dob + class duplicate
    expect(result.rows[6]?.problems[0]).toMatch(/Duplicate student/i);
    // Row 8: in-file duplicate matricule
    expect(result.rows[7]?.problems).toContain('Duplicate matricule in this CSV');
    // Row 9: in-file duplicate name + dob + class
    expect(result.rows[8]?.problems).toContain('Duplicate student in this CSV');

    // Error report includes UTF-8 BOM, only problem rows, and problem reasons
    const reportCsv = buildErrorReportCsv('students', result.rows);
    expect(reportCsv.startsWith(UTF8_BOM)).toBe(true);
    const parsedReport = parseCsvText(reportCsv);
    expect(parsedReport.rows.length).toBe(7);
    expect(parsedReport.rows[0]?.values['problem']).toContain('Class not found');
  });
});

describe('Teachers CSV validation', () => {
  it('validates teachers and flags invalid emails and duplicates', () => {
    const csv = [
      'firstName,lastName,email,phone,status',
      'Sylvia,Mbah,sylvia.mbah@demo.cm,+237 670 111 222,active',
      'John,Doe,not-an-email,+237 670 111 223,active',
      'Emmanuel,Tabe,emmanuel.tabe@demo.cm,,active',
      'Sylvia,Mbah,sylvia.mbah@demo.cm,,active',
      'NoEmail,Teacher,,+237 670 999 000,active',
      'NoEmail,Teacher,,+237 670 999 000,active',
    ].join('\n');

    const result = validateTeachersCsv(parseCsvText(csv).rows, BASE_CTX);
    expect(result.validCount).toBe(2);
    expect(result.problemCount).toBe(4);
    expect(result.rows[1]?.problems).toContain('Invalid email address');
    expect(result.rows[2]?.problems).toContain('Teacher email already exists');
    expect(result.rows[3]?.problems).toContain('Duplicate teacher email in this CSV');
    expect(result.rows[5]?.problems).toContain('Duplicate teacher in this CSV');
  });
});

describe('Assignments & coefficients CSV validation', () => {
  it('supports creates, updates, composite components, and flags invalid/ambiguous/duplicate rows', () => {
    const csv = [
      'className,subjectName,parentSubjectName,teacherEmail,teacherName,coefficient',
      'Form 4A,Chemistry Theory,Chemistry,eleonore.ndi@demo.cm,,2',
      'Form 4B,Mathematics,,emmanuel.tabe@demo.cm,,3',
      'Form 4A,Mathematics,,emmanuel.tabe@demo.cm,,3',
      'Form 4A,Biology,,,Paul Nfor,2',
      'Form 4A,History,,emmanuel.tabe@demo.cm,,25',
      'Form 4A,Chemistry Theory,Chemistry,eleonore.ndi@demo.cm,,2',
    ].join('\n');

    const result = validateAssignmentsCsv(parseCsvText(csv).rows, BASE_CTX);
    expect(result.validCount).toBe(2);
    expect(result.problemCount).toBe(4);

    // Row 1: create composite component assignment
    expect(result.rows[0]?.valid).toBe(true);
    expect(result.rows[0]?.parsed?.action).toBe('create');
    expect(result.rows[0]?.parsed?.existingParentSubjectId).toBe('sub_chem');

    // Row 2: updates existing unassigned Form 4B Mathematics
    expect(result.rows[1]?.valid).toBe(true);
    expect(result.rows[1]?.parsed?.action).toBe('update');
    expect(result.rows[1]?.parsed?.existingClassSubjectId).toBe('cs_4b_math');

    // Row 3: exact duplicate of existing Form 4A Mathematics
    expect(result.rows[2]?.problems[0]).toMatch(/already exists/i);
    // Row 4: ambiguous teacher name (two Paul Nfor)
    expect(result.rows[3]?.problems[0]).toMatch(/Multiple teachers match/i);
    // Row 5: coefficient > 20
    expect(result.rows[4]?.problems[0]).toMatch(/Coefficient must be/i);
    // Row 6: duplicate within same CSV
    expect(result.rows[5]?.problems[0]).toMatch(/Duplicate class and subject/i);
  });
});

describe('Marks CSV validation', () => {
  it('enforces 0..20, max 2 decimals, absent rules, locked assessments, and required admin reason', () => {
    const csv = [
      'className,subjectName,sequence,assessmentType,assessmentTitle,date,studentMatricule,studentName,score,absent,reason',
      'Form 4A,Mathematics,Sequence 1,test,Test 1,2026-10-10,DSB-2026-001,,14.5,false,Paper register',
      'Form 4A,Mathematics,Sequence 1,test,Test 1,2026-10-10,DSB-2026-002,,,true,',
      'Form 4A,Mathematics,Sequence 1,test,Test 1,2026-10-10,,Éléonore Ndé,0,false,',
      'Form 4A,Mathematics,Sequence 1,test,Test 1,2026-10-10,DSB-2026-001,,15,false,',
      'Form 4A,Mathematics,Sequence 1,test,Test 1,2026-10-10,DSB-2026-002,,23,false,',
      'Form 4A,Mathematics,Sequence 1,test,Test 1,2026-10-10,DSB-2026-002,,12.345,false,',
      'Form 4A,Mathematics,Sequence 1,test,Locked Test,2026-10-05,DSB-2026-001,,16,false,',
      'Form 4B,Mathematics,Sequence 1,test,Test 1,2026-10-10,DSB-2026-001,,14,false,',
    ].join('\n');

    // Without default reason, rows 2 & 3 fail for missing reason
    const noReason = validateMarksCsv(parseCsvText(csv).rows, BASE_CTX, '');
    expect(noReason.rows[1]?.problems).toContain('Admin reason is required for CSV mark imports');

    // With default reason, rows 1, 2 (ABS), 3 (0) succeed; rows 4-8 fail clearly
    const result = validateMarksCsv(parseCsvText(csv).rows, BASE_CTX, 'Imported from paper sheet');
    expect(result.validCount).toBe(3);
    expect(result.problemCount).toBe(5);
    expect(result.rows[0]?.parsed?.score).toBe(14.5);
    expect(result.rows[1]?.parsed?.absent).toBe(true);
    expect(result.rows[1]?.parsed?.score).toBeNull();
    expect(result.rows[2]?.parsed?.score).toBe(0);
    expect(result.rows[2]?.parsed?.absent).toBe(false);

    expect(result.rows[3]?.problems[0]).toMatch(/Duplicate mark/i);
    expect(result.rows[4]?.problems[0]).toMatch(/between 0 and 20/i);
    expect(result.rows[5]?.problems[0]).toMatch(/at most 2 decimal/i);
    expect(result.rows[6]?.problems[0]).toMatch(/submitted \(locked\)/i);
    expect(result.rows[7]?.problems[0]).toMatch(/Assign a teacher/i);
  });
});

describe('Promotion list CSV validation', () => {
  it('validates promote, repeat, transfer, graduate and catches invalid targets or duplicates', () => {
    const csv = [
      'matricule,firstName,lastName,dob,currentClass,targetClass,decision',
      'DSB-2026-001,,,,,Form 5A,promote',
      'DSB-2026-002,,,,,Form 4A,repeat',
      ',Éléonore,Ndé,2011-09-01,Form 4A,,transfer',
      'DSB-2026-001,,,,,Form 5A,promote',
      'DSB-2026-002,,,,,Form 4A,promote',
      'DSB-2026-002,,,,,Form 9Z,promote',
    ].join('\n');

    const result = validatePromotionsCsv(parseCsvText(csv).rows, BASE_CTX);
    expect(result.validCount).toBe(3);
    expect(result.problemCount).toBe(3);

    expect(result.rows[0]?.parsed?.targetClassId).toBe('cls_5a');
    expect(result.rows[0]?.parsed?.nextStatus).toBe('active');
    expect(result.rows[1]?.parsed?.targetClassId).toBe('cls_4a');
    expect(result.rows[2]?.parsed?.nextStatus).toBe('transferred');

    expect(result.rows[3]?.problems[0]).toMatch(/Duplicate student/i);
    expect(result.rows[4]?.problems[0]).toMatch(/use decision "repeat"/i);
    expect(result.rows[5]?.problems).toContain('Target class not found');
  });
});

describe('CSV exports (UTF-8 BOM, Excel accents, and Section 7 results accuracy)', () => {
  it('exports results CSV matching exact Section 7 averages, ranks, remarks, and accents', () => {
    const assessments: AssessmentDoc[] = [
      { id: 'a_m_t', classSubjectId: 'cs_4a_math', sequenceId: 'seq_1', type: 'test', title: 'T1', date: '2026-10-01', status: 'submitted' },
      { id: 'a_m_e', classSubjectId: 'cs_4a_math', sequenceId: 'seq_1', type: 'exam', title: 'E1', date: '2026-10-20', status: 'submitted' },
      { id: 'a_e_t', classSubjectId: 'cs_4a_eng', sequenceId: 'seq_1', type: 'test', title: 'T1', date: '2026-10-02', status: 'submitted' },
      { id: 'a_p_t', classSubjectId: 'cs_4a_phy', sequenceId: 'seq_1', type: 'test', title: 'T1', date: '2026-10-03', status: 'submitted' },
      { id: 'a_p_e', classSubjectId: 'cs_4a_phy', sequenceId: 'seq_1', type: 'exam', title: 'E1', date: '2026-10-21', status: 'submitted' },
    ];

    const mk = (studentId: string, score: number | null, absent = false): MarkDoc => ({
      studentId,
      score,
      absent,
      enteredBy: 'uid_t1',
      teacherOfRecord: 'tch_1',
      source: 'teacher',
    });

    const marksMap = new Map<string, MarkDoc[]>([
      ['a_m_t', [mk('stu_a', 14), mk('stu_b', 18), mk('stu_c', 8)]],
      ['a_m_e', [mk('stu_a', 16), mk('stu_b', 14), mk('stu_c', 6)]],
      ['a_e_t', [mk('stu_a', 12), mk('stu_b', 10), mk('stu_c', 9)]],
      ['a_p_t', [mk('stu_a', 10), mk('stu_b', null, true), mk('stu_c', 11)]],
      ['a_p_e', [mk('stu_a', 8), mk('stu_b', 14), mk('stu_c', 9)]],
    ]);

    const csv = exportResultsCsv({
      classDoc: CLASSES[0]!,
      academicYear: ACTIVE_YEAR,
      periodType: 'sequence',
      periodId: 'seq_1',
      students: STUDENTS,
      subjects: SUBJECTS,
      classSubjects: CLASS_SUBJECTS,
      assessments,
      marksByAssessmentId: marksMap,
      countedTypes: ['test', 'exam'],
      showRank: true,
    });

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain('Éléonore Ndé');

    const parsed = parseCsvText(csv);
    const byName = new Map(parsed.rows.map((r) => [r.values['studentName'], r.values]));

    expect(byName.get('Brandon Achu')?.['average']).toBe('13.71');
    expect(byName.get('Brandon Achu')?.['rank']).toBe('1');
    expect(byName.get('Brandon Achu')?.['remark']).toBe('Good');

    expect(byName.get('Mercy Bih')?.['average']).toBe('12.43');
    expect(byName.get('Mercy Bih')?.['rank']).toBe('2');
    expect(byName.get('Mercy Bih')?.['remark']).toBe('Good');

    expect(byName.get('Éléonore Ndé')?.['average']).toBe('8.43');
    expect(byName.get('Éléonore Ndé')?.['rank']).toBe('3');
    expect(byName.get('Éléonore Ndé')?.['remark']).toBe('Fail');

    expect(byName.get('Class average')?.['average']).toBe('11.52');
  });

  it('exports link codes, attendance, students, and teachers with UTF-8 BOM', () => {
    const linkCodes: LinkCodeDoc[] = [
      {
        code: 'ABCD1234',
        studentId: 'stu_a',
        expiresAt: new Date('2027-01-01T00:00:00Z'),
        usedBy: null,
        revoked: false,
      },
      {
        code: 'USED5678',
        studentId: 'stu_b',
        expiresAt: new Date('2027-01-01T00:00:00Z'),
        usedBy: 'parent_1',
        revoked: false,
      },
    ];
    const codesCsv = exportLinkCodesCsv({
      linkCodes,
      students: STUDENTS,
      classes: CLASSES,
      now: new Date('2026-10-01T00:00:00Z'),
    });
    expect(codesCsv.startsWith(UTF8_BOM)).toBe(true);
    const parsedCodes = parseCsvText(codesCsv);
    expect(parsedCodes.rows).toHaveLength(2);
    expect(parsedCodes.rows.find((r) => r.values['linkCode'] === 'ABCD1234')?.values['status']).toBe('Unused');
    expect(parsedCodes.rows.find((r) => r.values['linkCode'] === 'USED5678')?.values['status']).toBe('Used');

    const sessions: AttendanceSessionDoc[] = [
      {
        id: 'att_1',
        classId: 'cls_4a',
        subjectId: 'sub_math',
        date: '2026-10-12',
        startedBy: 'uid_t1',
        topic: 'Fractions & décimaux',
        status: 'submitted',
      },
    ];
    const recordsMap = new Map<string, AttendanceRecordDoc[]>([
      [
        'att_1',
        [
          { studentId: 'stu_a', status: 'present' },
          { studentId: 'stu_c', status: 'late' },
        ],
      ],
    ]);
    const attCsv = exportAttendanceCsv({
      sessions,
      recordsBySessionId: recordsMap,
      classes: CLASSES,
      subjects: SUBJECTS,
      students: STUDENTS,
    });
    expect(attCsv.startsWith(UTF8_BOM)).toBe(true);
    expect(attCsv).toContain('Fractions & décimaux');
    expect(parseCsvText(attCsv).rows).toHaveLength(2);

    const studentsCsv = exportStudentsCsv(STUDENTS, CLASSES);
    expect(studentsCsv.startsWith(UTF8_BOM)).toBe(true);
    expect(parseCsvText(studentsCsv).rows).toHaveLength(3);

    const teachersCsv = exportTeachersCsv(TEACHERS);
    expect(teachersCsv.startsWith(UTF8_BOM)).toBe(true);
    expect(teachersCsv).toContain('Éléonore');
    expect(parseCsvText(teachersCsv).rows).toHaveLength(4);
  });
});

describe('Firestore batch chunking', () => {
  it('chunks large operation lists safely under the 500-write Firestore limit', () => {
    expect(FIRESTORE_BATCH_CHUNK_SIZE).toBeLessThan(500);
    const items = Array.from({ length: 1050 }, (_, i) => i);
    const chunks = chunkItems(items, 400);
    expect(chunks.map((c) => c.length)).toEqual([400, 400, 250]);
  });
});
