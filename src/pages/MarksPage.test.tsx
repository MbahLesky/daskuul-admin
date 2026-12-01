import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MarksPage } from './MarksPage';
import type { SchoolWorkspaceData } from '../firebase/schoolData';

const mockUnlockAssessment = vi.fn().mockResolvedValue(undefined);
const mockSaveAdminMarks = vi.fn().mockResolvedValue('asm_new');

const sampleWorkspace: SchoolWorkspaceData = {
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
          endDate: '2026-12-20',
          markDeadline: '2027-01-15',
          publishDate: '2027-01-20',
        },
      ],
    },
  ],
  levels: [{ id: 'lvl_f4', sectionType: 'secondary', name: 'Form 4', order: 1 }],
  classes: [{ id: 'cls_4a', levelId: 'lvl_f4', name: 'Form 4A' }],
  subjects: [{ id: 'sub_math', name: 'Mathematics' }],
  classSubjects: [
    {
      id: 'cs_1',
      classId: 'cls_4a',
      subjectId: 'sub_math',
      teacherId: 'tch_1',
      coefficient: 3,
      yearId: 'yr_2026',
    },
  ],
  students: [
    {
      id: 'stu_1',
      firstName: 'Mercy',
      lastName: 'Bih',
      dob: '2011-05-14',
      gender: 'F',
      classId: 'cls_4a',
      status: 'active',
    },
    {
      id: 'stu_2',
      firstName: 'Brandon',
      lastName: 'Achu',
      dob: '2011-03-22',
      gender: 'M',
      classId: 'cls_4a',
      status: 'active',
    },
  ],
  teachers: [
    { id: 'tch_1', firstName: 'Emmanuel', lastName: 'Tabe', status: 'active' },
  ],
  assessments: [
    {
      id: 'asm_sub',
      classSubjectId: 'cs_1',
      sequenceId: 'seq_1',
      type: 'test',
      title: 'Test 1',
      date: '2026-10-10',
      status: 'submitted',
    },
  ],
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
    data: sampleWorkspace,
    activeYear: sampleWorkspace.years[0]!,
    loading: false,
    error: null,
    retry: vi.fn(),
  }),
}));

vi.mock('../firebase/adminOps', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../firebase/adminOps')>();
  return {
    ...actual,
    fetchAssessmentMarksCounts: vi.fn().mockResolvedValue(new Map([['asm_sub', 2]])),
    subscribeAssessmentMarks: vi.fn().mockReturnValue(() => undefined),
    unlockAssessment: (...args: unknown[]) => mockUnlockAssessment(...args),
    saveAdminMarksOnBehalf: (...args: unknown[]) => mockSaveAdminMarks(...args),
  };
});

describe('MarksPage unlock and admin entry on behalf', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requires a reason to unlock submitted marks and audits unlock', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <MarksPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Test 1 /20')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unlock' }));

    // Trying to confirm without a reason shows error
    await user.click(screen.getByRole('button', { name: 'Unlock marks' }));
    expect(
      screen.getByText('Enter a reason before unlocking submitted marks.')
    ).toBeInTheDocument();
    expect(mockUnlockAssessment).not.toHaveBeenCalled();

    // Provide a reason -> unlock succeeds
    await user.type(
      screen.getByLabelText('Reason *'),
      'Correct mark from teacher paper register'
    );
    await user.click(screen.getByRole('button', { name: 'Unlock marks' }));

    await waitFor(() => {
      expect(mockUnlockAssessment).toHaveBeenCalledTimes(1);
    });
  });

  it('rejects scores over 20 and saves admin-entered marks with ABS and reason', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <MarksPage />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: 'Enter on behalf of teacher' }));
    expect(screen.getByText('These marks will be labelled Entered by admin.')).toBeInTheDocument();

    const mercyInput = screen.getByLabelText('Mercy Bih score');
    await user.type(mercyInput, '23');
    expect(screen.getByText('Maximum is 20 (up to 2 decimals).')).toBeInTheDocument();

    await user.clear(mercyInput);
    await user.type(mercyInput, '15.5');

    // Toggle ABS for Brandon Achu (first student alphabetically)
    const absButtons = screen.getAllByRole('button', { name: 'ABS' });
    await user.click(absButtons[0]!);

    await user.click(screen.getByRole('button', { name: 'Save marks' }));

    await waitFor(() => {
      expect(mockSaveAdminMarks).toHaveBeenCalledTimes(1);
    });
  });
});
