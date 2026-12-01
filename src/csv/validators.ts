import type {
  AcademicYearDoc,
  AssessmentDoc,
  AssessmentType,
  ClassDoc,
  ClassSubjectDoc,
  StudentDoc,
  StudentStatus,
  SubjectDoc,
  TeacherDoc,
  TeacherStatus,
} from '../types/models';
import {
  getColumnValue,
  isValidEmailAddress,
  normalizeText,
  parseBooleanFlag,
  parseFlexibleDate,
  parseScoreValue,
  serializeCsv,
  type RawCsvRow,
} from './csvCore';
import { CSV_TEMPLATES, type CsvImportKind } from './templates';

export const UNASSIGNED_TEACHER_ID = 'unassigned';

export interface CsvSchoolContext {
  readonly activeYear: AcademicYearDoc | null;
  readonly classes: readonly ClassDoc[];
  readonly subjects: readonly SubjectDoc[];
  readonly classSubjects: readonly ClassSubjectDoc[];
  readonly students: readonly StudentDoc[];
  readonly teachers: readonly TeacherDoc[];
  readonly assessments: readonly AssessmentDoc[];
}

export interface ValidatedStudentRow {
  readonly firstName: string;
  readonly lastName: string;
  readonly dob: string;
  readonly gender: string;
  readonly classId: string;
  readonly className: string;
  readonly matricule?: string;
  readonly status: StudentStatus;
}

export interface ValidatedTeacherRow {
  readonly firstName: string;
  readonly lastName: string;
  readonly email?: string;
  readonly phone?: string;
  readonly status: TeacherStatus;
}

export interface ValidatedAssignmentRow {
  readonly classId: string;
  readonly className: string;
  readonly subjectName: string;
  readonly existingSubjectId?: string;
  readonly parentSubjectName?: string;
  readonly existingParentSubjectId?: string;
  readonly teacherId: string;
  readonly teacherLabel: string;
  readonly coefficient: number;
  readonly yearId: string;
  readonly existingClassSubjectId?: string;
  readonly action: 'create' | 'update';
}

export interface ValidatedMarkRow {
  readonly classId: string;
  readonly className: string;
  readonly subjectName: string;
  readonly classSubjectId: string;
  readonly teacherOfRecord: string;
  readonly sequenceId: string;
  readonly sequenceLabel: string;
  readonly assessmentId?: string;
  readonly assessmentType: AssessmentType;
  readonly assessmentTitle: string;
  readonly date: string;
  readonly studentId: string;
  readonly studentLabel: string;
  readonly score: number | null;
  readonly absent: boolean;
  readonly reason: string;
}

export type PromotionDecision = 'promote' | 'repeat' | 'transfer' | 'graduate';

export interface ValidatedPromotionRow {
  readonly studentId: string;
  readonly studentLabel: string;
  readonly matricule?: string;
  readonly currentClassId: string;
  readonly currentClassName: string;
  readonly targetClassId: string;
  readonly targetClassName: string;
  readonly decision: PromotionDecision;
  readonly nextStatus: StudentStatus;
}

export interface PreviewRow<TData> {
  readonly rowNumber: number;
  readonly raw: Record<string, string>;
  readonly display: Record<string, string>;
  readonly valid: boolean;
  readonly problems: readonly string[];
  readonly parsed?: TData;
}

export interface ValidationSummary<TData> {
  readonly kind: CsvImportKind;
  readonly totalRows: number;
  readonly validCount: number;
  readonly problemCount: number;
  readonly rows: readonly PreviewRow<TData>[];
}

function buildStudentIdentityKey(
  firstName: string,
  lastName: string,
  dob: string,
  classId: string
): string {
  return `${normalizeText(firstName)}|${normalizeText(lastName)}|${dob.trim()}|${classId}`;
}

function resolveClassByName(classes: readonly ClassDoc[], rawName: string): ClassDoc | undefined {
  const target = normalizeText(rawName);
  if (!target) return undefined;
  return classes.find((c) => normalizeText(c.name) === target);
}

function resolveSubjectByName(
  subjects: readonly SubjectDoc[],
  rawName: string,
  parentSubjectId?: string
): SubjectDoc | undefined {
  const target = normalizeText(rawName);
  if (!target) return undefined;
  if (parentSubjectId) {
    const exactChild = subjects.find(
      (s) => normalizeText(s.name) === target && s.parentSubjectId === parentSubjectId
    );
    if (exactChild) return exactChild;
  }
  return subjects.find((s) => normalizeText(s.name) === target);
}

function resolveTeacher(
  teachers: readonly TeacherDoc[],
  email: string,
  fullName: string
): { readonly teacher?: TeacherDoc; readonly error?: string } {
  const normEmail = normalizeText(email);
  if (normEmail) {
    const byEmail = teachers.find((t) => t.email && normalizeText(t.email) === normEmail);
    if (byEmail) {
      return { teacher: byEmail };
    }
    if (!fullName.trim()) {
      return { error: `Teacher not found (${email})` };
    }
  }

  const normName = normalizeText(fullName);
  if (!normName) {
    return { error: 'Missing teacher email or teacher name' };
  }

  const matches = teachers.filter(
    (t) =>
      normalizeText(`${t.firstName} ${t.lastName}`) === normName ||
      normalizeText(`${t.lastName} ${t.firstName}`) === normName
  );
  if (matches.length === 1) {
    return { teacher: matches[0] };
  }
  if (matches.length > 1) {
    return { error: 'Multiple teachers match this name; provide teacherEmail' };
  }
  return { error: `Teacher not found (${fullName})` };
}

function resolveSequence(
  activeYear: AcademicYearDoc,
  rawSequence: string
): { readonly id: string; readonly label: string } | null {
  const trimmed = rawSequence.trim();
  const norm = normalizeText(trimmed);
  if (!norm) return null;

  const byId = activeYear.sequences.find((s) => normalizeText(s.id) === norm);
  if (byId) {
    return { id: byId.id, label: `Sequence ${byId.order}` };
  }

  const ordered = [...activeYear.sequences].sort((a, b) => a.order - b.order);
  for (const seq of ordered) {
    const term = activeYear.terms.find((t) => t.id === seq.termId);
    const termLabel = term ? `term ${term.order}` : '';
    const candidates = [
      `sequence ${seq.order}`,
      `seq ${seq.order}`,
      `s${seq.order}`,
      `${seq.order}`,
      termLabel ? `${termLabel} sequence ${seq.order}` : '',
      termLabel ? `${termLabel} - sequence ${seq.order}` : '',
    ].filter(Boolean);

    if (candidates.some((c) => normalizeText(c) === norm)) {
      return {
        id: seq.id,
        label: term ? `Term ${term.order} · Sequence ${seq.order}` : `Sequence ${seq.order}`,
      };
    }
  }

  return null;
}

export function validateStudentsCsv(
  rawRows: readonly RawCsvRow[],
  ctx: CsvSchoolContext
): ValidationSummary<ValidatedStudentRow> {
  const existingMatricules = new Set<string>();
  const existingIdentityKeys = new Set<string>();

  for (const student of ctx.students) {
    if (student.matricule && student.matricule.trim().length > 0) {
      existingMatricules.add(normalizeText(student.matricule));
    }
    const normalizedDob = parseFlexibleDate(student.dob) ?? student.dob.trim();
    existingIdentityKeys.add(
      buildStudentIdentityKey(student.firstName, student.lastName, normalizedDob, student.classId)
    );
  }

  const seenMatricules = new Set<string>();
  const seenIdentityKeys = new Set<string>();
  const previewRows: PreviewRow<ValidatedStudentRow>[] = [];

  for (const row of rawRows) {
    const firstName = getColumnValue(row.values, ['firstName', 'first_name', 'givenName']);
    const lastName = getColumnValue(row.values, ['lastName', 'last_name', 'surname', 'familyName']);
    const rawDob = getColumnValue(row.values, ['dob', 'dateOfBirth', 'date_of_birth', 'birthDate']);
    const gender = getColumnValue(row.values, ['gender', 'sex']);
    const className = getColumnValue(row.values, ['className', 'class', 'class_name']);
    const matricule = getColumnValue(row.values, ['matricule', 'studentId', 'registrationNumber']);
    const rawStatus = getColumnValue(row.values, ['status']);

    const problems: string[] = [];

    if (!firstName) {
      problems.push('Missing first name');
    } else if (firstName.length > 100) {
      problems.push('First name is too long (max 100 characters)');
    }

    if (!lastName) {
      problems.push('Missing last name');
    } else if (lastName.length > 100) {
      problems.push('Last name is too long (max 100 characters)');
    }

    let parsedDob: string | null = null;
    if (!rawDob) {
      problems.push('Missing date of birth');
    } else {
      parsedDob = parseFlexibleDate(rawDob);
      if (!parsedDob) {
        problems.push('Invalid date of birth (use YYYY-MM-DD or DD/MM/YYYY)');
      }
    }

    if (!gender) {
      problems.push('Missing gender');
    } else if (gender.length > 32) {
      problems.push('Gender is too long (max 32 characters)');
    }

    const matchedClass = className ? resolveClassByName(ctx.classes, className) : undefined;
    if (!className) {
      problems.push('Missing class');
    } else if (!matchedClass) {
      problems.push('Class not found');
    }

    if (matricule.length > 64) {
      problems.push('Matricule is too long (max 64 characters)');
    }

    let status: StudentStatus = 'active';
    if (rawStatus) {
      const normStatus = normalizeText(rawStatus);
      if (normStatus === 'active' || normStatus === 'inactive' || normStatus === 'transferred') {
        status = normStatus;
      } else {
        problems.push('Status must be active, inactive, or transferred');
      }
    }

    // Duplicate detection: by matricule first, otherwise name + date of birth + class
    const normMatricule = matricule ? normalizeText(matricule) : '';
    if (normMatricule) {
      if (existingMatricules.has(normMatricule)) {
        problems.push('Matricule already exists');
      } else if (seenMatricules.has(normMatricule)) {
        problems.push('Duplicate matricule in this CSV');
      }
    } else if (firstName && lastName && parsedDob && matchedClass) {
      const identityKey = buildStudentIdentityKey(firstName, lastName, parsedDob, matchedClass.id);
      if (existingIdentityKeys.has(identityKey)) {
        problems.push('Duplicate student (same name, date of birth and class)');
      } else if (seenIdentityKeys.has(identityKey)) {
        problems.push('Duplicate student in this CSV');
      }
    }

    const valid = problems.length === 0 && matchedClass !== undefined && parsedDob !== null;

    if (valid && matchedClass && parsedDob) {
      if (normMatricule) {
        seenMatricules.add(normMatricule);
      }
      seenIdentityKeys.add(
        buildStudentIdentityKey(firstName, lastName, parsedDob, matchedClass.id)
      );
    }

    previewRows.push({
      rowNumber: row.rowNumber,
      raw: row.values,
      display: {
        name: [firstName, lastName].filter(Boolean).join(' ') || '—',
        className: matchedClass?.name ?? (className || '—'),
        matricule: matricule || '—',
        dob: parsedDob ?? (rawDob || '—'),
      },
      valid,
      problems,
      parsed:
        valid && matchedClass && parsedDob
          ? {
              firstName,
              lastName,
              dob: parsedDob,
              gender,
              classId: matchedClass.id,
              className: matchedClass.name,
              matricule: matricule || undefined,
              status,
            }
          : undefined,
    });
  }

  const validCount = previewRows.filter((r) => r.valid).length;
  return {
    kind: 'students',
    totalRows: previewRows.length,
    validCount,
    problemCount: previewRows.length - validCount,
    rows: previewRows,
  };
}

export function validateTeachersCsv(
  rawRows: readonly RawCsvRow[],
  ctx: CsvSchoolContext
): ValidationSummary<ValidatedTeacherRow> {
  const existingEmails = new Set<string>();
  const existingNames = new Set<string>();

  for (const teacher of ctx.teachers) {
    if (teacher.email && teacher.email.trim().length > 0) {
      existingEmails.add(normalizeText(teacher.email));
    }
    const key = `${normalizeText(teacher.firstName)}|${normalizeText(teacher.lastName)}|${normalizeText(teacher.phone ?? '')}`;
    existingNames.add(key);
  }

  const seenEmails = new Set<string>();
  const seenNames = new Set<string>();
  const previewRows: PreviewRow<ValidatedTeacherRow>[] = [];

  for (const row of rawRows) {
    const firstName = getColumnValue(row.values, ['firstName', 'first_name', 'givenName']);
    const lastName = getColumnValue(row.values, ['lastName', 'last_name', 'surname', 'familyName']);
    const email = getColumnValue(row.values, ['email', 'emailAddress']);
    const phone = getColumnValue(row.values, ['phone', 'phoneNumber', 'telephone']);
    const rawStatus = getColumnValue(row.values, ['status']);

    const problems: string[] = [];

    if (!firstName) {
      problems.push('Missing first name');
    } else if (firstName.length > 100) {
      problems.push('First name is too long (max 100 characters)');
    }

    if (!lastName) {
      problems.push('Missing last name');
    } else if (lastName.length > 100) {
      problems.push('Last name is too long (max 100 characters)');
    }

    if (email && !isValidEmailAddress(email)) {
      problems.push('Invalid email address');
    }

    if (phone.length > 40) {
      problems.push('Phone number is too long (max 40 characters)');
    }

    let status: TeacherStatus = 'active';
    if (rawStatus) {
      const normStatus = normalizeText(rawStatus);
      if (normStatus === 'active' || normStatus === 'inactive') {
        status = normStatus;
      } else {
        problems.push('Status must be active or inactive');
      }
    }

    const normEmail = email ? normalizeText(email) : '';
    const nameKey = `${normalizeText(firstName)}|${normalizeText(lastName)}|${normalizeText(phone)}`;

    if (normEmail) {
      if (existingEmails.has(normEmail)) {
        problems.push('Teacher email already exists');
      } else if (seenEmails.has(normEmail)) {
        problems.push('Duplicate teacher email in this CSV');
      }
    } else if (firstName && lastName) {
      if (existingNames.has(nameKey)) {
        problems.push('Duplicate teacher (same name and phone)');
      } else if (seenNames.has(nameKey)) {
        problems.push('Duplicate teacher in this CSV');
      }
    }

    const valid = problems.length === 0;
    if (valid) {
      if (normEmail) {
        seenEmails.add(normEmail);
      }
      seenNames.add(nameKey);
    }

    previewRows.push({
      rowNumber: row.rowNumber,
      raw: row.values,
      display: {
        name: [firstName, lastName].filter(Boolean).join(' ') || '—',
        email: email || '—',
        phone: phone || '—',
        status,
      },
      valid,
      problems,
      parsed: valid
        ? {
            firstName,
            lastName,
            email: email || undefined,
            phone: phone || undefined,
            status,
          }
        : undefined,
    });
  }

  const validCount = previewRows.filter((r) => r.valid).length;
  return {
    kind: 'teachers',
    totalRows: previewRows.length,
    validCount,
    problemCount: previewRows.length - validCount,
    rows: previewRows,
  };
}

export function validateAssignmentsCsv(
  rawRows: readonly RawCsvRow[],
  ctx: CsvSchoolContext
): ValidationSummary<ValidatedAssignmentRow> {
  const seenKeys = new Set<string>();
  const previewRows: PreviewRow<ValidatedAssignmentRow>[] = [];
  const activeYearId = ctx.activeYear?.id ?? null;

  for (const row of rawRows) {
    const className = getColumnValue(row.values, ['className', 'class', 'class_name']);
    const subjectName = getColumnValue(row.values, ['subjectName', 'subject', 'subject_name']);
    const parentSubjectName = getColumnValue(row.values, [
      'parentSubjectName',
      'parentSubject',
      'parent_subject',
    ]);
    const teacherEmail = getColumnValue(row.values, ['teacherEmail', 'teacher_email', 'email']);
    const teacherName = getColumnValue(row.values, ['teacherName', 'teacher', 'teacher_name']);
    const rawCoef = getColumnValue(row.values, ['coefficient', 'coef', 'weight']);

    const problems: string[] = [];

    if (!activeYearId) {
      problems.push('Set up an active academic year first');
    }

    const matchedClass = className ? resolveClassByName(ctx.classes, className) : undefined;
    if (!className) {
      problems.push('Missing class');
    } else if (!matchedClass) {
      problems.push('Class not found');
    }

    if (!subjectName) {
      problems.push('Missing subject name');
    } else if (subjectName.length > 120) {
      problems.push('Subject name is too long (max 120 characters)');
    }

    if (parentSubjectName.length > 120) {
      problems.push('Parent subject name is too long (max 120 characters)');
    } else if (
      parentSubjectName &&
      normalizeText(parentSubjectName) === normalizeText(subjectName)
    ) {
      problems.push('Parent subject cannot be the same as subject');
    }

    const teacherMatch = resolveTeacher(ctx.teachers, teacherEmail, teacherName);
    if (teacherMatch.error) {
      problems.push(teacherMatch.error);
    }

    let coefficient = 0;
    if (!rawCoef) {
      problems.push('Missing coefficient');
    } else if (!/^\d+(?:\.\d{1,2})?$/.test(rawCoef)) {
      problems.push('Coefficient must be a number greater than 0 and up to 20');
    } else {
      coefficient = Number(rawCoef);
      if (!Number.isFinite(coefficient) || coefficient <= 0 || coefficient > 20) {
        problems.push('Coefficient must be greater than 0 and up to 20');
      }
    }

    const existingParent = parentSubjectName
      ? resolveSubjectByName(ctx.subjects, parentSubjectName)
      : undefined;
    const existingSubject = subjectName
      ? resolveSubjectByName(ctx.subjects, subjectName, existingParent?.id)
      : undefined;

    const existingAssignment =
      matchedClass && existingSubject && activeYearId
        ? ctx.classSubjects.find(
            (cs) =>
              cs.classId === matchedClass.id &&
              cs.subjectId === existingSubject.id &&
              cs.yearId === activeYearId
          )
        : undefined;

    const dedupeKey =
      matchedClass && subjectName
        ? `${matchedClass.id}|${normalizeText(subjectName)}|${normalizeText(parentSubjectName)}`
        : '';

    if (dedupeKey && seenKeys.has(dedupeKey)) {
      problems.push('Duplicate class and subject row in this CSV');
    } else if (
      existingAssignment &&
      teacherMatch.teacher &&
      existingAssignment.teacherId === teacherMatch.teacher.id &&
      existingAssignment.coefficient === coefficient
    ) {
      problems.push('Assignment already exists with the same teacher and coefficient');
    }

    const valid =
      problems.length === 0 &&
      activeYearId !== null &&
      matchedClass !== undefined &&
      teacherMatch.teacher !== undefined;

    if (valid && dedupeKey) {
      seenKeys.add(dedupeKey);
    }

    const teacherLabel = teacherMatch.teacher
      ? `${teacherMatch.teacher.firstName} ${teacherMatch.teacher.lastName}`
      : teacherName || teacherEmail || '—';

    previewRows.push({
      rowNumber: row.rowNumber,
      raw: row.values,
      display: {
        className: matchedClass?.name ?? (className || '—'),
        subjectName: parentSubjectName ? `${subjectName} (${parentSubjectName})` : subjectName || '—',
        teacher: teacherLabel,
        coefficient: rawCoef || '—',
      },
      valid,
      problems,
      parsed:
        valid && activeYearId && matchedClass && teacherMatch.teacher
          ? {
              classId: matchedClass.id,
              className: matchedClass.name,
              subjectName,
              existingSubjectId: existingSubject?.id,
              parentSubjectName: parentSubjectName || undefined,
              existingParentSubjectId: existingParent?.id,
              teacherId: teacherMatch.teacher.id,
              teacherLabel,
              coefficient,
              yearId: activeYearId,
              existingClassSubjectId: existingAssignment?.id,
              action: existingAssignment ? 'update' : 'create',
            }
          : undefined,
    });
  }

  const validCount = previewRows.filter((r) => r.valid).length;
  return {
    kind: 'assignments',
    totalRows: previewRows.length,
    validCount,
    problemCount: previewRows.length - validCount,
    rows: previewRows,
  };
}

export function validateMarksCsv(
  rawRows: readonly RawCsvRow[],
  ctx: CsvSchoolContext,
  defaultAdminReason = ''
): ValidationSummary<ValidatedMarkRow> {
  const seenKeys = new Set<string>();
  const previewRows: PreviewRow<ValidatedMarkRow>[] = [];
  const activeYear = ctx.activeYear;

  for (const row of rawRows) {
    const className = getColumnValue(row.values, ['className', 'class', 'class_name']);
    const subjectName = getColumnValue(row.values, ['subjectName', 'subject', 'subject_name']);
    const rawSequence = getColumnValue(row.values, ['sequence', 'sequenceId', 'period']);
    const rawType = getColumnValue(row.values, ['assessmentType', 'type']);
    const assessmentTitle = getColumnValue(row.values, ['assessmentTitle', 'title', 'assessment']);
    const rawDate = getColumnValue(row.values, ['date', 'assessmentDate']);
    const studentMatricule = getColumnValue(row.values, ['studentMatricule', 'matricule']);
    const studentName = getColumnValue(row.values, ['studentName', 'student', 'name']);
    const rawScore = getColumnValue(row.values, ['score', 'mark']);
    const rawAbsent = getColumnValue(row.values, ['absent', 'abs']);
    const rowReason = getColumnValue(row.values, ['reason', 'adminReason']);

    const problems: string[] = [];

    if (!activeYear) {
      problems.push('Set up an active academic year first');
    }

    const matchedClass = className ? resolveClassByName(ctx.classes, className) : undefined;
    if (!className) {
      problems.push('Missing class');
    } else if (!matchedClass) {
      problems.push('Class not found');
    }

    const matchedSubject = subjectName ? resolveSubjectByName(ctx.subjects, subjectName) : undefined;
    if (!subjectName) {
      problems.push('Missing subject');
    } else if (!matchedSubject) {
      problems.push('Subject not found');
    }

    const classSubject =
      matchedClass && matchedSubject
        ? ctx.classSubjects.find(
            (cs) =>
              cs.classId === matchedClass.id &&
              cs.subjectId === matchedSubject.id &&
              (!activeYear || cs.yearId === activeYear.id)
          )
        : undefined;

    if (matchedClass && matchedSubject && !classSubject) {
      problems.push('Subject is not assigned to this class');
    } else if (classSubject && classSubject.teacherId === UNASSIGNED_TEACHER_ID) {
      problems.push('Assign a teacher to this class-subject before importing marks');
    }

    const matchedSequence =
      activeYear && rawSequence ? resolveSequence(activeYear, rawSequence) : null;
    if (!rawSequence) {
      problems.push('Missing sequence');
    } else if (activeYear && !matchedSequence) {
      problems.push('Sequence not found in active academic year');
    }

    let assessmentType: AssessmentType | null = null;
    const normType = normalizeText(rawType);
    if (normType === 'quiz' || normType === 'test' || normType === 'exam') {
      assessmentType = normType;
    } else {
      problems.push('Assessment type must be quiz, test, or exam');
    }

    if (!assessmentTitle) {
      problems.push('Missing assessment title');
    } else if (assessmentTitle.length > 200) {
      problems.push('Assessment title is too long (max 200 characters)');
    }

    const parsedDate = rawDate ? parseFlexibleDate(rawDate) : null;
    if (!rawDate) {
      problems.push('Missing assessment date');
    } else if (!parsedDate) {
      problems.push('Invalid assessment date (use YYYY-MM-DD or DD/MM/YYYY)');
    }

    // Check existing assessment lock status
    const existingAssessment =
      classSubject && matchedSequence && assessmentType && assessmentTitle
        ? ctx.assessments.find(
            (a) =>
              a.classSubjectId === classSubject.id &&
              a.sequenceId === matchedSequence.id &&
              a.type === assessmentType &&
              normalizeText(a.title) === normalizeText(assessmentTitle)
          )
        : undefined;

    if (existingAssessment && existingAssessment.status === 'submitted') {
      problems.push('Assessment is submitted (locked); unlock it before importing marks');
    }

    // Student resolution scoped to class
    let matchedStudent: StudentDoc | undefined;
    if (matchedClass) {
      const classStudents = ctx.students.filter((s) => s.classId === matchedClass.id);
      if (studentMatricule) {
        const normMat = normalizeText(studentMatricule);
        matchedStudent = classStudents.find(
          (s) => s.matricule && normalizeText(s.matricule) === normMat
        );
        if (!matchedStudent) {
          problems.push(`Student not found in ${matchedClass.name} (${studentMatricule})`);
        }
      } else if (studentName) {
        const normStudent = normalizeText(studentName);
        const matches = classStudents.filter(
          (s) =>
            normalizeText(`${s.firstName} ${s.lastName}`) === normStudent ||
            normalizeText(`${s.lastName} ${s.firstName}`) === normStudent
        );
        if (matches.length === 1) {
          matchedStudent = matches[0];
        } else if (matches.length > 1) {
          problems.push('Multiple students match this name; provide studentMatricule');
        } else {
          problems.push(`Student not found in ${matchedClass.name} (${studentName})`);
        }
      } else {
        problems.push('Missing student matricule or student name');
      }
    }

    // Score & absent parsing (absent=true requires score=null)
    const absentFromScore = normalizeText(rawScore) === 'abs' || normalizeText(rawScore) === 'absent';
    const parsedAbsent = absentFromScore ? true : parseBooleanFlag(rawAbsent);
    let score: number | null = null;
    let absent = false;

    if (parsedAbsent === null) {
      problems.push('Absent must be true, false, yes, no, or ABS');
    } else if (parsedAbsent) {
      absent = true;
      score = null;
      if (!absentFromScore && rawScore.trim().length > 0) {
        problems.push('Absent rows must leave score empty');
      }
    } else {
      absent = false;
      const scoreResult = parseScoreValue(rawScore);
      if (!scoreResult.ok) {
        problems.push(scoreResult.reason);
      } else {
        score = scoreResult.score;
      }
    }

    const effectiveReason = (rowReason || defaultAdminReason).trim();
    if (!effectiveReason) {
      problems.push('Admin reason is required for CSV mark imports');
    } else if (effectiveReason.length > 500) {
      problems.push('Reason is too long (max 500 characters)');
    }

    const dedupeKey =
      classSubject && matchedSequence && assessmentType && assessmentTitle && matchedStudent
        ? `${classSubject.id}|${matchedSequence.id}|${assessmentType}|${normalizeText(assessmentTitle)}|${matchedStudent.id}`
        : '';

    if (dedupeKey && seenKeys.has(dedupeKey)) {
      problems.push('Duplicate mark for this student in the same assessment');
    }

    const valid =
      problems.length === 0 &&
      matchedClass !== undefined &&
      matchedSubject !== undefined &&
      classSubject !== undefined &&
      matchedSequence !== null &&
      assessmentType !== null &&
      parsedDate !== null &&
      matchedStudent !== undefined;

    if (valid && dedupeKey) {
      seenKeys.add(dedupeKey);
    }

    const studentLabel = matchedStudent
      ? `${matchedStudent.firstName} ${matchedStudent.lastName}`
      : studentName || studentMatricule || '—';

    previewRows.push({
      rowNumber: row.rowNumber,
      raw: row.values,
      display: {
        student: studentLabel,
        assessment: [matchedClass?.name ?? className, matchedSubject?.name ?? subjectName, assessmentTitle]
          .filter(Boolean)
          .join(' · ') || '—',
        score: absent ? 'ABS' : score !== null ? score.toFixed(2) : rawScore || '—',
        sequence: matchedSequence?.label ?? (rawSequence || '—'),
      },
      valid,
      problems,
      parsed:
        valid &&
        matchedClass &&
        matchedSubject &&
        classSubject &&
        matchedSequence &&
        assessmentType &&
        parsedDate &&
        matchedStudent
          ? {
              classId: matchedClass.id,
              className: matchedClass.name,
              subjectName: matchedSubject.name,
              classSubjectId: classSubject.id,
              teacherOfRecord: classSubject.teacherId,
              sequenceId: matchedSequence.id,
              sequenceLabel: matchedSequence.label,
              assessmentId: existingAssessment?.id,
              assessmentType,
              assessmentTitle,
              date: parsedDate,
              studentId: matchedStudent.id,
              studentLabel,
              score,
              absent,
              reason: effectiveReason,
            }
          : undefined,
    });
  }

  const validCount = previewRows.filter((r) => r.valid).length;
  return {
    kind: 'marks',
    totalRows: previewRows.length,
    validCount,
    problemCount: previewRows.length - validCount,
    rows: previewRows,
  };
}

export function validatePromotionsCsv(
  rawRows: readonly RawCsvRow[],
  ctx: CsvSchoolContext
): ValidationSummary<ValidatedPromotionRow> {
  const seenStudentIds = new Set<string>();
  const classesById = new Map(ctx.classes.map((c) => [c.id, c]));
  const previewRows: PreviewRow<ValidatedPromotionRow>[] = [];

  for (const row of rawRows) {
    const matricule = getColumnValue(row.values, ['matricule', 'studentMatricule']);
    const firstName = getColumnValue(row.values, ['firstName', 'first_name']);
    const lastName = getColumnValue(row.values, ['lastName', 'last_name']);
    const rawDob = getColumnValue(row.values, ['dob', 'dateOfBirth', 'date_of_birth']);
    const currentClassName = getColumnValue(row.values, ['currentClass', 'current_class', 'fromClass']);
    const targetClassName = getColumnValue(row.values, ['targetClass', 'target_class', 'nextClass', 'toClass']);
    const rawDecision = getColumnValue(row.values, ['decision', 'action', 'outcome', 'status']);

    const problems: string[] = [];

    // Locate student by matricule first, else firstName + lastName + dob + currentClass
    let matchedStudent: StudentDoc | undefined;
    if (matricule) {
      const normMat = normalizeText(matricule);
      matchedStudent = ctx.students.find(
        (s) => s.matricule && normalizeText(s.matricule) === normMat
      );
      if (!matchedStudent) {
        problems.push(`Student not found (${matricule})`);
      }
    } else {
      const parsedDob = rawDob ? parseFlexibleDate(rawDob) : null;
      const currentClass = currentClassName
        ? resolveClassByName(ctx.classes, currentClassName)
        : undefined;

      if (!firstName || !lastName || !parsedDob || !currentClass) {
        problems.push(
          'Provide matricule, or firstName, lastName, valid dob, and currentClass to match student'
        );
      } else {
        const key = buildStudentIdentityKey(firstName, lastName, parsedDob, currentClass.id);
        matchedStudent = ctx.students.find((s) => {
          const sDob = parseFlexibleDate(s.dob) ?? s.dob.trim();
          return buildStudentIdentityKey(s.firstName, s.lastName, sDob, s.classId) === key;
        });
        if (!matchedStudent) {
          problems.push('Student not found');
        }
      }
    }

    // Parse decision
    const normDecision = normalizeText(rawDecision);
    let decision: PromotionDecision | null = null;
    if (normDecision === 'promote' || normDecision === 'promoted') {
      decision = 'promote';
    } else if (normDecision === 'repeat' || normDecision === 'repeated') {
      decision = 'repeat';
    } else if (normDecision === 'transfer' || normDecision === 'transferred') {
      decision = 'transfer';
    } else if (
      normDecision === 'graduate' ||
      normDecision === 'graduated' ||
      normDecision === 'inactive'
    ) {
      decision = 'graduate';
    } else {
      problems.push('Decision must be promote, repeat, transfer, or graduate');
    }

    let targetClass: ClassDoc | undefined;
    if (decision === 'promote' || decision === 'repeat') {
      if (!targetClassName) {
        problems.push('Target class is required for promote or repeat');
      } else {
        targetClass = resolveClassByName(ctx.classes, targetClassName);
        if (!targetClass) {
          problems.push('Target class not found');
        } else if (decision === 'promote' && matchedStudent && targetClass.id === matchedStudent.classId) {
          problems.push('Target class matches current class; use decision "repeat" instead');
        }
      }
    }

    if (matchedStudent && seenStudentIds.has(matchedStudent.id)) {
      problems.push('Duplicate student in this promotion list');
    }

    const valid = problems.length === 0 && matchedStudent !== undefined && decision !== null;
    if (valid && matchedStudent) {
      seenStudentIds.add(matchedStudent.id);
    }

    const currentClassObj = matchedStudent ? classesById.get(matchedStudent.classId) : undefined;
    const resolvedTargetClassId = targetClass?.id ?? matchedStudent?.classId ?? '';
    const resolvedTargetClassName =
      targetClass?.name ?? currentClassObj?.name ?? (targetClassName || '—');
    const nextStatus: StudentStatus =
      decision === 'transfer' ? 'transferred' : decision === 'graduate' ? 'inactive' : 'active';

    const studentLabel = matchedStudent
      ? `${matchedStudent.firstName} ${matchedStudent.lastName}`
      : [firstName, lastName].filter(Boolean).join(' ') || matricule || '—';

    previewRows.push({
      rowNumber: row.rowNumber,
      raw: row.values,
      display: {
        student: studentLabel,
        currentClass: currentClassObj?.name ?? (currentClassName || '—'),
        targetClass:
          decision === 'transfer' || decision === 'graduate'
            ? '—'
            : resolvedTargetClassName,
        decision: decision ?? (rawDecision || '—'),
      },
      valid,
      problems,
      parsed:
        valid && matchedStudent && decision
          ? {
              studentId: matchedStudent.id,
              studentLabel,
              matricule: matchedStudent.matricule,
              currentClassId: matchedStudent.classId,
              currentClassName: currentClassObj?.name ?? matchedStudent.classId,
              targetClassId: resolvedTargetClassId,
              targetClassName: resolvedTargetClassName,
              decision,
              nextStatus,
            }
          : undefined,
    });
  }

  const validCount = previewRows.filter((r) => r.valid).length;
  return {
    kind: 'promotions',
    totalRows: previewRows.length,
    validCount,
    problemCount: previewRows.length - validCount,
    rows: previewRows,
  };
}

export function buildErrorReportCsv<TData>(
  kind: CsvImportKind,
  rows: readonly PreviewRow<TData>[]
): string {
  const templateHeaders = CSV_TEMPLATES[kind].columns.map((c) => c.key);
  const headers = ['rowNumber', ...templateHeaders, 'problem'];
  const problemRows = rows
    .filter((row) => !row.valid)
    .map((row) => {
      const record: Record<string, string | number> = {
        rowNumber: row.rowNumber,
        problem: row.problems.join('; '),
      };
      for (const col of templateHeaders) {
        record[col] = getColumnValue(row.raw, [col]);
      }
      return record;
    });

  return serializeCsv(headers, problemRows);
}
