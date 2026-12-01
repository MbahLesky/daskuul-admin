export type SectionType = 'nursery' | 'primary' | 'secondary' | 'highSchool';
export type TeachingModel = 'classTeacher' | 'subjectTeacher';
export type SchoolStatus = 'pending' | 'active' | 'suspended';
export type AttendanceMode = 'off' | 'optional' | 'required';
export type MarkVisibility = 'onSubmit' | 'onPublish';
export type AssessmentType = 'quiz' | 'test' | 'exam';
export type MemberRole = 'schoolAdmin' | 'teacher' | 'parent' | 'student';
export type MemberStatus = 'active' | 'invited' | 'revoked';
export type YearStatus = 'active' | 'archived';
export type StudentStatus = 'active' | 'inactive' | 'transferred';
export type TeacherStatus = 'active' | 'inactive';
export type GuardianLinkStatus = 'active' | 'revoked';
export type LinkRequestStatus = 'pending' | 'approved' | 'rejected';
export type AttendanceSessionStatus = 'open' | 'submitted';
export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';
export type AssessmentStatus = 'draft' | 'submitted' | 'unlocked';
export type MarkSource = 'teacher' | 'admin';
export type ReportCardPeriodType = 'sequence' | 'term' | 'annual';
export type ReportCardStatus = 'draft' | 'published' | 'superseded';

export interface UserDoc {
  uid: string;
  displayName: string;
  email: string;
  platformAdmin: boolean;
}

export interface SchoolSection {
  type: SectionType;
  teachingModel: TeachingModel;
}

export interface SchoolSettings {
  attendanceMode: AttendanceMode;
  markVisibility: MarkVisibility;
  showRank: boolean;
  countedTypes: AssessmentType[];
}

export interface SchoolDoc {
  id: string;
  name: string;
  status: SchoolStatus;
  createdAt: Date;
  sections: SchoolSection[];
  settings: SchoolSettings;
}

export interface MemberDoc {
  uid: string;
  role: MemberRole;
  teacherId?: string;
  studentId?: string;
  children: string[];
  status: MemberStatus;
  lastRedeemedCode?: string;
}

export interface TermConfig {
  id: string;
  order: number;
  startDate: string;
  endDate: string;
}

export interface SequenceConfig {
  id: string;
  termId: string;
  order: number;
  startDate: string;
  endDate: string;
  markDeadline: string;
  publishDate: string;
}

export interface AcademicYearDoc {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  status: YearStatus;
  terms: TermConfig[];
  sequences: SequenceConfig[];
}

export interface LevelDoc {
  id: string;
  sectionType: SectionType;
  name: string;
  order: number;
}

export interface ClassDoc {
  id: string;
  levelId: string;
  name: string;
  classTeacherId?: string;
}

export interface SubjectDoc {
  id: string;
  name: string;
  parentSubjectId?: string;
}

export interface ClassSubjectDoc {
  id: string;
  classId: string;
  subjectId: string;
  teacherId: string;
  coefficient: number;
  yearId: string;
}

export interface StudentDoc {
  id: string;
  firstName: string;
  lastName: string;
  dob: string;
  gender: string;
  matricule?: string;
  classId: string;
  status: StudentStatus;
  accountUid?: string;
}

export interface TeacherDoc {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  accountUid?: string;
  status: TeacherStatus;
}

export interface GuardianLinkDoc {
  id: string;
  studentId: string;
  parentUid: string;
  relationship: string;
  status: GuardianLinkStatus;
  createdBy: string;
  linkCode?: string;
}

export interface LinkCodeDoc {
  code: string;
  studentId: string;
  expiresAt: Date;
  usedBy: string | null;
  revoked: boolean;
}

export interface LinkRequestDoc {
  id: string;
  parentUid: string;
  parentName: string;
  studentName: string;
  classId?: string;
  studentId?: string;
  relationship: string;
  status: LinkRequestStatus;
  createdAt: Date;
  reviewedBy?: string;
  reviewedAt?: Date;
}

export interface AttendanceSessionDoc {
  id: string;
  classId: string;
  subjectId?: string;
  date: string;
  startedBy: string;
  topic?: string;
  status: AttendanceSessionStatus;
}

export interface AttendanceRecordDoc {
  studentId: string;
  status: AttendanceStatus;
}

export interface AssessmentDoc {
  id: string;
  classSubjectId: string;
  sequenceId: string;
  type: AssessmentType;
  title: string;
  date: string;
  status: AssessmentStatus;
}

export interface MarkDoc {
  studentId: string;
  score: number | null;
  absent: boolean;
  enteredBy: string;
  teacherOfRecord: string;
  source: MarkSource;
  reason?: string;
}

export interface ReportCardPeriod {
  type: ReportCardPeriodType;
  id: string;
}

export interface ReportCardSubjectSnapshot {
  subjectId: string;
  subjectName: string;
  mark: number | null;
  coefficient: number;
  weighted: number | null;
  remark: string | null;
}

export interface ReportCardSnapshot {
  schoolName: string;
  academicYearLabel: string;
  studentName: string;
  matricule?: string;
  className: string;
  periodLabel: string;
  subjects: ReportCardSubjectSnapshot[];
  average: number | null;
  classAverage: number | null;
  rank: number | null;
  classSize: number;
  showRank: boolean;
  remark: string | null;
  teacherComment?: string;
  principalComment?: string;
}

export interface ReportCardDoc {
  id: string;
  studentId: string;
  period: ReportCardPeriod;
  version: number;
  status: ReportCardStatus;
  snapshot: ReportCardSnapshot;
  publishedAt: Date | null;
  publishedBy: string | null;
}

export interface AuditLogDoc {
  id: string;
  actorUid: string;
  actorRole: MemberRole | 'platformAdmin';
  action: string;
  entityPath: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason?: string;
  createdAt: Date;
}
