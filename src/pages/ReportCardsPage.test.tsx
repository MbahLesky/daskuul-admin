import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportCardsPage } from './ReportCardsPage';
import type { SchoolOpsData } from '../firebase/adminOps';
import type { SchoolWorkspaceData } from '../firebase/schoolData';

const mockPublishReportCards = vi.fn().mockResolvedValue(1);
const mockDownloadPdf = vi.fn().mockResolvedValue(undefined);

const workspaceData: SchoolWorkspaceData = {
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
      startDate: '2026-09-07',
      endDate: '2027-06-25',
      status: 'active',
      terms: [{ id: 'term_1', order: 1, startDate: '2026-09-07', endDate: '2026-12-18' }],
      sequences: [
        {
          id: 'seq_1',
          termId: 'term_1',
          order: 1,
          startDate: '2026-09-07',
          endDate: '2026-10-23',
          markDeadline: '2026-10-30',
          publishDate: '2026-11-06',
        },
      ],
    },
  ],
  levels: [{ id: 'lvl_f4', sectionType: 'secondary', name: 'Form 4', order: 1 }],
  classes: [{ id: 'cls_4a', levelId: 'lvl_f4', name: 'Form 4A' }],
  subjects: [{ id: 'sub_math', name: 'Mathematics' }],
  classSubjects: [],
  students: [
    {
      id: 'stu_1',
      firstName: 'Mercy',
      lastName: 'Bih',
      dob: '2011-05-14',
      gender: 'F',
      matricule: 'DSB-001',
      classId: 'cls_4a',
      status: 'active',
    },
  ],
  teachers: [],
  assessments: [],
};

const opsData: SchoolOpsData = {
  guardianLinks: [],
  linkCodes: [],
  linkRequests: [],
  attendanceSessions: [],
  reportCards: [
    {
      id: 'rc_1',
      studentId: 'stu_1',
      period: { type: 'sequence', id: 'seq_1' },
      version: 1,
      status: 'draft',
      publishedAt: null,
      publishedBy: null,
      snapshot: {
        schoolName: 'Demo Secondary School, Bamenda',
        academicYearLabel: '2026/2027',
        studentName: 'Mercy Bih',
        matricule: 'DSB-001',
        className: 'Form 4A',
        periodLabel: 'Term 1 · Sequence 1',
        subjects: [
          {
            subjectId: 'sub_math',
            subjectName: 'Mathematics',
            mark: 15,
            coefficient: 3,
            weighted: 45,
            remark: 'Very Good',
          },
        ],
        average: 15,
        classAverage: 15,
        rank: 1,
        classSize: 1,
        showRank: true,
        remark: 'Very Good',
      },
    },
  ],
  auditLog: [],
  members: [],
};

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'admin_1', email: 'admin@demo.cm', displayName: 'Admin' },
    profile: { uid: 'admin_1', email: 'admin@demo.cm', displayName: 'Admin', platformAdmin: false },
    loading: false,
  }),
}));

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
    data: workspaceData,
    activeYear: workspaceData.years[0]!,
    loading: false,
    error: null,
    retry: vi.fn(),
  }),
}));

vi.mock('../hooks/useSchoolOps', () => ({
  useSchoolOps: () => ({
    ops: opsData,
    loading: false,
    error: null,
    retry: vi.fn(),
  }),
}));

vi.mock('../firebase/adminOps', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../firebase/adminOps')>();
  return {
    ...actual,
    publishReportCards: (...args: unknown[]) => mockPublishReportCards(...args),
  };
});

vi.mock('../pdf', () => ({
  downloadReportCardsPdf: (...args: unknown[]) => mockDownloadPdf(...args),
}));

describe('ReportCardsPage preview, PDF export, and publish modal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('previews A4 report card, downloads PDF, and confirms publication', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <ReportCardsPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Mercy Bih')).toBeInTheDocument();
    expect(screen.getByText('15.00')).toBeInTheDocument();
    expect(screen.getByText('Very Good')).toBeInTheDocument();

    // Open A4 preview
    await user.click(screen.getByRole('button', { name: 'Preview' }));
    expect(screen.getByText('Report card preview')).toBeInTheDocument();
    expect(screen.getByText('Mathematics')).toBeInTheDocument();

    // Download PDF from preview
    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    await waitFor(() => {
      expect(mockDownloadPdf).toHaveBeenCalledTimes(1);
    });

    // Return to list and publish
    await user.click(screen.getByRole('button', { name: 'Back to report cards' }));
    await user.click(screen.getByRole('button', { name: 'Approve and publish' }));
    expect(screen.getByText('Publish 1 report cards?')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() => {
      expect(mockPublishReportCards).toHaveBeenCalledTimes(1);
    });
  });
});
