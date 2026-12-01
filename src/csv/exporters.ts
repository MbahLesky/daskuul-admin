import {
  DISPLAY_DASH,
  annualAverage,
  classAverage,
  compositeSubjectMark,
  formatMark,
  rank,
  remark,
  studentAverage,
  subjectMark,
  termAverage,
  type Rational,
} from '../engine';
import type {
  AcademicYearDoc,
  AssessmentDoc,
  AssessmentType,
  AttendanceRecordDoc,
  AttendanceSessionDoc,
  ClassDoc,
  ClassSubjectDoc,
  LinkCodeDoc,
  MarkDoc,
  ReportCardPeriodType,
  StudentDoc,
  SubjectDoc,
  TeacherDoc,
} from '../types/models';
import { serializeCsv } from './csvCore';

export interface LinkCodeExportInput {
  readonly linkCodes: readonly LinkCodeDoc[];
  readonly students: readonly StudentDoc[];
  readonly classes: readonly ClassDoc[];
  readonly now?: Date;
}

export function exportLinkCodesCsv(input: LinkCodeExportInput): string {
  const now = input.now ?? new Date();
  const studentsById = new Map(input.students.map((s) => [s.id, s]));
  const classesById = new Map(input.classes.map((c) => [c.id, c]));

  const rows = [...input.linkCodes]
    .sort((a, b) => {
      const sa = studentsById.get(a.studentId);
      const sb = studentsById.get(b.studentId);
      const nameA = sa ? `${sa.lastName} ${sa.firstName}` : a.studentId;
      const nameB = sb ? `${sb.lastName} ${sb.firstName}` : b.studentId;
      return nameA.localeCompare(nameB);
    })
    .map((codeDoc) => {
      const student = studentsById.get(codeDoc.studentId);
      const cls = student ? classesById.get(student.classId) : undefined;
      const status = codeDoc.revoked
        ? 'Revoked'
        : codeDoc.usedBy
          ? 'Used'
          : codeDoc.expiresAt.getTime() < now.getTime()
            ? 'Expired'
            : 'Unused';

      return {
        studentName: student ? `${student.firstName} ${student.lastName}` : codeDoc.studentId,
        className: cls?.name ?? '',
        matricule: student?.matricule ?? '',
        linkCode: codeDoc.code,
        status,
        expiresAt: codeDoc.expiresAt.toISOString().slice(0, 10),
      };
    });

  return serializeCsv(
    ['studentName', 'className', 'matricule', 'linkCode', 'status', 'expiresAt'],
    rows
  );
}

export interface ResultsExportInput {
  readonly classDoc: ClassDoc;
  readonly academicYear: AcademicYearDoc;
  readonly periodType: ReportCardPeriodType;
  readonly periodId: string;
  readonly students: readonly StudentDoc[];
  readonly subjects: readonly SubjectDoc[];
  readonly classSubjects: readonly ClassSubjectDoc[];
  readonly assessments: readonly AssessmentDoc[];
  readonly marksByAssessmentId: ReadonlyMap<string, readonly MarkDoc[]>;
  readonly countedTypes: readonly AssessmentType[];
  readonly showRank: boolean;
}

interface TopLevelSubjectGroup {
  readonly subject: SubjectDoc;
  readonly coefficient: number;
  readonly classSubjectIds: readonly string[];
  readonly isComposite: boolean;
}

function buildTopLevelSubjects(
  classId: string,
  yearId: string,
  subjects: readonly SubjectDoc[],
  classSubjects: readonly ClassSubjectDoc[]
): TopLevelSubjectGroup[] {
  const relevantCS = classSubjects.filter((cs) => cs.classId === classId && cs.yearId === yearId);
  const csBySubjectId = new Map(relevantCS.map((cs) => [cs.subjectId, cs]));
  const subjectsById = new Map(subjects.map((s) => [s.id, s]));

  const parentIdsReferenced = new Set<string>();
  for (const cs of relevantCS) {
    const subj = subjectsById.get(cs.subjectId);
    if (!subj) continue;
    parentIdsReferenced.add(subj.parentSubjectId ?? subj.id);
  }

  const groups: TopLevelSubjectGroup[] = [];
  for (const topId of parentIdsReferenced) {
    const topSubject = subjectsById.get(topId);
    if (!topSubject) continue;

    const componentCS = relevantCS.filter((cs) => {
      const s = subjectsById.get(cs.subjectId);
      return s?.parentSubjectId === topId;
    });

    const directCS = csBySubjectId.get(topId);

    if (componentCS.length > 0) {
      groups.push({
        subject: topSubject,
        coefficient: directCS?.coefficient ?? componentCS[0]?.coefficient ?? 1,
        classSubjectIds: componentCS.map((c) => c.id),
        isComposite: true,
      });
    } else if (directCS) {
      groups.push({
        subject: topSubject,
        coefficient: directCS.coefficient,
        classSubjectIds: [directCS.id],
        isComposite: false,
      });
    }
  }

  return groups.sort((a, b) => a.subject.name.localeCompare(b.subject.name));
}

function computeGroupMarkForSequence(
  studentId: string,
  group: TopLevelSubjectGroup,
  sequenceId: string,
  assessments: readonly AssessmentDoc[],
  marksByAssessmentId: ReadonlyMap<string, readonly MarkDoc[]>,
  countedTypes: readonly AssessmentType[]
): Rational | null {
  if (!group.isComposite) {
    const csId = group.classSubjectIds[0];
    if (!csId) return null;
    const seqAssessments = assessments.filter(
      (a) => a.classSubjectId === csId && a.sequenceId === sequenceId
    );
    const inputs = seqAssessments.flatMap((a) => {
      const marks = marksByAssessmentId.get(a.id) ?? [];
      const mark = marks.find((m) => m.studentId === studentId);
      return mark ? [{ type: a.type, score: mark.score, absent: mark.absent }] : [];
    });
    return subjectMark(inputs, countedTypes);
  }

  const componentMarks = group.classSubjectIds.map((csId) => {
    const seqAssessments = assessments.filter(
      (a) => a.classSubjectId === csId && a.sequenceId === sequenceId
    );
    const inputs = seqAssessments.flatMap((a) => {
      const marks = marksByAssessmentId.get(a.id) ?? [];
      const mark = marks.find((m) => m.studentId === studentId);
      return mark ? [{ type: a.type, score: mark.score, absent: mark.absent }] : [];
    });
    return subjectMark(inputs, countedTypes);
  });

  return compositeSubjectMark(componentMarks);
}

export function exportResultsCsv(input: ResultsExportInput): string {
  const {
    classDoc,
    academicYear,
    periodType,
    periodId,
    students,
    subjects,
    classSubjects,
    assessments,
    marksByAssessmentId,
    countedTypes,
    showRank,
  } = input;

  const topSubjects = buildTopLevelSubjects(classDoc.id, academicYear.id, subjects, classSubjects);
  const classStudents = students
    .filter((s) => s.classId === classDoc.id && s.status === 'active')
    .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`));

  let periodLabel = academicYear.label;
  let targetSequenceIds: string[] = [];

  if (periodType === 'sequence') {
    const seq = academicYear.sequences.find((s) => s.id === periodId);
    const term = seq ? academicYear.terms.find((t) => t.id === seq.termId) : undefined;
    periodLabel = seq
      ? term
        ? `Term ${term.order} · Sequence ${seq.order}`
        : `Sequence ${seq.order}`
      : periodId;
    targetSequenceIds = seq ? [seq.id] : [];
  } else if (periodType === 'term') {
    const term = academicYear.terms.find((t) => t.id === periodId);
    periodLabel = term ? `Term ${term.order}` : periodId;
    targetSequenceIds = academicYear.sequences
      .filter((s) => s.termId === periodId)
      .sort((a, b) => a.order - b.order)
      .map((s) => s.id);
  } else {
    periodLabel = `Annual ${academicYear.label}`;
    targetSequenceIds = academicYear.sequences
      .sort((a, b) => a.order - b.order)
      .map((s) => s.id);
  }

  const computedStudents = classStudents.map((student) => {
    const subjectMarksById = new Map<string, Rational | null>();

    for (const group of topSubjects) {
      if (periodType === 'sequence') {
        const seqId = targetSequenceIds[0];
        subjectMarksById.set(
          group.subject.id,
          seqId
            ? computeGroupMarkForSequence(
                student.id,
                group,
                seqId,
                assessments,
                marksByAssessmentId,
                countedTypes
              )
            : null
        );
      } else if (periodType === 'term') {
        const seqMarks = targetSequenceIds.map((seqId) =>
          computeGroupMarkForSequence(
            student.id,
            group,
            seqId,
            assessments,
            marksByAssessmentId,
            countedTypes
          )
        );
        subjectMarksById.set(group.subject.id, termAverage(seqMarks));
      } else {
        const termMarks = academicYear.terms.map((term) => {
          const termSeqIds = academicYear.sequences
            .filter((s) => s.termId === term.id)
            .map((s) => s.id);
          const seqMarks = termSeqIds.map((seqId) =>
            computeGroupMarkForSequence(
              student.id,
              group,
              seqId,
              assessments,
              marksByAssessmentId,
              countedTypes
            )
          );
          return termAverage(seqMarks);
        });
        subjectMarksById.set(group.subject.id, annualAverage(termMarks));
      }
    }

    let average: Rational | null = null;
    if (periodType === 'sequence') {
      average = studentAverage(
        topSubjects.map((group) => ({
          subjectId: group.subject.id,
          mark: subjectMarksById.get(group.subject.id) ?? null,
          coefficient: group.coefficient,
        }))
      );
    } else if (periodType === 'term') {
      const seqAvgs = targetSequenceIds.map((seqId) =>
        studentAverage(
          topSubjects.map((group) => ({
            subjectId: group.subject.id,
            mark: computeGroupMarkForSequence(
              student.id,
              group,
              seqId,
              assessments,
              marksByAssessmentId,
              countedTypes
            ),
            coefficient: group.coefficient,
          }))
        )
      );
      average = termAverage(seqAvgs);
    } else {
      const termAvgs = academicYear.terms.map((term) => {
        const termSeqIds = academicYear.sequences
          .filter((s) => s.termId === term.id)
          .map((s) => s.id);
        const seqAvgs = termSeqIds.map((seqId) =>
          studentAverage(
            topSubjects.map((group) => ({
              subjectId: group.subject.id,
              mark: computeGroupMarkForSequence(
                student.id,
                group,
                seqId,
                assessments,
                marksByAssessmentId,
                countedTypes
              ),
              coefficient: group.coefficient,
            }))
          )
        );
        return termAverage(seqAvgs);
      });
      average = annualAverage(termAvgs);
    }

    return {
      student,
      subjectMarksById,
      average,
    };
  });

  const ranks = rank(computedStudents.map((s) => s.average));
  const clsAvg = classAverage(computedStudents.map((s) => s.average));

  const subjectHeaders = topSubjects.map(
    (g) => `${g.subject.name} (coef ${g.coefficient})`
  );

  const headers = [
    ...(showRank ? ['rank'] : []),
    'matricule',
    'studentName',
    'className',
    'period',
    ...subjectHeaders,
    'average',
    'remark',
  ];

  const rows: Record<string, string | number | null>[] = computedStudents.map((entry, idx) => {
    const row: Record<string, string | number | null> = {
      matricule: entry.student.matricule ?? '',
      studentName: `${entry.student.firstName} ${entry.student.lastName}`,
      className: classDoc.name,
      period: periodLabel,
      average: formatMark(entry.average),
      remark: remark(entry.average) ?? DISPLAY_DASH,
    };
    if (showRank) {
      row['rank'] = ranks[idx] ?? DISPLAY_DASH;
    }
    topSubjects.forEach((group, sIdx) => {
      const header = subjectHeaders[sIdx];
      if (header) {
        row[header] = formatMark(entry.subjectMarksById.get(group.subject.id) ?? null);
      }
    });
    return row;
  });

  // Append class average summary row
  const summaryRow: Record<string, string | number | null> = {
    matricule: '',
    studentName: 'Class average',
    className: classDoc.name,
    period: periodLabel,
    average: formatMark(clsAvg),
    remark: remark(clsAvg) ?? DISPLAY_DASH,
  };
  if (showRank) {
    summaryRow['rank'] = '';
  }
  for (const header of subjectHeaders) {
    summaryRow[header] = '';
  }
  rows.push(summaryRow);

  return serializeCsv(headers, rows);
}

export interface AttendanceExportInput {
  readonly sessions: readonly AttendanceSessionDoc[];
  readonly recordsBySessionId: ReadonlyMap<string, readonly AttendanceRecordDoc[]>;
  readonly classes: readonly ClassDoc[];
  readonly subjects: readonly SubjectDoc[];
  readonly students: readonly StudentDoc[];
}

export function exportAttendanceCsv(input: AttendanceExportInput): string {
  const classesById = new Map(input.classes.map((c) => [c.id, c]));
  const subjectsById = new Map(input.subjects.map((s) => [s.id, s]));
  const studentsById = new Map(input.students.map((s) => [s.id, s]));

  const sortedSessions = [...input.sessions].sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    return a.classId.localeCompare(b.classId);
  });

  const rows: Record<string, string>[] = [];
  for (const session of sortedSessions) {
    const cls = classesById.get(session.classId);
    const subj = session.subjectId ? subjectsById.get(session.subjectId) : undefined;
    const records = [...(input.recordsBySessionId.get(session.id) ?? [])].sort((a, b) => {
      const sa = studentsById.get(a.studentId);
      const sb = studentsById.get(b.studentId);
      const na = sa ? `${sa.lastName} ${sa.firstName}` : a.studentId;
      const nb = sb ? `${sb.lastName} ${sb.firstName}` : b.studentId;
      return na.localeCompare(nb);
    });

    for (const rec of records) {
      const student = studentsById.get(rec.studentId);
      rows.push({
        date: session.date,
        className: cls?.name ?? session.classId,
        subjectName: subj?.name ?? 'Daily roll call',
        topic: session.topic ?? '',
        sessionStatus: session.status,
        matricule: student?.matricule ?? '',
        studentName: student ? `${student.firstName} ${student.lastName}` : rec.studentId,
        attendanceStatus: rec.status,
      });
    }
  }

  return serializeCsv(
    [
      'date',
      'className',
      'subjectName',
      'topic',
      'sessionStatus',
      'matricule',
      'studentName',
      'attendanceStatus',
    ],
    rows
  );
}

export function exportStudentsCsv(
  students: readonly StudentDoc[],
  classes: readonly ClassDoc[]
): string {
  const classesById = new Map(classes.map((c) => [c.id, c]));
  const sorted = [...students].sort((a, b) =>
    `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)
  );

  return serializeCsv(
    ['firstName', 'lastName', 'dob', 'gender', 'className', 'matricule', 'status'],
    sorted.map((s) => ({
      firstName: s.firstName,
      lastName: s.lastName,
      dob: s.dob,
      gender: s.gender,
      className: classesById.get(s.classId)?.name ?? s.classId,
      matricule: s.matricule ?? '',
      status: s.status,
    }))
  );
}

export function exportTeachersCsv(teachers: readonly TeacherDoc[]): string {
  const sorted = [...teachers].sort((a, b) =>
    `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)
  );

  return serializeCsv(
    ['firstName', 'lastName', 'email', 'phone', 'status'],
    sorted.map((t) => ({
      firstName: t.firstName,
      lastName: t.lastName,
      email: t.email ?? '',
      phone: t.phone ?? '',
      status: t.status,
    }))
  );
}
