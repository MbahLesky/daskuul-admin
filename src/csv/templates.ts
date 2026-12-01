import { serializeCsv } from './csvCore';

export type CsvImportKind = 'students' | 'teachers' | 'assignments' | 'marks' | 'promotions';

export interface CsvColumnSpec {
  readonly key: string;
  readonly label: string;
  readonly required: boolean;
  readonly hint: string;
}

export interface CsvTemplateSpec {
  readonly kind: CsvImportKind;
  readonly filename: string;
  readonly columns: readonly CsvColumnSpec[];
  readonly sampleRows: readonly Record<string, string>[];
}

export const CSV_TEMPLATES: Record<CsvImportKind, CsvTemplateSpec> = {
  students: {
    kind: 'students',
    filename: 'daskuul_students_template.csv',
    columns: [
      { key: 'firstName', label: 'First name', required: true, hint: 'Student given name' },
      { key: 'lastName', label: 'Last name', required: true, hint: 'Student family name' },
      { key: 'dob', label: 'Date of birth', required: true, hint: 'YYYY-MM-DD or DD/MM/YYYY' },
      { key: 'gender', label: 'Gender', required: true, hint: 'F or M' },
      { key: 'className', label: 'Class', required: true, hint: 'Must match an existing class' },
      { key: 'matricule', label: 'Matricule', required: false, hint: 'Unique student ID' },
      {
        key: 'status',
        label: 'Status',
        required: false,
        hint: 'active, inactive, or transferred (defaults to active)',
      },
    ],
    sampleRows: [
      {
        firstName: 'Mercy',
        lastName: 'Bih',
        dob: '2011-05-14',
        gender: 'F',
        className: 'Form 4A',
        matricule: 'DSB-2026-001',
        status: 'active',
      },
      {
        firstName: 'Brandon',
        lastName: 'Achu',
        dob: '2011-03-22',
        gender: 'M',
        className: 'Form 4A',
        matricule: 'DSB-2026-002',
        status: 'active',
      },
    ],
  },

  teachers: {
    kind: 'teachers',
    filename: 'daskuul_teachers_template.csv',
    columns: [
      { key: 'firstName', label: 'First name', required: true, hint: 'Teacher given name' },
      { key: 'lastName', label: 'Last name', required: true, hint: 'Teacher family name' },
      { key: 'email', label: 'Email', required: false, hint: 'Work email address' },
      { key: 'phone', label: 'Phone', required: false, hint: 'Contact phone number' },
      {
        key: 'status',
        label: 'Status',
        required: false,
        hint: 'active or inactive (defaults to active)',
      },
    ],
    sampleRows: [
      {
        firstName: 'Emmanuel',
        lastName: 'Tabe',
        email: 'emmanuel.tabe@demo-secondary.cm',
        phone: '+237 670 110 201',
        status: 'active',
      },
      {
        firstName: 'Éléonore',
        lastName: 'Ndi',
        email: 'eleonore.ndi@demo-secondary.cm',
        phone: '+237 670 110 202',
        status: 'active',
      },
    ],
  },

  assignments: {
    kind: 'assignments',
    filename: 'daskuul_assignments_coefficients_template.csv',
    columns: [
      { key: 'className', label: 'Class', required: true, hint: 'Existing class name' },
      { key: 'subjectName', label: 'Subject', required: true, hint: 'Subject or component name' },
      {
        key: 'parentSubjectName',
        label: 'Parent subject',
        required: false,
        hint: 'Set for composite subject components (e.g. Chemistry)',
      },
      {
        key: 'teacherEmail',
        label: 'Teacher email',
        required: false,
        hint: 'Preferred teacher lookup (required if teacherName is empty)',
      },
      {
        key: 'teacherName',
        label: 'Teacher name',
        required: false,
        hint: 'Full name lookup if email is not provided',
      },
      {
        key: 'coefficient',
        label: 'Coefficient',
        required: true,
        hint: 'Number greater than 0 and up to 20',
      },
    ],
    sampleRows: [
      {
        className: 'Form 4A',
        subjectName: 'Mathematics',
        parentSubjectName: '',
        teacherEmail: 'emmanuel.tabe@demo-secondary.cm',
        teacherName: 'Emmanuel Tabe',
        coefficient: '3',
      },
      {
        className: 'Form 4A',
        subjectName: 'Chemistry Practical',
        parentSubjectName: 'Chemistry',
        teacherEmail: 'eleonore.ndi@demo-secondary.cm',
        teacherName: 'Éléonore Ndi',
        coefficient: '2',
      },
    ],
  },

  marks: {
    kind: 'marks',
    filename: 'daskuul_marks_template.csv',
    columns: [
      { key: 'className', label: 'Class', required: true, hint: 'Existing class name' },
      { key: 'subjectName', label: 'Subject', required: true, hint: 'Assigned subject in class' },
      {
        key: 'sequence',
        label: 'Sequence',
        required: true,
        hint: 'Sequence ID or name (e.g. Sequence 1)',
      },
      {
        key: 'assessmentType',
        label: 'Type',
        required: true,
        hint: 'quiz, test, or exam',
      },
      {
        key: 'assessmentTitle',
        label: 'Assessment title',
        required: true,
        hint: 'e.g. Test 1',
      },
      { key: 'date', label: 'Date', required: true, hint: 'YYYY-MM-DD or DD/MM/YYYY' },
      {
        key: 'studentMatricule',
        label: 'Student matricule',
        required: false,
        hint: 'Preferred student lookup',
      },
      {
        key: 'studentName',
        label: 'Student name',
        required: false,
        hint: 'Full name lookup when matricule is blank',
      },
      {
        key: 'score',
        label: 'Score (/20)',
        required: false,
        hint: '0 to 20 with up to 2 decimals (blank if absent)',
      },
      {
        key: 'absent',
        label: 'Absent',
        required: false,
        hint: 'true/false or ABS',
      },
      {
        key: 'reason',
        label: 'Admin reason',
        required: false,
        hint: 'Required per row or as a batch reason (audited)',
      },
    ],
    sampleRows: [
      {
        className: 'Form 4A',
        subjectName: 'Mathematics',
        sequence: 'Sequence 1',
        assessmentType: 'test',
        assessmentTitle: 'Test 1',
        date: '2026-10-15',
        studentMatricule: 'DSB-2026-001',
        studentName: 'Mercy Bih',
        score: '14.5',
        absent: 'false',
        reason: 'Imported from paper register',
      },
      {
        className: 'Form 4A',
        subjectName: 'Mathematics',
        sequence: 'Sequence 1',
        assessmentType: 'test',
        assessmentTitle: 'Test 1',
        date: '2026-10-15',
        studentMatricule: 'DSB-2026-002',
        studentName: 'Brandon Achu',
        score: '',
        absent: 'true',
        reason: 'Imported from paper register',
      },
    ],
  },

  promotions: {
    kind: 'promotions',
    filename: 'daskuul_promotion_list_template.csv',
    columns: [
      {
        key: 'matricule',
        label: 'Matricule',
        required: false,
        hint: 'Preferred student lookup',
      },
      {
        key: 'firstName',
        label: 'First name',
        required: false,
        hint: 'Required if matricule is omitted',
      },
      {
        key: 'lastName',
        label: 'Last name',
        required: false,
        hint: 'Required if matricule is omitted',
      },
      {
        key: 'dob',
        label: 'Date of birth',
        required: false,
        hint: 'Required if matricule is omitted',
      },
      {
        key: 'currentClass',
        label: 'Current class',
        required: false,
        hint: 'Current class name (helps match student)',
      },
      {
        key: 'targetClass',
        label: 'Target class',
        required: false,
        hint: 'Required for promote or repeat',
      },
      {
        key: 'decision',
        label: 'Decision',
        required: true,
        hint: 'promote, repeat, transfer, or graduate',
      },
    ],
    sampleRows: [
      {
        matricule: 'DSB-2026-001',
        firstName: 'Mercy',
        lastName: 'Bih',
        dob: '2011-05-14',
        currentClass: 'Form 4A',
        targetClass: 'Form 5A',
        decision: 'promote',
      },
      {
        matricule: 'DSB-2026-002',
        firstName: 'Brandon',
        lastName: 'Achu',
        dob: '2011-03-22',
        currentClass: 'Form 4A',
        targetClass: 'Form 4A',
        decision: 'repeat',
      },
    ],
  },
};

export function buildTemplateCsv(kind: CsvImportKind): string {
  const spec = CSV_TEMPLATES[kind];
  const headers = spec.columns.map((c) => c.key);
  return serializeCsv(headers, spec.sampleRows);
}
