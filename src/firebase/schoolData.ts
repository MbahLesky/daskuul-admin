import {
  Timestamp,
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './config';
import {
  buildAuditLogOperation,
  commitBatchOperations,
  type AuditActor,
  type BatchOperation,
} from './batch';
import {
  DEFAULT_SCHOOL_SETTINGS,
  academicYearFromDoc,
  assessmentFromDoc,
  attendanceRecordFromDoc,
  attendanceSessionFromDoc,
  classFromDoc,
  classSubjectFromDoc,
  levelFromDoc,
  linkCodeFromDoc,
  markFromDoc,
  schoolFromDoc,
  studentFromDoc,
  subjectFromDoc,
  teacherFromDoc,
} from '../types/converters';
import type {
  AcademicYearDoc,
  AssessmentDoc,
  AttendanceRecordDoc,
  AttendanceSessionDoc,
  ClassDoc,
  ClassSubjectDoc,
  LevelDoc,
  LinkCodeDoc,
  MarkDoc,
  SchoolDoc,
  SchoolSection,
  StudentDoc,
  SubjectDoc,
  TeacherDoc,
} from '../types/models';
import {
  normalizeText,
  type ValidatedAssignmentRow,
  type ValidatedMarkRow,
  type ValidatedPromotionRow,
  type ValidatedStudentRow,
  type ValidatedTeacherRow,
} from '../csv';

export interface SchoolWorkspaceData {
  readonly school: SchoolDoc | null;
  readonly years: AcademicYearDoc[];
  readonly levels: LevelDoc[];
  readonly classes: ClassDoc[];
  readonly subjects: SubjectDoc[];
  readonly classSubjects: ClassSubjectDoc[];
  readonly students: StudentDoc[];
  readonly teachers: TeacherDoc[];
  readonly assessments: AssessmentDoc[];
}

export const EMPTY_SCHOOL_WORKSPACE: SchoolWorkspaceData = {
  school: null,
  years: [],
  levels: [],
  classes: [],
  subjects: [],
  classSubjects: [],
  students: [],
  teachers: [],
  assessments: [],
};

export function subscribeSchoolWorkspace(
  schoolId: string,
  onUpdate: (data: SchoolWorkspaceData) => void,
  onError: (err: Error) => void
): Unsubscribe {
  let state: SchoolWorkspaceData = { ...EMPTY_SCHOOL_WORKSPACE };
  let active = true;
  const loaded = new Set<string>();
  const required = [
    'school',
    'years',
    'levels',
    'classes',
    'subjects',
    'classSubjects',
    'students',
    'teachers',
    'assessments',
  ];

  const emitIfReady = (key: string) => {
    if (!active) return;
    loaded.add(key);
    if (loaded.size >= required.length) {
      onUpdate({ ...state });
    }
  };

  const handleErr = (err: Error) => {
    if (!active) return;
    onError(err);
  };

  const unsubs: Unsubscribe[] = [
    onSnapshot(
      doc(db, 'schools', schoolId),
      (snap) => {
        state = {
          ...state,
          school: snap.exists() ? schoolFromDoc(snap.id, snap.data()) : null,
        };
        emitIfReady('school');
      },
      handleErr
    ),
    onSnapshot(
      collection(db, 'schools', schoolId, 'years'),
      (snap) => {
        state = {
          ...state,
          years: snap.docs
            .map((d) => academicYearFromDoc(d.id, d.data()))
            .sort((a, b) => b.startDate.localeCompare(a.startDate)),
        };
        emitIfReady('years');
      },
      handleErr
    ),
    onSnapshot(
      collection(db, 'schools', schoolId, 'levels'),
      (snap) => {
        state = {
          ...state,
          levels: snap.docs
            .map((d) => levelFromDoc(d.id, d.data()))
            .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
        };
        emitIfReady('levels');
      },
      handleErr
    ),
    onSnapshot(
      collection(db, 'schools', schoolId, 'classes'),
      (snap) => {
        state = {
          ...state,
          classes: snap.docs
            .map((d) => classFromDoc(d.id, d.data()))
            .sort((a, b) => a.name.localeCompare(b.name)),
        };
        emitIfReady('classes');
      },
      handleErr
    ),
    onSnapshot(
      collection(db, 'schools', schoolId, 'subjects'),
      (snap) => {
        state = {
          ...state,
          subjects: snap.docs
            .map((d) => subjectFromDoc(d.id, d.data()))
            .sort((a, b) => a.name.localeCompare(b.name)),
        };
        emitIfReady('subjects');
      },
      handleErr
    ),
    onSnapshot(
      collection(db, 'schools', schoolId, 'classSubjects'),
      (snap) => {
        state = {
          ...state,
          classSubjects: snap.docs.map((d) => classSubjectFromDoc(d.id, d.data())),
        };
        emitIfReady('classSubjects');
      },
      handleErr
    ),
    onSnapshot(
      collection(db, 'schools', schoolId, 'students'),
      (snap) => {
        state = {
          ...state,
          students: snap.docs
            .map((d) => studentFromDoc(d.id, d.data()))
            .sort((a, b) =>
              `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)
            ),
        };
        emitIfReady('students');
      },
      handleErr
    ),
    onSnapshot(
      collection(db, 'schools', schoolId, 'teachers'),
      (snap) => {
        state = {
          ...state,
          teachers: snap.docs
            .map((d) => teacherFromDoc(d.id, d.data()))
            .sort((a, b) =>
              `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)
            ),
        };
        emitIfReady('teachers');
      },
      handleErr
    ),
    onSnapshot(
      collection(db, 'schools', schoolId, 'assessments'),
      (snap) => {
        state = {
          ...state,
          assessments: snap.docs.map((d) => assessmentFromDoc(d.id, d.data())),
        };
        emitIfReady('assessments');
      },
      handleErr
    ),
  ];

  return () => {
    active = false;
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

/**
 * Registers a new school in an atomic batch (schools/{id} + schools/{id}/members/{uid})
 * matching Firestore rules:
 * - Standard user creates a pending school + their own active schoolAdmin membership.
 * - Platform admin creates an active school + their own active schoolAdmin membership.
 */
export async function registerSchool(params: {
  readonly name: string;
  readonly sections: readonly SchoolSection[];
  readonly uid: string;
  readonly isPlatformAdmin: boolean;
}): Promise<string> {
  const schoolRef = doc(collection(db, 'schools'));
  const memberRef = doc(db, 'schools', schoolRef.id, 'members', params.uid);

  // Atomic batch creates school as 'pending' + caller as active 'schoolAdmin' (matching firestore.rules).
  const batch = writeBatch(db);
  batch.set(schoolRef, {
    name: params.name.trim(),
    status: 'pending',
    createdAt: Timestamp.now(),
    sections: params.sections.map((s) => ({
      type: s.type,
      teachingModel: s.teachingModel,
    })),
    settings: DEFAULT_SCHOOL_SETTINGS,
  });

  batch.set(memberRef, {
    uid: params.uid,
    role: 'schoolAdmin',
    status: 'active',
    children: [],
  });

  await batch.commit();

  // Platform admins can activate immediately after atomic registration.
  if (params.isPlatformAdmin) {
    await updateDoc(schoolRef, { status: 'active' });
  }

  return schoolRef.id;
}

export async function saveSchoolInfoStep(
  school: SchoolDoc,
  name: string,
  sections: readonly SchoolSection[],
  actor: AuditActor
): Promise<void> {
  const schoolRef = doc(db, 'schools', school.id);
  const ops: BatchOperation[] = [
    {
      type: 'update',
      ref: schoolRef,
      data: {
        name: name.trim(),
        sections: sections.map((s) => ({
          type: s.type,
          teachingModel: s.teachingModel,
        })),
      },
    },
    buildAuditLogOperation(school.id, actor, {
      action: 'school.setup.schoolInfo',
      entityPath: `schools/${school.id}`,
      before: { name: school.name, sectionCount: school.sections.length },
      after: { name: name.trim(), sectionCount: sections.length },
    }),
  ];
  await commitBatchOperations(ops);
}

export async function saveAcademicYearStep(
  schoolId: string,
  year: AcademicYearDoc,
  actor: AuditActor
): Promise<string> {
  const yearRef = year.id
    ? doc(db, 'schools', schoolId, 'years', year.id)
    : doc(collection(db, 'schools', schoolId, 'years'));

  const payload: DocumentData = {
    label: year.label.trim(),
    startDate: year.startDate,
    endDate: year.endDate,
    status: year.status,
    terms: year.terms.map((t) => ({
      id: t.id,
      order: t.order,
      startDate: t.startDate,
      endDate: t.endDate,
    })),
    sequences: year.sequences.map((s) => ({
      id: s.id,
      termId: s.termId,
      order: s.order,
      startDate: s.startDate,
      endDate: s.endDate,
      markDeadline: s.markDeadline,
      publishDate: s.publishDate,
    })),
  };

  const ops: BatchOperation[] = [
    { type: 'set', ref: yearRef, data: payload },
    buildAuditLogOperation(schoolId, actor, {
      action: 'school.setup.academicYear',
      entityPath: `schools/${schoolId}/years/${yearRef.id}`,
      after: {
        label: year.label.trim(),
        termCount: year.terms.length,
        sequenceCount: year.sequences.length,
      },
    }),
  ];

  await commitBatchOperations(ops);
  return yearRef.id;
}

export async function saveLevelsAndClassesStep(
  schoolId: string,
  levels: readonly LevelDoc[],
  classes: readonly ClassDoc[],
  removedLevelIds: readonly string[],
  removedClassIds: readonly string[],
  actor: AuditActor
): Promise<void> {
  const ops: BatchOperation[] = [];

  for (const level of levels) {
    ops.push({
      type: 'set',
      ref: doc(db, 'schools', schoolId, 'levels', level.id),
      data: {
        sectionType: level.sectionType,
        name: level.name.trim(),
        order: Math.trunc(level.order),
      },
    });
  }

  for (const cls of classes) {
    const classData: DocumentData = {
      levelId: cls.levelId,
      name: cls.name.trim(),
      classTeacherId: cls.classTeacherId ?? null,
    };
    ops.push({
      type: 'set',
      ref: doc(db, 'schools', schoolId, 'classes', cls.id),
      data: classData,
    });
  }

  for (const classId of removedClassIds) {
    ops.push({
      type: 'delete',
      ref: doc(db, 'schools', schoolId, 'classes', classId),
    });
  }

  for (const levelId of removedLevelIds) {
    ops.push({
      type: 'delete',
      ref: doc(db, 'schools', schoolId, 'levels', levelId),
    });
  }

  ops.push(
    buildAuditLogOperation(schoolId, actor, {
      action: 'school.setup.levelsAndClasses',
      entityPath: `schools/${schoolId}/classes`,
      after: { levelCount: levels.length, classCount: classes.length },
    })
  );

  await commitBatchOperations(ops);
}

export async function saveSubjectsStep(
  schoolId: string,
  subjects: readonly SubjectDoc[],
  classSubjects: readonly ClassSubjectDoc[],
  removedSubjectIds: readonly string[],
  removedClassSubjectIds: readonly string[],
  actor: AuditActor
): Promise<void> {
  const ops: BatchOperation[] = [];

  for (const subject of subjects) {
    ops.push({
      type: 'set',
      ref: doc(db, 'schools', schoolId, 'subjects', subject.id),
      data: {
        name: subject.name.trim(),
        parentSubjectId: subject.parentSubjectId ?? null,
      },
    });
  }

  for (const cs of classSubjects) {
    ops.push({
      type: 'set',
      ref: doc(db, 'schools', schoolId, 'classSubjects', cs.id),
      data: {
        classId: cs.classId,
        subjectId: cs.subjectId,
        teacherId: cs.teacherId,
        coefficient: cs.coefficient,
        yearId: cs.yearId,
      },
    });
  }

  for (const csId of removedClassSubjectIds) {
    ops.push({
      type: 'delete',
      ref: doc(db, 'schools', schoolId, 'classSubjects', csId),
    });
  }

  for (const subjectId of removedSubjectIds) {
    ops.push({
      type: 'delete',
      ref: doc(db, 'schools', schoolId, 'subjects', subjectId),
    });
  }

  ops.push(
    buildAuditLogOperation(schoolId, actor, {
      action: 'school.setup.subjects',
      entityPath: `schools/${schoolId}/subjects`,
      after: { subjectCount: subjects.length, classSubjectCount: classSubjects.length },
    })
  );

  await commitBatchOperations(ops);
}

export async function saveTeacherAssignmentsStep(
  schoolId: string,
  classes: readonly ClassDoc[],
  classSubjects: readonly ClassSubjectDoc[],
  actor: AuditActor
): Promise<void> {
  const ops: BatchOperation[] = [];

  for (const cls of classes) {
    ops.push({
      type: 'set',
      ref: doc(db, 'schools', schoolId, 'classes', cls.id),
      data: {
        levelId: cls.levelId,
        name: cls.name,
        classTeacherId: cls.classTeacherId ?? null,
      },
    });
  }

  for (const cs of classSubjects) {
    ops.push({
      type: 'set',
      ref: doc(db, 'schools', schoolId, 'classSubjects', cs.id),
      data: {
        classId: cs.classId,
        subjectId: cs.subjectId,
        teacherId: cs.teacherId,
        coefficient: cs.coefficient,
        yearId: cs.yearId,
      },
    });
  }

  ops.push(
    buildAuditLogOperation(schoolId, actor, {
      action: 'school.setup.assignTeachers',
      entityPath: `schools/${schoolId}/classSubjects`,
      after: { classCount: classes.length, classSubjectCount: classSubjects.length },
    })
  );

  await commitBatchOperations(ops);
}

export async function createSingleTeacher(
  schoolId: string,
  teacher: ValidatedTeacherRow,
  actor: AuditActor
): Promise<string> {
  const ref = doc(collection(db, 'schools', schoolId, 'teachers'));
  const data: DocumentData = {
    firstName: teacher.firstName,
    lastName: teacher.lastName,
    email: teacher.email ?? null,
    phone: teacher.phone ?? null,
    accountUid: null,
    status: teacher.status,
  };
  await commitBatchOperations([
    { type: 'set', ref, data },
    buildAuditLogOperation(schoolId, actor, {
      action: 'teacher.create',
      entityPath: `schools/${schoolId}/teachers/${ref.id}`,
      after: { firstName: teacher.firstName, lastName: teacher.lastName },
    }),
  ]);
  return ref.id;
}

export async function createSingleStudent(
  schoolId: string,
  student: ValidatedStudentRow,
  actor: AuditActor
): Promise<string> {
  const ref = doc(collection(db, 'schools', schoolId, 'students'));
  const data: DocumentData = {
    firstName: student.firstName,
    lastName: student.lastName,
    dob: student.dob,
    gender: student.gender,
    matricule: student.matricule ?? null,
    classId: student.classId,
    status: student.status,
    accountUid: null,
  };
  await commitBatchOperations([
    { type: 'set', ref, data },
    buildAuditLogOperation(schoolId, actor, {
      action: 'student.create',
      entityPath: `schools/${schoolId}/students/${ref.id}`,
      after: { firstName: student.firstName, lastName: student.lastName, classId: student.classId },
    }),
  ]);
  return ref.id;
}

export interface CsvCommitResult {
  readonly importedCount: number;
  readonly updatedCount: number;
  readonly createdCount: number;
  readonly batchCount: number;
}

export async function commitStudentsImport(
  schoolId: string,
  rows: readonly ValidatedStudentRow[],
  actor: AuditActor
): Promise<CsvCommitResult> {
  const ops: BatchOperation[] = rows.map((row) => ({
    type: 'set',
    ref: doc(collection(db, 'schools', schoolId, 'students')),
    data: {
      firstName: row.firstName,
      lastName: row.lastName,
      dob: row.dob,
      gender: row.gender,
      matricule: row.matricule ?? null,
      classId: row.classId,
      status: row.status,
      accountUid: null,
    },
  }));

  ops.push(
    buildAuditLogOperation(schoolId, actor, {
      action: 'csv.import.students',
      entityPath: `schools/${schoolId}/students`,
      after: { importedCount: rows.length },
    })
  );

  const batchCount = await commitBatchOperations(ops);
  return {
    importedCount: rows.length,
    createdCount: rows.length,
    updatedCount: 0,
    batchCount,
  };
}

export async function commitTeachersImport(
  schoolId: string,
  rows: readonly ValidatedTeacherRow[],
  actor: AuditActor
): Promise<CsvCommitResult> {
  const ops: BatchOperation[] = rows.map((row) => ({
    type: 'set',
    ref: doc(collection(db, 'schools', schoolId, 'teachers')),
    data: {
      firstName: row.firstName,
      lastName: row.lastName,
      email: row.email ?? null,
      phone: row.phone ?? null,
      accountUid: null,
      status: row.status,
    },
  }));

  ops.push(
    buildAuditLogOperation(schoolId, actor, {
      action: 'csv.import.teachers',
      entityPath: `schools/${schoolId}/teachers`,
      after: { importedCount: rows.length },
    })
  );

  const batchCount = await commitBatchOperations(ops);
  return {
    importedCount: rows.length,
    createdCount: rows.length,
    updatedCount: 0,
    batchCount,
  };
}

export async function commitAssignmentsImport(
  schoolId: string,
  rows: readonly ValidatedAssignmentRow[],
  existingSubjects: readonly SubjectDoc[],
  actor: AuditActor
): Promise<CsvCommitResult> {
  const ops: BatchOperation[] = [];
  const subjectIdsByKey = new Map<string, string>();

  for (const subj of existingSubjects) {
    subjectIdsByKey.set(
      `${normalizeText(subj.name)}|${subj.parentSubjectId ?? ''}`,
      subj.id
    );
    if (!subj.parentSubjectId) {
      subjectIdsByKey.set(`${normalizeText(subj.name)}|`, subj.id);
    }
  }

  let createdCount = 0;
  let updatedCount = 0;

  for (const row of rows) {
    let parentId = row.existingParentSubjectId;
    if (row.parentSubjectName && !parentId) {
      const parentKey = `${normalizeText(row.parentSubjectName)}|`;
      parentId = subjectIdsByKey.get(parentKey);
      if (!parentId) {
        const parentRef = doc(collection(db, 'schools', schoolId, 'subjects'));
        parentId = parentRef.id;
        subjectIdsByKey.set(parentKey, parentId);
        ops.push({
          type: 'set',
          ref: parentRef,
          data: { name: row.parentSubjectName, parentSubjectId: null },
        });
      }
    }

    let subjectId = row.existingSubjectId;
    if (!subjectId) {
      const subjectKey = `${normalizeText(row.subjectName)}|${parentId ?? ''}`;
      subjectId = subjectIdsByKey.get(subjectKey);
      if (!subjectId) {
        const subjRef = doc(collection(db, 'schools', schoolId, 'subjects'));
        subjectId = subjRef.id;
        subjectIdsByKey.set(subjectKey, subjectId);
        ops.push({
          type: 'set',
          ref: subjRef,
          data: {
            name: row.subjectName,
            parentSubjectId: parentId ?? null,
          },
        });
      }
    }

    const csRef = row.existingClassSubjectId
      ? doc(db, 'schools', schoolId, 'classSubjects', row.existingClassSubjectId)
      : doc(collection(db, 'schools', schoolId, 'classSubjects'));

    ops.push({
      type: 'set',
      ref: csRef,
      data: {
        classId: row.classId,
        subjectId,
        teacherId: row.teacherId,
        coefficient: row.coefficient,
        yearId: row.yearId,
      },
    });

    if (row.action === 'update') {
      updatedCount += 1;
    } else {
      createdCount += 1;
    }
  }

  ops.push(
    buildAuditLogOperation(schoolId, actor, {
      action: 'csv.import.assignments',
      entityPath: `schools/${schoolId}/classSubjects`,
      after: { createdCount, updatedCount },
    })
  );

  const batchCount = await commitBatchOperations(ops);
  return {
    importedCount: rows.length,
    createdCount,
    updatedCount,
    batchCount,
  };
}

/**
 * Commits marks CSV in TWO ordered phases so Firestore security rules pass:
 * 1. Create any missing assessments first (status: 'draft').
 * 2. Write marks subcollection documents (source: 'admin', reason required) + audit log.
 * (canAdminWriteMark checks exists(.../assessments/{id}) which requires the assessment
 *  document to already exist before the mark batch runs.)
 */
export async function commitMarksImport(
  schoolId: string,
  rows: readonly ValidatedMarkRow[],
  actor: AuditActor
): Promise<CsvCommitResult> {
  const assessmentOps: BatchOperation[] = [];
  const assessmentIdByKey = new Map<string, string>();

  for (const row of rows) {
    const key = `${row.classSubjectId}|${row.sequenceId}|${row.assessmentType}|${normalizeText(row.assessmentTitle)}`;
    if (row.assessmentId) {
      assessmentIdByKey.set(key, row.assessmentId);
    } else if (!assessmentIdByKey.has(key)) {
      const assessmentRef = doc(collection(db, 'schools', schoolId, 'assessments'));
      assessmentIdByKey.set(key, assessmentRef.id);
      assessmentOps.push({
        type: 'set',
        ref: assessmentRef,
        data: {
          classSubjectId: row.classSubjectId,
          sequenceId: row.sequenceId,
          type: row.assessmentType,
          title: row.assessmentTitle,
          date: row.date,
          status: 'draft',
        },
      });
    }
  }

  let totalBatches = 0;
  if (assessmentOps.length > 0) {
    totalBatches += await commitBatchOperations(assessmentOps);
  }

  const markOps: BatchOperation[] = [];
  for (const row of rows) {
    const key = `${row.classSubjectId}|${row.sequenceId}|${row.assessmentType}|${normalizeText(row.assessmentTitle)}`;
    const assessmentId = assessmentIdByKey.get(key);
    if (!assessmentId) continue;

    markOps.push({
      type: 'set',
      ref: doc(db, 'schools', schoolId, 'assessments', assessmentId, 'marks', row.studentId),
      data: {
        studentId: row.studentId,
        score: row.absent ? null : row.score,
        absent: row.absent,
        enteredBy: actor.uid,
        teacherOfRecord: row.teacherOfRecord,
        source: 'admin',
        reason: row.reason,
      },
    });
  }

  const firstReason = rows[0]?.reason ?? 'Admin CSV marks import';
  markOps.push(
    buildAuditLogOperation(schoolId, actor, {
      action: 'csv.import.marks',
      entityPath: `schools/${schoolId}/assessments`,
      after: {
        importedMarksCount: rows.length,
        assessmentsCreated: assessmentOps.length,
      },
      reason: firstReason,
    })
  );

  totalBatches += await commitBatchOperations(markOps);
  return {
    importedCount: rows.length,
    createdCount: rows.length,
    updatedCount: 0,
    batchCount: totalBatches,
  };
}

export async function commitPromotionsImport(
  schoolId: string,
  rows: readonly ValidatedPromotionRow[],
  actor: AuditActor
): Promise<CsvCommitResult> {
  const ops: BatchOperation[] = rows.map((row) => ({
    type: 'update',
    ref: doc(db, 'schools', schoolId, 'students', row.studentId),
    data: {
      classId: row.targetClassId,
      status: row.nextStatus,
    },
  }));

  ops.push(
    buildAuditLogOperation(schoolId, actor, {
      action: 'csv.import.promotions',
      entityPath: `schools/${schoolId}/students`,
      after: { updatedStudents: rows.length },
    })
  );

  const batchCount = await commitBatchOperations(ops);
  return {
    importedCount: rows.length,
    createdCount: 0,
    updatedCount: rows.length,
    batchCount,
  };
}

export async function loadLinkCodesForExport(schoolId: string): Promise<LinkCodeDoc[]> {
  const snap = await getDocs(collection(db, 'schools', schoolId, 'linkCodes'));
  return snap.docs.map((d) => linkCodeFromDoc(d.id, d.data()));
}

export async function loadAttendanceForExport(
  schoolId: string,
  classId?: string
): Promise<{
  readonly sessions: AttendanceSessionDoc[];
  readonly recordsBySessionId: Map<string, AttendanceRecordDoc[]>;
}> {
  const sessionsRef = collection(db, 'schools', schoolId, 'attendanceSessions');
  const sessionsQuery = classId ? query(sessionsRef, where('classId', '==', classId)) : sessionsRef;
  const sessionsSnap = await getDocs(sessionsQuery);
  const sessions = sessionsSnap.docs.map((d) => attendanceSessionFromDoc(d.id, d.data()));

  const recordsBySessionId = new Map<string, AttendanceRecordDoc[]>();
  await Promise.all(
    sessions.map(async (session) => {
      const recSnap = await getDocs(
        collection(db, 'schools', schoolId, 'attendanceSessions', session.id, 'records')
      );
      recordsBySessionId.set(
        session.id,
        recSnap.docs.map((d) => attendanceRecordFromDoc(d.id, d.data()))
      );
    })
  );

  return { sessions, recordsBySessionId };
}

export async function loadMarksForAssessments(
  schoolId: string,
  assessmentIds: readonly string[]
): Promise<Map<string, MarkDoc[]>> {
  const marksMap = new Map<string, MarkDoc[]>();
  await Promise.all(
    assessmentIds.map(async (assessmentId) => {
      const snap = await getDocs(
        collection(db, 'schools', schoolId, 'assessments', assessmentId, 'marks')
      );
      marksMap.set(
        assessmentId,
        snap.docs.map((d) => markFromDoc(d.id, d.data()))
      );
    })
  );
  return marksMap;
}
