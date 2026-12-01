import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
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
  attendanceRecordFromDoc,
  attendanceSessionFromDoc,
  auditLogFromDoc,
  guardianLinkFromDoc,
  linkCodeFromDoc,
  linkRequestFromDoc,
  markFromDoc,
  memberFromDoc,
  reportCardFromDoc,
  schoolFromDoc,
} from '../types/converters';
import type {
  AssessmentDoc,
  AssessmentType,
  AttendanceRecordDoc,
  AttendanceSessionDoc,
  AttendanceStatus,
  AuditLogDoc,
  ClassSubjectDoc,
  GuardianLinkDoc,
  LinkCodeDoc,
  LinkRequestDoc,
  MarkDoc,
  MemberDoc,
  ReportCardDoc,
  ReportCardPeriod,
  ReportCardSnapshot,
  SchoolDoc,
  SchoolSettings,
  SchoolStatus,
  StudentDoc,
  StudentStatus,
  TeacherDoc,
} from '../types/models';
import type { GeneratedStudentSnapshot } from '../engine';

const LINK_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function createRandomLinkCode(length = 8): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += LINK_CODE_ALPHABET[bytes[i]! % LINK_CODE_ALPHABET.length];
  }
  return out;
}

function serializeSnapshot(snapshot: ReportCardSnapshot): Record<string, unknown> {
  const result: Record<string, unknown> = {
    schoolName: snapshot.schoolName,
    academicYearLabel: snapshot.academicYearLabel,
    studentName: snapshot.studentName,
    className: snapshot.className,
    periodLabel: snapshot.periodLabel,
    subjects: snapshot.subjects.map((sub) => ({
      subjectId: sub.subjectId,
      subjectName: sub.subjectName,
      mark: sub.mark,
      coefficient: sub.coefficient,
      weighted: sub.weighted,
      remark: sub.remark,
    })),
    average: snapshot.average,
    classAverage: snapshot.classAverage,
    rank: snapshot.rank,
    classSize: snapshot.classSize,
    showRank: snapshot.showRank,
    remark: snapshot.remark,
  };
  if (snapshot.matricule) {
    result['matricule'] = snapshot.matricule;
  }
  if (snapshot.teacherComment !== undefined) {
    result['teacherComment'] = snapshot.teacherComment;
  }
  if (snapshot.principalComment !== undefined) {
    result['principalComment'] = snapshot.principalComment;
  }
  return result;
}

// =========================================================================
// Live Subscriptions
// =========================================================================

export interface SchoolOpsData {
  readonly guardianLinks: GuardianLinkDoc[];
  readonly linkCodes: LinkCodeDoc[];
  readonly linkRequests: LinkRequestDoc[];
  readonly attendanceSessions: AttendanceSessionDoc[];
  readonly reportCards: ReportCardDoc[];
  readonly auditLog: AuditLogDoc[];
  readonly members: MemberDoc[];
}

export const EMPTY_SCHOOL_OPS: SchoolOpsData = {
  guardianLinks: [],
  linkCodes: [],
  linkRequests: [],
  attendanceSessions: [],
  reportCards: [],
  auditLog: [],
  members: [],
};

export function subscribeSchoolOps(
  schoolId: string,
  onUpdate: (data: SchoolOpsData) => void,
  onError: (err: Error) => void
): Unsubscribe {
  let state: SchoolOpsData = { ...EMPTY_SCHOOL_OPS };
  let active = true;
  const loaded = new Set<string>();
  const requiredCount = 7;

  const emit = (key: string) => {
    if (!active) return;
    loaded.add(key);
    if (loaded.size >= requiredCount) {
      onUpdate({ ...state });
    }
  };

  const handleErr = (err: Error) => {
    if (!active) return;
    onError(err);
  };

  const unsubs: Unsubscribe[] = [
    onSnapshot(
      collection(db, 'schools', schoolId, 'guardianLinks'),
      (snap) => {
        state = {
          ...state,
          guardianLinks: snap.docs.map((d) => guardianLinkFromDoc(d.id, d.data())),
        };
        emit('guardianLinks');
      },
      handleErr
    ),
    onSnapshot(
      collection(db, 'schools', schoolId, 'linkCodes'),
      (snap) => {
        state = {
          ...state,
          linkCodes: snap.docs.map((d) => linkCodeFromDoc(d.id, d.data())),
        };
        emit('linkCodes');
      },
      handleErr
    ),
    onSnapshot(
      collection(db, 'schools', schoolId, 'linkRequests'),
      (snap) => {
        state = {
          ...state,
          linkRequests: snap.docs
            .map((d) => linkRequestFromDoc(d.id, d.data()))
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
        };
        emit('linkRequests');
      },
      handleErr
    ),
    onSnapshot(
      collection(db, 'schools', schoolId, 'attendanceSessions'),
      (snap) => {
        state = {
          ...state,
          attendanceSessions: snap.docs
            .map((d) => attendanceSessionFromDoc(d.id, d.data()))
            .sort((a, b) => b.date.localeCompare(a.date)),
        };
        emit('attendanceSessions');
      },
      handleErr
    ),
    onSnapshot(
      collection(db, 'schools', schoolId, 'reportCards'),
      (snap) => {
        state = {
          ...state,
          reportCards: snap.docs.map((d) => reportCardFromDoc(d.id, d.data())),
        };
        emit('reportCards');
      },
      handleErr
    ),
    onSnapshot(
      query(
        collection(db, 'schools', schoolId, 'auditLog'),
        orderBy('createdAt', 'desc'),
        limit(200)
      ),
      (snap) => {
        state = {
          ...state,
          auditLog: snap.docs.map((d) => auditLogFromDoc(d.id, d.data())),
        };
        emit('auditLog');
      },
      handleErr
    ),
    onSnapshot(
      collection(db, 'schools', schoolId, 'members'),
      (snap) => {
        state = {
          ...state,
          members: snap.docs.map((d) => memberFromDoc(d.id, d.data())),
        };
        emit('members');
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

export function subscribeAssessmentMarks(
  schoolId: string,
  assessmentId: string,
  onUpdate: (marks: MarkDoc[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'schools', schoolId, 'assessments', assessmentId, 'marks'),
    (snap) => {
      onUpdate(snap.docs.map((d) => markFromDoc(d.id, d.data())));
    },
    onError
  );
}

export function subscribeAttendanceRecords(
  schoolId: string,
  sessionId: string,
  onUpdate: (records: AttendanceRecordDoc[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'schools', schoolId, 'attendanceSessions', sessionId, 'records'),
    (snap) => {
      onUpdate(snap.docs.map((d) => attendanceRecordFromDoc(d.id, d.data())));
    },
    onError
  );
}

export function subscribeAllSchoolsForPlatformAdmin(
  onUpdate: (schools: SchoolDoc[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'schools'),
    (snap) => {
      const list = snap.docs
        .map((d) => schoolFromDoc(d.id, d.data()))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      onUpdate(list);
    },
    onError
  );
}

export async function fetchAssessmentMarksCounts(
  schoolId: string,
  assessmentIds: readonly string[]
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  await Promise.all(
    assessmentIds.map(async (id) => {
      const snap = await getDocs(
        collection(db, 'schools', schoolId, 'assessments', id, 'marks')
      );
      let entered = 0;
      snap.docs.forEach((d) => {
        const m = markFromDoc(d.id, d.data());
        if (m.absent || m.score !== null) {
          entered += 1;
        }
      });
      counts.set(id, entered);
    })
  );
  return counts;
}

// =========================================================================
// Users, Link Codes, Guardian Links & Link Requests
// =========================================================================

export async function generateLinkCodeForStudent(
  schoolId: string,
  studentId: string,
  actor: AuditActor,
  daysValid = 30
): Promise<string> {
  const code = createRandomLinkCode(8);
  const expiresAt = Timestamp.fromDate(new Date(Date.now() + daysValid * 24 * 60 * 60 * 1000));

  const ops: BatchOperation[] = [
    {
      type: 'set',
      ref: doc(db, 'schools', schoolId, 'linkCodes', code),
      data: {
        code,
        studentId,
        expiresAt,
        usedBy: null,
        revoked: false,
      },
    },
    buildAuditLogOperation(schoolId, actor, {
      action: 'linkCode.generate',
      entityPath: `schools/${schoolId}/linkCodes/${code}`,
      after: { studentId, expiresAt: expiresAt.toDate().toISOString() },
    }),
  ];

  await commitBatchOperations(ops);
  return code;
}

export async function revokeLinkCode(
  schoolId: string,
  code: string,
  actor: AuditActor
): Promise<void> {
  const ops: BatchOperation[] = [
    {
      type: 'update',
      ref: doc(db, 'schools', schoolId, 'linkCodes', code),
      data: { revoked: true },
    },
    buildAuditLogOperation(schoolId, actor, {
      action: 'linkCode.revoke',
      entityPath: `schools/${schoolId}/linkCodes/${code}`,
      before: { revoked: false },
      after: { revoked: true },
    }),
  ];

  await commitBatchOperations(ops);
}

export async function revokeGuardianLink(
  schoolId: string,
  link: GuardianLinkDoc,
  actor: AuditActor,
  reason?: string
): Promise<void> {
  const ops: BatchOperation[] = [
    {
      type: 'update',
      ref: doc(db, 'schools', schoolId, 'guardianLinks', link.id),
      data: { status: 'revoked' },
    },
  ];

  const memberRef = doc(db, 'schools', schoolId, 'members', link.parentUid);
  const memberSnap = await getDoc(memberRef);
  if (memberSnap.exists()) {
    const member = memberFromDoc(memberSnap.id, memberSnap.data());
    const nextChildren = member.children.filter((id) => id !== link.studentId);
    ops.push({
      type: 'update',
      ref: memberRef,
      data: { children: nextChildren },
    });
  }

  ops.push(
    buildAuditLogOperation(schoolId, actor, {
      action: 'guardianLink.revoke',
      entityPath: `schools/${schoolId}/guardianLinks/${link.id}`,
      before: { status: link.status, studentId: link.studentId, parentUid: link.parentUid },
      after: { status: 'revoked', studentId: link.studentId, parentUid: link.parentUid },
      reason,
    })
  );

  await commitBatchOperations(ops);
}

export async function reviewLinkRequest(
  schoolId: string,
  request: LinkRequestDoc,
  decision: 'approved' | 'rejected',
  studentId: string | null,
  actor: AuditActor
): Promise<void> {
  const ops: BatchOperation[] = [
    {
      type: 'update',
      ref: doc(db, 'schools', schoolId, 'linkRequests', request.id),
      data: {
        status: decision,
        studentId: studentId ?? request.studentId ?? null,
        reviewedBy: actor.uid,
        reviewedAt: Timestamp.now(),
      },
    },
  ];

  if (decision === 'approved') {
    const resolvedStudentId = studentId ?? request.studentId;
    if (!resolvedStudentId) {
      throw new Error('Select a student record before approving this link request.');
    }

    const linkRef = doc(collection(db, 'schools', schoolId, 'guardianLinks'));
    ops.push({
      type: 'set',
      ref: linkRef,
      data: {
        studentId: resolvedStudentId,
        parentUid: request.parentUid,
        relationship: request.relationship || 'Guardian',
        status: 'active',
        createdBy: actor.uid,
      },
    });

    const memberRef = doc(db, 'schools', schoolId, 'members', request.parentUid);
    const memberSnap = await getDoc(memberRef);
    if (memberSnap.exists()) {
      const existing = memberFromDoc(memberSnap.id, memberSnap.data());
      const mergedChildren = Array.from(new Set([...existing.children, resolvedStudentId]));
      ops.push({
        type: 'update',
        ref: memberRef,
        data: { children: mergedChildren, status: 'active' },
      });
    } else {
      ops.push({
        type: 'set',
        ref: memberRef,
        data: {
          uid: request.parentUid,
          role: 'parent',
          status: 'active',
          children: [resolvedStudentId],
        },
      });
    }
  }

  ops.push(
    buildAuditLogOperation(schoolId, actor, {
      action: decision === 'approved' ? 'linkRequest.approve' : 'linkRequest.reject',
      entityPath: `schools/${schoolId}/linkRequests/${request.id}`,
      before: { status: request.status },
      after: { status: decision, studentId: studentId ?? request.studentId ?? null },
    })
  );

  await commitBatchOperations(ops);
}

export async function updateStudentStatus(
  schoolId: string,
  student: StudentDoc,
  nextStatus: StudentStatus,
  actor: AuditActor,
  reason?: string
): Promise<void> {
  const ops: BatchOperation[] = [
    {
      type: 'update',
      ref: doc(db, 'schools', schoolId, 'students', student.id),
      data: { status: nextStatus },
    },
    buildAuditLogOperation(schoolId, actor, {
      action: 'student.statusChange',
      entityPath: `schools/${schoolId}/students/${student.id}`,
      before: { status: student.status },
      after: { status: nextStatus },
      reason,
    }),
  ];

  await commitBatchOperations(ops);
}

export async function linkAccountToStudent(
  schoolId: string,
  student: StudentDoc,
  accountUid: string,
  actor: AuditActor
): Promise<void> {
  const trimmedUid = accountUid.trim();
  const ops: BatchOperation[] = [
    {
      type: 'update',
      ref: doc(db, 'schools', schoolId, 'students', student.id),
      data: { accountUid: trimmedUid || null },
    },
  ];

  if (trimmedUid) {
    const memberRef = doc(db, 'schools', schoolId, 'members', trimmedUid);
    const snap = await getDoc(memberRef);
    if (snap.exists()) {
      ops.push({
        type: 'update',
        ref: memberRef,
        data: { role: 'student', studentId: student.id, status: 'active' },
      });
    } else {
      ops.push({
        type: 'set',
        ref: memberRef,
        data: {
          uid: trimmedUid,
          role: 'student',
          studentId: student.id,
          status: 'active',
          children: [],
        },
      });
    }
  }

  ops.push(
    buildAuditLogOperation(schoolId, actor, {
      action: 'student.linkAccount',
      entityPath: `schools/${schoolId}/students/${student.id}`,
      before: { accountUid: student.accountUid ?? null },
      after: { accountUid: trimmedUid || null },
    })
  );

  await commitBatchOperations(ops);
}

export async function linkAccountToTeacher(
  schoolId: string,
  teacher: TeacherDoc,
  accountUid: string,
  actor: AuditActor
): Promise<void> {
  const trimmedUid = accountUid.trim();
  const ops: BatchOperation[] = [
    {
      type: 'update',
      ref: doc(db, 'schools', schoolId, 'teachers', teacher.id),
      data: { accountUid: trimmedUid || null },
    },
  ];

  if (trimmedUid) {
    const memberRef = doc(db, 'schools', schoolId, 'members', trimmedUid);
    const snap = await getDoc(memberRef);
    if (snap.exists()) {
      ops.push({
        type: 'update',
        ref: memberRef,
        data: { role: 'teacher', teacherId: teacher.id, status: 'active' },
      });
    } else {
      ops.push({
        type: 'set',
        ref: memberRef,
        data: {
          uid: trimmedUid,
          role: 'teacher',
          teacherId: teacher.id,
          status: 'active',
          children: [],
        },
      });
    }
  }

  ops.push(
    buildAuditLogOperation(schoolId, actor, {
      action: 'teacher.linkAccount',
      entityPath: `schools/${schoolId}/teachers/${teacher.id}`,
      before: { accountUid: teacher.accountUid ?? null },
      after: { accountUid: trimmedUid || null },
    })
  );

  await commitBatchOperations(ops);
}

// =========================================================================
// Marks: Unlock & Admin Entry on Behalf
// =========================================================================

export async function unlockAssessment(
  schoolId: string,
  assessment: AssessmentDoc,
  reason: string,
  actor: AuditActor
): Promise<void> {
  const trimmed = reason.trim();
  if (!trimmed) {
    throw new Error('A reason is required to unlock submitted marks.');
  }

  const ops: BatchOperation[] = [
    {
      type: 'update',
      ref: doc(db, 'schools', schoolId, 'assessments', assessment.id),
      data: { status: 'unlocked' },
    },
    buildAuditLogOperation(schoolId, actor, {
      action: 'assessment.unlock',
      entityPath: `schools/${schoolId}/assessments/${assessment.id}`,
      before: { status: assessment.status },
      after: { status: 'unlocked' },
      reason: trimmed,
    }),
  ];

  await commitBatchOperations(ops);
}

export interface AdminMarkEntryInput {
  readonly studentId: string;
  readonly score: number | null;
  readonly absent: boolean;
}

export async function saveAdminMarksOnBehalf(params: {
  readonly schoolId: string;
  readonly existingAssessment: AssessmentDoc | null;
  readonly classSubject: ClassSubjectDoc;
  readonly sequenceId: string;
  readonly type: AssessmentType;
  readonly title: string;
  readonly date: string;
  readonly entries: readonly AdminMarkEntryInput[];
  readonly reason: string;
  readonly submitAfterSave?: boolean;
  readonly actor: AuditActor;
}): Promise<string> {
  const trimmedReason = params.reason.trim();
  if (!trimmedReason) {
    throw new Error('A reason is required when entering marks on behalf of a teacher.');
  }

  if (params.existingAssessment && params.existingAssessment.status === 'submitted') {
    throw new Error('Submitted assessments must be unlocked before editing marks.');
  }

  let assessmentId = params.existingAssessment?.id ?? '';

  // Phase 1: create assessment document first so Firestore rules exists() passes for marks writes
  if (!assessmentId) {
    const newAssessmentRef = doc(collection(db, 'schools', params.schoolId, 'assessments'));
    assessmentId = newAssessmentRef.id;
    await commitBatchOperations([
      {
        type: 'set',
        ref: newAssessmentRef,
        data: {
          classSubjectId: params.classSubject.id,
          sequenceId: params.sequenceId,
          type: params.type,
          title: params.title.trim(),
          date: params.date,
          status: 'unlocked',
        },
      },
      buildAuditLogOperation(params.schoolId, params.actor, {
        action: 'assessment.createByAdmin',
        entityPath: `schools/${params.schoolId}/assessments/${assessmentId}`,
        after: {
          classSubjectId: params.classSubject.id,
          sequenceId: params.sequenceId,
          type: params.type,
          title: params.title.trim(),
          status: 'unlocked',
        },
        reason: trimmedReason,
      }),
    ]);
  }

  // Phase 2: write marks with source='admin' and required reason + auditLog
  const markOps: BatchOperation[] = params.entries.map((entry) => ({
    type: 'set',
    ref: doc(
      db,
      'schools',
      params.schoolId,
      'assessments',
      assessmentId,
      'marks',
      entry.studentId
    ),
    data: {
      studentId: entry.studentId,
      score: entry.absent ? null : entry.score,
      absent: entry.absent,
      enteredBy: params.actor.uid,
      teacherOfRecord: params.classSubject.teacherId,
      source: 'admin',
      reason: trimmedReason,
    },
  }));

  markOps.push(
    buildAuditLogOperation(params.schoolId, params.actor, {
      action: 'marks.adminEntry',
      entityPath: `schools/${params.schoolId}/assessments/${assessmentId}/marks`,
      after: {
        enteredCount: params.entries.length,
        teacherOfRecord: params.classSubject.teacherId,
        source: 'admin',
      },
      reason: trimmedReason,
    })
  );

  await commitBatchOperations(markOps);

  // Phase 3 (optional): submit & lock after saving
  if (params.submitAfterSave) {
    await commitBatchOperations([
      {
        type: 'update',
        ref: doc(db, 'schools', params.schoolId, 'assessments', assessmentId),
        data: { status: 'submitted' },
      },
      buildAuditLogOperation(params.schoolId, params.actor, {
        action: 'assessment.submitByAdmin',
        entityPath: `schools/${params.schoolId}/assessments/${assessmentId}`,
        before: { status: params.existingAssessment?.status ?? 'unlocked' },
        after: { status: 'submitted' },
        reason: trimmedReason,
      }),
    ]);
  }

  return assessmentId;
}

// =========================================================================
// Attendance Edits (Audited)
// =========================================================================

export async function saveAttendanceEdits(params: {
  readonly schoolId: string;
  readonly session: AttendanceSessionDoc;
  readonly edits: readonly {
    readonly studentId: string;
    readonly previousStatus: AttendanceStatus;
    readonly nextStatus: AttendanceStatus;
  }[];
  readonly reason: string;
  readonly actor: AuditActor;
}): Promise<void> {
  const trimmedReason = params.reason.trim();
  if (!trimmedReason) {
    throw new Error('A reason is required to edit attendance records.');
  }
  if (params.edits.length === 0) return;

  const ops: BatchOperation[] = params.edits.map((edit) => ({
    type: 'set',
    ref: doc(
      db,
      'schools',
      params.schoolId,
      'attendanceSessions',
      params.session.id,
      'records',
      edit.studentId
    ),
    data: {
      studentId: edit.studentId,
      status: edit.nextStatus,
    },
  }));

  const beforeSummary: Record<string, string> = {};
  const afterSummary: Record<string, string> = {};
  for (const edit of params.edits.slice(0, 40)) {
    beforeSummary[edit.studentId] = edit.previousStatus;
    afterSummary[edit.studentId] = edit.nextStatus;
  }

  ops.push(
    buildAuditLogOperation(params.schoolId, params.actor, {
      action: 'attendance.adminEdit',
      entityPath: `schools/${params.schoolId}/attendanceSessions/${params.session.id}`,
      before: beforeSummary,
      after: afterSummary,
      reason: trimmedReason,
    })
  );

  await commitBatchOperations(ops);
}

// =========================================================================
// Report Cards: Generate, Comment, Publish (Frozen Versioned Snapshots)
// =========================================================================

export async function generateDraftReportCards(params: {
  readonly schoolId: string;
  readonly period: ReportCardPeriod;
  readonly generated: readonly GeneratedStudentSnapshot[];
  readonly existingCards: readonly ReportCardDoc[];
  readonly actor: AuditActor;
}): Promise<number> {
  const ops: BatchOperation[] = [];

  for (const item of params.generated) {
    const studentCards = params.existingCards.filter(
      (c) =>
        c.studentId === item.studentId &&
        c.period.type === params.period.type &&
        c.period.id === params.period.id
    );

    const existingDraft = studentCards.find((c) => c.status === 'draft');
    const maxVersion = studentCards.reduce((max, c) => Math.max(max, c.version), 0);

    if (existingDraft) {
      ops.push({
        type: 'set',
        ref: doc(db, 'schools', params.schoolId, 'reportCards', existingDraft.id),
        data: {
          studentId: item.studentId,
          period: { type: params.period.type, id: params.period.id },
          version: existingDraft.version,
          status: 'draft',
          snapshot: serializeSnapshot(item.snapshot),
          publishedAt: null,
          publishedBy: null,
        },
      });
    } else {
      const nextVersion = maxVersion + 1;
      ops.push({
        type: 'set',
        ref: doc(collection(db, 'schools', params.schoolId, 'reportCards')),
        data: {
          studentId: item.studentId,
          period: { type: params.period.type, id: params.period.id },
          version: nextVersion,
          status: 'draft',
          snapshot: serializeSnapshot(item.snapshot),
          publishedAt: null,
          publishedBy: null,
        },
      });
    }
  }

  ops.push(
    buildAuditLogOperation(params.schoolId, params.actor, {
      action: 'reportCards.generate',
      entityPath: `schools/${params.schoolId}/reportCards`,
      after: {
        count: params.generated.length,
        periodType: params.period.type,
        periodId: params.period.id,
      },
    })
  );

  await commitBatchOperations(ops);
  return params.generated.length;
}

export async function updateDraftReportCardComments(
  schoolId: string,
  card: ReportCardDoc,
  teacherComment: string,
  principalComment: string,
  actor: AuditActor
): Promise<void> {
  if (card.status !== 'draft') {
    throw new Error('Published report cards are frozen and cannot be edited.');
  }

  const nextSnapshot: ReportCardSnapshot = {
    ...card.snapshot,
    teacherComment: teacherComment.trim(),
    principalComment: principalComment.trim(),
  };

  const ops: BatchOperation[] = [
    {
      type: 'update',
      ref: doc(db, 'schools', schoolId, 'reportCards', card.id),
      data: {
        snapshot: serializeSnapshot(nextSnapshot),
      },
    },
    buildAuditLogOperation(schoolId, actor, {
      action: 'reportCard.updateComments',
      entityPath: `schools/${schoolId}/reportCards/${card.id}`,
      before: {
        teacherComment: card.snapshot.teacherComment ?? '',
        principalComment: card.snapshot.principalComment ?? '',
      },
      after: {
        teacherComment: teacherComment.trim(),
        principalComment: principalComment.trim(),
      },
    }),
  ];

  await commitBatchOperations(ops);
}

export async function publishReportCards(params: {
  readonly schoolId: string;
  readonly draftCards: readonly ReportCardDoc[];
  readonly allCards: readonly ReportCardDoc[];
  readonly actor: AuditActor;
}): Promise<number> {
  const drafts = params.draftCards.filter((c) => c.status === 'draft');
  if (drafts.length === 0) return 0;

  const nowTs = Timestamp.now();
  const ops: BatchOperation[] = [];

  for (const draft of drafts) {
    // Supersede any previously published version for the same student & period
    const previouslyPublished = params.allCards.filter(
      (c) =>
        c.id !== draft.id &&
        c.studentId === draft.studentId &&
        c.period.type === draft.period.type &&
        c.period.id === draft.period.id &&
        c.status === 'published'
    );
    for (const prev of previouslyPublished) {
      ops.push({
        type: 'update',
        ref: doc(db, 'schools', params.schoolId, 'reportCards', prev.id),
        data: { status: 'superseded' },
      });
    }

    ops.push({
      type: 'update',
      ref: doc(db, 'schools', params.schoolId, 'reportCards', draft.id),
      data: {
        status: 'published',
        publishedAt: nowTs,
        publishedBy: params.actor.uid,
      },
    });
  }

  const first = drafts[0]!;
  ops.push(
    buildAuditLogOperation(params.schoolId, params.actor, {
      action: 'reportCards.publish',
      entityPath: `schools/${params.schoolId}/reportCards`,
      after: {
        publishedCount: drafts.length,
        periodType: first.period.type,
        periodId: first.period.id,
        className: first.snapshot.className,
      },
    })
  );

  await commitBatchOperations(ops);
  return drafts.length;
}

// =========================================================================
// School Settings & Platform Admin School Status
// =========================================================================

export async function saveSchoolSettings(
  school: SchoolDoc,
  nextSettings: SchoolSettings,
  actor: AuditActor
): Promise<void> {
  if (nextSettings.countedTypes.length === 0) {
    throw new Error('Select at least one assessment type that counts toward marks.');
  }

  const settingsPayload: DocumentData = {
    attendanceMode: nextSettings.attendanceMode,
    markVisibility: nextSettings.markVisibility,
    showRank: nextSettings.showRank,
    countedTypes: [...nextSettings.countedTypes],
  };

  const ops: BatchOperation[] = [
    {
      type: 'update',
      ref: doc(db, 'schools', school.id),
      data: { settings: settingsPayload },
    },
    buildAuditLogOperation(school.id, actor, {
      action: 'school.settings.update',
      entityPath: `schools/${school.id}`,
      before: {
        attendanceMode: school.settings.attendanceMode,
        markVisibility: school.settings.markVisibility,
        showRank: school.settings.showRank,
        countedTypes: school.settings.countedTypes,
      },
      after: settingsPayload,
    }),
  ];

  await commitBatchOperations(ops);
}

export async function updateSchoolStatusAsPlatformAdmin(
  school: SchoolDoc,
  nextStatus: SchoolStatus,
  actorUid: string,
  reason?: string
): Promise<void> {
  const actor: AuditActor = { uid: actorUid, role: 'platformAdmin' };
  const ops: BatchOperation[] = [
    {
      type: 'update',
      ref: doc(db, 'schools', school.id),
      data: { status: nextStatus },
    },
    buildAuditLogOperation(school.id, actor, {
      action: 'school.statusChange',
      entityPath: `schools/${school.id}`,
      before: { status: school.status },
      after: { status: nextStatus },
      reason,
    }),
  ];

  await commitBatchOperations(ops);
}
