import {
  annualAverage,
  classAverage,
  compositeSubjectMark,
  rank,
  remark,
  studentAverage,
  subjectMark,
  termAverage,
  weightedMark,
} from './grading';
import { roundHalfUp, type Rational } from './rational';
import type {
  AcademicYearDoc,
  AssessmentDoc,
  AssessmentType,
  ClassDoc,
  ClassSubjectDoc,
  MarkDoc,
  ReportCardPeriodType,
  ReportCardSnapshot,
  ReportCardSubjectSnapshot,
  StudentDoc,
  SubjectDoc,
} from '../types/models';

export interface BuildClassReportSnapshotsInput {
  readonly schoolName: string;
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
  readonly existingCommentsByStudent?: ReadonlyMap<
    string,
    { readonly teacherComment?: string; readonly principalComment?: string }
  >;
}

export interface GeneratedStudentSnapshot {
  readonly studentId: string;
  readonly snapshot: ReportCardSnapshot;
}

interface TopLevelSubjectGroup {
  readonly subject: SubjectDoc;
  readonly coefficient: number;
  readonly classSubjectIds: readonly string[];
  readonly isComposite: boolean;
}

function buildSubjectGroups(
  classId: string,
  yearId: string,
  subjects: readonly SubjectDoc[],
  classSubjects: readonly ClassSubjectDoc[]
): TopLevelSubjectGroup[] {
  const relevantCS = classSubjects.filter((cs) => cs.classId === classId && cs.yearId === yearId);
  const csBySubjectId = new Map(relevantCS.map((cs) => [cs.subjectId, cs]));
  const subjectsById = new Map(subjects.map((s) => [s.id, s]));

  const parentIds = new Set<string>();
  for (const cs of relevantCS) {
    const subj = subjectsById.get(cs.subjectId);
    if (!subj) continue;
    parentIds.add(subj.parentSubjectId ?? subj.id);
  }

  const groups: TopLevelSubjectGroup[] = [];
  for (const topId of parentIds) {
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

export function resolvePeriodLabel(
  academicYear: AcademicYearDoc,
  periodType: ReportCardPeriodType,
  periodId: string
): string {
  if (periodType === 'sequence') {
    const seq = academicYear.sequences.find((s) => s.id === periodId);
    const term = seq ? academicYear.terms.find((t) => t.id === seq.termId) : undefined;
    if (seq && term) return `Term ${term.order} · Sequence ${seq.order}`;
    if (seq) return `Sequence ${seq.order}`;
    return periodId;
  }
  if (periodType === 'term') {
    const term = academicYear.terms.find((t) => t.id === periodId);
    return term ? `Term ${term.order}` : periodId;
  }
  return `Annual · ${academicYear.label}`;
}

export function buildClassReportSnapshots(
  input: BuildClassReportSnapshotsInput
): GeneratedStudentSnapshot[] {
  const {
    schoolName,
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
    existingCommentsByStudent,
  } = input;

  const groups = buildSubjectGroups(classDoc.id, academicYear.id, subjects, classSubjects);
  const classStudents = students
    .filter((s) => s.classId === classDoc.id && s.status === 'active')
    .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`));

  const periodLabel = resolvePeriodLabel(academicYear, periodType, periodId);
  const targetSeqIds =
    periodType === 'sequence'
      ? [periodId]
      : periodType === 'term'
        ? academicYear.sequences
            .filter((s) => s.termId === periodId)
            .sort((a, b) => a.order - b.order)
            .map((s) => s.id)
        : academicYear.sequences.sort((a, b) => a.order - b.order).map((s) => s.id);

  const computed = classStudents.map((student) => {
    const subjectSnapshots: ReportCardSubjectSnapshot[] = groups.map((group) => {
      let markRational: Rational | null = null;
      if (periodType === 'sequence') {
        const seqId = targetSeqIds[0];
        markRational = seqId
          ? computeGroupMarkForSequence(
              student.id,
              group,
              seqId,
              assessments,
              marksByAssessmentId,
              countedTypes
            )
          : null;
      } else if (periodType === 'term') {
        const seqMarks = targetSeqIds.map((seqId) =>
          computeGroupMarkForSequence(
            student.id,
            group,
            seqId,
            assessments,
            marksByAssessmentId,
            countedTypes
          )
        );
        markRational = termAverage(seqMarks);
      } else {
        const termMarks = academicYear.terms.map((term) => {
          const seqIds = academicYear.sequences
            .filter((s) => s.termId === term.id)
            .map((s) => s.id);
          return termAverage(
            seqIds.map((seqId) =>
              computeGroupMarkForSequence(
                student.id,
                group,
                seqId,
                assessments,
                marksByAssessmentId,
                countedTypes
              )
            )
          );
        });
        markRational = annualAverage(termMarks);
      }

      const weightedRational = weightedMark(markRational, group.coefficient);
      return {
        subjectId: group.subject.id,
        subjectName: group.subject.name,
        mark: markRational ? roundHalfUp(markRational, 2) : null,
        coefficient: group.coefficient,
        weighted: weightedRational ? roundHalfUp(weightedRational, 2) : null,
        remark: remark(markRational),
      };
    });

    let avgRational: Rational | null = null;
    if (periodType === 'sequence') {
      const seqId = targetSeqIds[0];
      avgRational = seqId
        ? studentAverage(
            groups.map((group) => ({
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
        : null;
    } else if (periodType === 'term') {
      avgRational = termAverage(
        targetSeqIds.map((seqId) =>
          studentAverage(
            groups.map((group) => ({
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
        )
      );
    } else {
      avgRational = annualAverage(
        academicYear.terms.map((term) => {
          const seqIds = academicYear.sequences
            .filter((s) => s.termId === term.id)
            .map((s) => s.id);
          return termAverage(
            seqIds.map((seqId) =>
              studentAverage(
                groups.map((group) => ({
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
            )
          );
        })
      );
    }

    return {
      student,
      subjectSnapshots,
      avgRational,
    };
  });

  const ranks = rank(computed.map((c) => c.avgRational));
  const clsAvgRational = classAverage(computed.map((c) => c.avgRational));
  const clsAvgRounded = clsAvgRational ? roundHalfUp(clsAvgRational, 2) : null;

  return computed.map((item, idx) => {
    const existingComments = existingCommentsByStudent?.get(item.student.id);
    const snapshot: ReportCardSnapshot = {
      schoolName,
      academicYearLabel: academicYear.label,
      studentName: `${item.student.firstName} ${item.student.lastName}`,
      matricule: item.student.matricule,
      className: classDoc.name,
      periodLabel,
      subjects: item.subjectSnapshots,
      average: item.avgRational ? roundHalfUp(item.avgRational, 2) : null,
      classAverage: clsAvgRounded,
      rank: ranks[idx] ?? null,
      classSize: classStudents.length,
      showRank,
      remark: remark(item.avgRational),
      teacherComment: existingComments?.teacherComment,
      principalComment: existingComments?.principalComment,
    };
    return {
      studentId: item.student.id,
      snapshot,
    };
  });
}
