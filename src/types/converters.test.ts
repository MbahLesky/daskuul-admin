import { describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase/firestore';
import {
  academicYearFromDoc,
  assessmentFromDoc,
  auditLogFromDoc,
  markFromDoc,
  memberFromDoc,
  reportCardFromDoc,
  schoolFromDoc,
} from './converters';

describe('Firestore converters (Section 5 models)', () => {
  it('parses SchoolDoc with sections and settings defaults', () => {
    const created = Timestamp.fromDate(new Date('2026-09-01T00:00:00.000Z'));
    const school = schoolFromDoc('demo-sec', {
      name: 'Demo Secondary School, Bamenda',
      status: 'active',
      createdAt: created,
      sections: [{ type: 'secondary', teachingModel: 'subjectTeacher' }],
      settings: {
        attendanceMode: 'required',
        markVisibility: 'onSubmit',
        showRank: true,
        countedTypes: ['test', 'exam'],
      },
    });
    expect(school.id).toBe('demo-sec');
    expect(school.sections).toEqual([{ type: 'secondary', teachingModel: 'subjectTeacher' }]);
    expect(school.settings.countedTypes).toEqual(['test', 'exam']);
    expect(school.createdAt.toISOString()).toBe('2026-09-01T00:00:00.000Z');
  });

  it('distinguishes zero score from absent in MarkDoc', () => {
    const zeroMark = markFromDoc('stu-1', {
      score: 0,
      absent: false,
      enteredBy: 'teacher-uid',
      teacherOfRecord: 'teacher-1',
      source: 'teacher',
    });
    expect(zeroMark.score).toBe(0);
    expect(zeroMark.absent).toBe(false);

    const absentMark = markFromDoc('stu-2', {
      score: 14,
      absent: true,
      enteredBy: 'admin-uid',
      teacherOfRecord: 'teacher-1',
      source: 'admin',
      reason: 'No device or connectivity',
    });
    expect(absentMark.score).toBeNull();
    expect(absentMark.absent).toBe(true);
    expect(absentMark.reason).toBe('No device or connectivity');
  });

  it('parses MemberDoc, AcademicYearDoc, AssessmentDoc, ReportCardDoc, and AuditLogDoc', () => {
    const member = memberFromDoc('p1', {
      uid: 'p1',
      role: 'parent',
      children: ['stu-1', 'stu-2'],
      status: 'active',
    });
    expect(member.children).toEqual(['stu-1', 'stu-2']);

    const year = academicYearFromDoc('y2026', {
      label: '2026/2027',
      startDate: '2026-09-07',
      endDate: '2027-06-25',
      status: 'active',
      terms: [{ id: 't1', order: 1, startDate: '2026-09-07', endDate: '2026-12-18' }],
      sequences: [
        {
          id: 's1',
          termId: 't1',
          order: 1,
          startDate: '2026-09-07',
          endDate: '2026-10-23',
          markDeadline: '2026-10-30',
          publishDate: '2026-11-06',
        },
      ],
    });
    expect(year.sequences).toHaveLength(1);

    const assessment = assessmentFromDoc('a1', {
      classSubjectId: 'cs1',
      sequenceId: 's1',
      type: 'test',
      title: 'Test 1',
      date: '2026-11-18',
      status: 'submitted',
    });
    expect(assessment.status).toBe('submitted');

    const card = reportCardFromDoc('rc1', {
      studentId: 'stu-1',
      period: { type: 'sequence', id: 's1' },
      version: 1,
      status: 'published',
      snapshot: {
        schoolName: 'Demo Secondary School, Bamenda',
        academicYearLabel: '2026/2027',
        studentName: 'Bih Mercy',
        className: 'Form 4A',
        periodLabel: 'Term 1, Sequence 1',
        subjects: [
          {
            subjectId: 'maths',
            subjectName: 'Mathematics',
            mark: 15,
            coefficient: 3,
            weighted: 45,
            remark: 'Very Good',
          },
        ],
        average: 12.43,
        classAverage: 11.52,
        rank: 2,
        classSize: 12,
        showRank: true,
        remark: 'Good',
      },
      publishedAt: Timestamp.fromDate(new Date('2026-12-15T10:00:00.000Z')),
      publishedBy: 'admin-uid',
    });
    expect(card.snapshot.average).toBe(12.43);
    expect(card.publishedAt?.toISOString()).toBe('2026-12-15T10:00:00.000Z');

    const log = auditLogFromDoc('log1', {
      actorUid: 'admin-uid',
      actorRole: 'schoolAdmin',
      action: 'assessment.unlock',
      entityPath: 'schools/demo-sec/assessments/a1',
      before: { status: 'submitted' },
      after: { status: 'unlocked' },
      reason: 'Correction requested',
      createdAt: Timestamp.fromDate(new Date('2026-11-20T09:00:00.000Z')),
    });
    expect(log.action).toBe('assessment.unlock');
  });
});
