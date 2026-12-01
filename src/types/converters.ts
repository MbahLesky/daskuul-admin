import { Timestamp, type DocumentData } from 'firebase/firestore';
import type {
  AcademicYearDoc,
  AssessmentDoc,
  AssessmentStatus,
  AssessmentType,
  AttendanceMode,
  AttendanceRecordDoc,
  AttendanceSessionDoc,
  AttendanceSessionStatus,
  AttendanceStatus,
  AuditLogDoc,
  ClassDoc,
  ClassSubjectDoc,
  GuardianLinkDoc,
  GuardianLinkStatus,
  LevelDoc,
  LinkCodeDoc,
  LinkRequestDoc,
  LinkRequestStatus,
  MarkDoc,
  MarkSource,
  MarkVisibility,
  MemberDoc,
  MemberRole,
  MemberStatus,
  ReportCardDoc,
  ReportCardPeriodType,
  ReportCardSnapshot,
  ReportCardStatus,
  ReportCardSubjectSnapshot,
  SchoolDoc,
  SchoolSection,
  SchoolSettings,
  SchoolStatus,
  SectionType,
  SequenceConfig,
  StudentDoc,
  StudentStatus,
  SubjectDoc,
  TeacherDoc,
  TeacherStatus,
  TeachingModel,
  TermConfig,
  UserDoc,
  YearStatus,
} from './models';

export const DEFAULT_SCHOOL_SETTINGS: SchoolSettings = {
  attendanceMode: 'optional',
  markVisibility: 'onSubmit',
  showRank: true,
  countedTypes: ['test', 'exam'],
};

export function toDate(value: unknown, fallback: Date = new Date(0)): Date {
  if (value instanceof Timestamp) {
    return value.toDate();
  }
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return fallback;
}

export function toNullableDate(value: unknown): Date | null {
  if (value === null || value === undefined) {
    return null;
  }
  return toDate(value);
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asNullableNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

const SECTION_TYPES: readonly SectionType[] = ['nursery', 'primary', 'secondary', 'highSchool'];
const TEACHING_MODELS: readonly TeachingModel[] = ['classTeacher', 'subjectTeacher'];
const SCHOOL_STATUSES: readonly SchoolStatus[] = ['pending', 'active', 'suspended'];
const ATTENDANCE_MODES: readonly AttendanceMode[] = ['off', 'optional', 'required'];
const MARK_VISIBILITIES: readonly MarkVisibility[] = ['onSubmit', 'onPublish'];
const ASSESSMENT_TYPES: readonly AssessmentType[] = ['quiz', 'test', 'exam'];
const MEMBER_ROLES: readonly MemberRole[] = ['schoolAdmin', 'teacher', 'parent', 'student'];
const MEMBER_STATUSES: readonly MemberStatus[] = ['active', 'invited', 'revoked'];
const YEAR_STATUSES: readonly YearStatus[] = ['active', 'archived'];
const STUDENT_STATUSES: readonly StudentStatus[] = ['active', 'inactive', 'transferred'];
const TEACHER_STATUSES: readonly TeacherStatus[] = ['active', 'inactive'];
const GUARDIAN_STATUSES: readonly GuardianLinkStatus[] = ['active', 'revoked'];
const LINK_REQUEST_STATUSES: readonly LinkRequestStatus[] = ['pending', 'approved', 'rejected'];
const SESSION_STATUSES: readonly AttendanceSessionStatus[] = ['open', 'submitted'];
const ATTENDANCE_STATUSES: readonly AttendanceStatus[] = ['present', 'absent', 'late', 'excused'];
const ASSESSMENT_STATUSES: readonly AssessmentStatus[] = ['draft', 'submitted', 'unlocked'];
const MARK_SOURCES: readonly MarkSource[] = ['teacher', 'admin'];
const PERIOD_TYPES: readonly ReportCardPeriodType[] = ['sequence', 'term', 'annual'];
const REPORT_CARD_STATUSES: readonly ReportCardStatus[] = ['draft', 'published', 'superseded'];

export function userFromDoc(uid: string, data: DocumentData): UserDoc {
  return {
    uid,
    displayName: asString(data['displayName']),
    email: asString(data['email']),
    platformAdmin: asBoolean(data['platformAdmin'], false),
  };
}

export function schoolFromDoc(id: string, data: DocumentData): SchoolDoc {
  const rawSections = Array.isArray(data['sections']) ? data['sections'] : [];
  const sections: SchoolSection[] = rawSections
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => ({
      type: asEnum(item['type'], SECTION_TYPES, 'secondary'),
      teachingModel: asEnum(item['teachingModel'], TEACHING_MODELS, 'subjectTeacher'),
    }));

  const rawSettings =
    typeof data['settings'] === 'object' && data['settings'] !== null
      ? (data['settings'] as Record<string, unknown>)
      : {};
  const rawCounted = Array.isArray(rawSettings['countedTypes'])
    ? rawSettings['countedTypes'].filter(
        (t): t is AssessmentType =>
          typeof t === 'string' && (ASSESSMENT_TYPES as readonly string[]).includes(t)
      )
    : DEFAULT_SCHOOL_SETTINGS.countedTypes;

  const settings: SchoolSettings = {
    attendanceMode: asEnum(
      rawSettings['attendanceMode'],
      ATTENDANCE_MODES,
      DEFAULT_SCHOOL_SETTINGS.attendanceMode
    ),
    markVisibility: asEnum(
      rawSettings['markVisibility'],
      MARK_VISIBILITIES,
      DEFAULT_SCHOOL_SETTINGS.markVisibility
    ),
    showRank: asBoolean(rawSettings['showRank'], DEFAULT_SCHOOL_SETTINGS.showRank),
    countedTypes: rawCounted.length > 0 ? rawCounted : DEFAULT_SCHOOL_SETTINGS.countedTypes,
  };

  return {
    id,
    name: asString(data['name'], id),
    status: asEnum(data['status'], SCHOOL_STATUSES, 'pending'),
    createdAt: toDate(data['createdAt']),
    sections,
    settings,
  };
}

export function memberFromDoc(uid: string, data: DocumentData): MemberDoc {
  const children = Array.isArray(data['children'])
    ? data['children'].filter((c): c is string => typeof c === 'string')
    : [];
  return {
    uid: asString(data['uid'], uid),
    role: asEnum(data['role'], MEMBER_ROLES, 'parent'),
    teacherId: asOptionalString(data['teacherId']),
    studentId: asOptionalString(data['studentId']),
    children,
    status: asEnum(data['status'], MEMBER_STATUSES, 'active'),
    lastRedeemedCode: asOptionalString(data['lastRedeemedCode']),
  };
}

export function academicYearFromDoc(id: string, data: DocumentData): AcademicYearDoc {
  const rawTerms = Array.isArray(data['terms']) ? data['terms'] : [];
  const terms: TermConfig[] = rawTerms
    .filter((t): t is Record<string, unknown> => typeof t === 'object' && t !== null)
    .map((t) => ({
      id: asString(t['id']),
      order: asNumber(t['order'], 1),
      startDate: asString(t['startDate']),
      endDate: asString(t['endDate']),
    }));

  const rawSequences = Array.isArray(data['sequences']) ? data['sequences'] : [];
  const sequences: SequenceConfig[] = rawSequences
    .filter((s): s is Record<string, unknown> => typeof s === 'object' && s !== null)
    .map((s) => ({
      id: asString(s['id']),
      termId: asString(s['termId']),
      order: asNumber(s['order'], 1),
      startDate: asString(s['startDate']),
      endDate: asString(s['endDate']),
      markDeadline: asString(s['markDeadline']),
      publishDate: asString(s['publishDate']),
    }));

  return {
    id,
    label: asString(data['label']),
    startDate: asString(data['startDate']),
    endDate: asString(data['endDate']),
    status: asEnum(data['status'], YEAR_STATUSES, 'active'),
    terms,
    sequences,
  };
}

export function levelFromDoc(id: string, data: DocumentData): LevelDoc {
  return {
    id,
    sectionType: asEnum(data['sectionType'], SECTION_TYPES, 'secondary'),
    name: asString(data['name']),
    order: asNumber(data['order'], 0),
  };
}

export function classFromDoc(id: string, data: DocumentData): ClassDoc {
  return {
    id,
    levelId: asString(data['levelId']),
    name: asString(data['name']),
    classTeacherId: asOptionalString(data['classTeacherId']),
  };
}

export function subjectFromDoc(id: string, data: DocumentData): SubjectDoc {
  return {
    id,
    name: asString(data['name']),
    parentSubjectId: asOptionalString(data['parentSubjectId']),
  };
}

export function classSubjectFromDoc(id: string, data: DocumentData): ClassSubjectDoc {
  return {
    id,
    classId: asString(data['classId']),
    subjectId: asString(data['subjectId']),
    teacherId: asString(data['teacherId']),
    coefficient: asNumber(data['coefficient'], 1),
    yearId: asString(data['yearId']),
  };
}

export function studentFromDoc(id: string, data: DocumentData): StudentDoc {
  return {
    id,
    firstName: asString(data['firstName']),
    lastName: asString(data['lastName']),
    dob: asString(data['dob']),
    gender: asString(data['gender']),
    matricule: asOptionalString(data['matricule']),
    classId: asString(data['classId']),
    status: asEnum(data['status'], STUDENT_STATUSES, 'active'),
    accountUid: asOptionalString(data['accountUid']),
  };
}

export function teacherFromDoc(id: string, data: DocumentData): TeacherDoc {
  return {
    id,
    firstName: asString(data['firstName']),
    lastName: asString(data['lastName']),
    email: asOptionalString(data['email']),
    phone: asOptionalString(data['phone']),
    accountUid: asOptionalString(data['accountUid']),
    status: asEnum(data['status'], TEACHER_STATUSES, 'active'),
  };
}

export function guardianLinkFromDoc(id: string, data: DocumentData): GuardianLinkDoc {
  return {
    id,
    studentId: asString(data['studentId']),
    parentUid: asString(data['parentUid']),
    relationship: asString(data['relationship']),
    status: asEnum(data['status'], GUARDIAN_STATUSES, 'active'),
    createdBy: asString(data['createdBy']),
    linkCode: asOptionalString(data['linkCode']),
  };
}

export function linkCodeFromDoc(code: string, data: DocumentData): LinkCodeDoc {
  return {
    code,
    studentId: asString(data['studentId']),
    expiresAt: toDate(data['expiresAt']),
    usedBy: typeof data['usedBy'] === 'string' ? data['usedBy'] : null,
    revoked: asBoolean(data['revoked'], false),
  };
}

export function linkRequestFromDoc(id: string, data: DocumentData): LinkRequestDoc {
  return {
    id,
    parentUid: asString(data['parentUid']),
    parentName: asString(data['parentName']),
    studentName: asString(data['studentName']),
    classId: asOptionalString(data['classId']),
    studentId: asOptionalString(data['studentId']),
    relationship: asString(data['relationship']),
    status: asEnum(data['status'], LINK_REQUEST_STATUSES, 'pending'),
    createdAt: toDate(data['createdAt']),
    reviewedBy: asOptionalString(data['reviewedBy']),
    reviewedAt: toNullableDate(data['reviewedAt']) ?? undefined,
  };
}

export function attendanceSessionFromDoc(id: string, data: DocumentData): AttendanceSessionDoc {
  return {
    id,
    classId: asString(data['classId']),
    subjectId: asOptionalString(data['subjectId']),
    date: asString(data['date']),
    startedBy: asString(data['startedBy']),
    topic: asOptionalString(data['topic']),
    status: asEnum(data['status'], SESSION_STATUSES, 'open'),
  };
}

export function attendanceRecordFromDoc(
  studentId: string,
  data: DocumentData
): AttendanceRecordDoc {
  return {
    studentId,
    status: asEnum(data['status'], ATTENDANCE_STATUSES, 'present'),
  };
}

export function assessmentFromDoc(id: string, data: DocumentData): AssessmentDoc {
  return {
    id,
    classSubjectId: asString(data['classSubjectId']),
    sequenceId: asString(data['sequenceId']),
    type: asEnum(data['type'], ASSESSMENT_TYPES, 'test'),
    title: asString(data['title']),
    date: asString(data['date']),
    status: asEnum(data['status'], ASSESSMENT_STATUSES, 'draft'),
  };
}

export function markFromDoc(studentId: string, data: DocumentData): MarkDoc {
  const absent = asBoolean(data['absent'], false);
  return {
    studentId,
    score: absent ? null : asNullableNumber(data['score']),
    absent,
    enteredBy: asString(data['enteredBy']),
    teacherOfRecord: asString(data['teacherOfRecord']),
    source: asEnum(data['source'], MARK_SOURCES, 'teacher'),
    reason: asOptionalString(data['reason']),
  };
}

export function reportCardFromDoc(id: string, data: DocumentData): ReportCardDoc {
  const rawPeriod =
    typeof data['period'] === 'object' && data['period'] !== null
      ? (data['period'] as Record<string, unknown>)
      : {};
  const rawSnapshot =
    typeof data['snapshot'] === 'object' && data['snapshot'] !== null
      ? (data['snapshot'] as Record<string, unknown>)
      : {};
  const rawSubjects = Array.isArray(rawSnapshot['subjects']) ? rawSnapshot['subjects'] : [];
  const subjects: ReportCardSubjectSnapshot[] = rawSubjects
    .filter((s): s is Record<string, unknown> => typeof s === 'object' && s !== null)
    .map((s) => ({
      subjectId: asString(s['subjectId']),
      subjectName: asString(s['subjectName']),
      mark: asNullableNumber(s['mark']),
      coefficient: asNumber(s['coefficient'], 1),
      weighted: asNullableNumber(s['weighted']),
      remark: typeof s['remark'] === 'string' ? s['remark'] : null,
    }));

  const snapshot: ReportCardSnapshot = {
    schoolName: asString(rawSnapshot['schoolName']),
    academicYearLabel: asString(rawSnapshot['academicYearLabel']),
    studentName: asString(rawSnapshot['studentName']),
    matricule: asOptionalString(rawSnapshot['matricule']),
    className: asString(rawSnapshot['className']),
    periodLabel: asString(rawSnapshot['periodLabel']),
    subjects,
    average: asNullableNumber(rawSnapshot['average']),
    classAverage: asNullableNumber(rawSnapshot['classAverage']),
    rank: asNullableNumber(rawSnapshot['rank']),
    classSize: asNumber(rawSnapshot['classSize'], 0),
    showRank: asBoolean(rawSnapshot['showRank'], true),
    remark: typeof rawSnapshot['remark'] === 'string' ? rawSnapshot['remark'] : null,
    teacherComment: asOptionalString(rawSnapshot['teacherComment']),
    principalComment: asOptionalString(rawSnapshot['principalComment']),
  };

  return {
    id,
    studentId: asString(data['studentId']),
    period: {
      type: asEnum(rawPeriod['type'], PERIOD_TYPES, 'sequence'),
      id: asString(rawPeriod['id']),
    },
    version: asNumber(data['version'], 1),
    status: asEnum(data['status'], REPORT_CARD_STATUSES, 'draft'),
    snapshot,
    publishedAt: toNullableDate(data['publishedAt']),
    publishedBy: typeof data['publishedBy'] === 'string' ? data['publishedBy'] : null,
  };
}

export function auditLogFromDoc(id: string, data: DocumentData): AuditLogDoc {
  const actorRole =
    data['actorRole'] === 'platformAdmin'
      ? 'platformAdmin'
      : asEnum(data['actorRole'], MEMBER_ROLES, 'schoolAdmin');
  return {
    id,
    actorUid: asString(data['actorUid']),
    actorRole,
    action: asString(data['action']),
    entityPath: asString(data['entityPath']),
    before:
      typeof data['before'] === 'object' && data['before'] !== null
        ? (data['before'] as Record<string, unknown>)
        : null,
    after:
      typeof data['after'] === 'object' && data['after'] !== null
        ? (data['after'] as Record<string, unknown>)
        : null,
    reason: asOptionalString(data['reason']),
    createdAt: toDate(data['createdAt']),
  };
}
