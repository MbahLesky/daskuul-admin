import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { DashboardPage } from './DashboardPage';
import type { SchoolOpsData } from '../firebase/adminOps';
import type { SchoolWorkspaceData } from '../firebase/schoolData';

const todayIso = new Date().toISOString().slice(0, 10);

const mockWorkspace: SchoolWorkspaceData = {
  school: {
    id: 'sch_1',
    name: 'Demo Secondary School, Bamenda',
    status: 'active',
    createdAt: new Date('2026-09-01T00:00:00Z'),
    sections: [{ type: 'secondary', teachingModel: 'subjectTeacher' }],
    settings: {
      attendanceMode: 'optional',
      markVisibility: 'onSubmit',
      showRank: true,
      countedTypes: ['test', 'exam'],
    },
  },
  years: [
    {
      id: 'yr_2026',
      label: '2026/2027',
      startDate: '2026-09-01',
      endDate: '2027-06-30',
      status: 'active',
      terms: [{ id: 'term_1', order: 1, startDate: '2026-09-01', endDate: '2026-12-20' }],
      sequences: [
        {
          id: 'seq_1',
          termId: 'term_1',
          order: 1,
          startDate: '2026-01-01',
          endDate: '2027-12-31',
          markDeadline: '2020-01-01', // Past deadline so unsubmitted shows Overdue
          publishDate: '2027-12-31',
        },
      ],
    },
  ],
  levels: [{ id: 'lvl_f4', sectionType: 'secondary', name: 'Form 4', order: 1 }],
  classes: [{ id: 'cls_4a', levelId: 'lvl_f4', name: 'Form 4A' }],
  subjects: [
    { id: 's_math', name: 'Mathematics' },
    { id: 's_phy', name: 'Physics' },
  ],
  classSubjects: [
    { id: 'cs_m', classId: 'cls_4a', subjectId: 's_math', teacherId: 't1', coefficient: 3, yearId: 'yr_2026' },
    { id: 'cs_p', classId: 'cls_4a', subjectId: 's_phy', teacherId: 't2', coefficient: 2, yearId: 'yr_2026' },
  ],
  students: [
    { id: 'stu_1', firstName: 'Mercy', lastName: 'Bih', dob: '2011-05-14', gender: 'F', classId: 'cls_4a', status: 'active' },
  ],
  teachers: [
    { id: 't1', firstName: 'Emmanuel', lastName: 'Tabe', status: 'active' },
  ],
  assessments: [
    { id: 'a1', classSubjectId: 'cs_m', sequenceId: 'seq_1', type: 'test', title: 'Test 1', date: todayIso, status: 'submitted' },
  ],
};

const mockOps: SchoolOpsData = {
  guardianLinks: [],
  linkCodes: [],
  linkRequests: [
    {
      id: 'req_1',
      parentUid: 'par_1',
      parentName: 'Mrs. Bih',
      studentName: 'Mercy Bih',
      relationship: 'Mother',
      status: 'pending',
      createdAt: new Date(),
    },
  ],
  attendanceSessions: [
    {
      id: 'att_1',
      classId: 'cls_4a',
      date: todayIso,
      startedBy: 'uid_t1',
      status: 'submitted',
    },
  ],
  reportCards: [],
  auditLog: [
    {
      id: 'aud_1',
      actorUid: 'admin_1',
      actorRole: 'schoolAdmin',
      action: 'reportCards.publish',
      entityPath: 'schools/sch_1/reportCards',
      before: null,
      after: { publishedCount: 12 },
      createdAt: new Date(),
    },
  ],
  members: [],
};

vi.mock('../context/SchoolContext', () => ({
  useSchools: () => ({
    memberships: [],
    activeSchool: {
      schoolId: 'sch_1',
      schoolName: 'Demo Secondary School, Bamenda',
      schoolStatus: 'active',
      uid: 'admin_1',
      role: 'schoolAdmin',
      status: 'active',
      children: [],
    },
    loading: false,
    error: null,
    isOffline: false,
    selectSchool: vi.fn(),
    retry: vi.fn(),
  }),
}));

vi.mock('../hooks/useSchoolWorkspace', () => ({
  useSchoolWorkspace: () => ({
    data: mockWorkspace,
    activeYear: mockWorkspace.years[0]!,
    loading: false,
    error: null,
    retry: vi.fn(),
  }),
}));

vi.mock('../hooks/useSchoolOps', () => ({
  useSchoolOps: () => ({
    ops: mockOps,
    loading: false,
    error: null,
    retry: vi.fn(),
  }),
}));

describe('DashboardPage live KPIs, matrix, and attention panel', () => {
  it('renders KPI counts, class x subject marks matrix with Submitted & Overdue chips, pending link requests, and audit activity', () => {
    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );

    expect(screen.getByText('School dashboard')).toBeInTheDocument();
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('Submitted')).toBeInTheDocument();
    expect(screen.getAllByText('Overdue').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('1 parent link requests')).toBeInTheDocument();
    expect(screen.getByText('Published report cards')).toBeInTheDocument();
  });
});
