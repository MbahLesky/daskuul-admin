import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SetupWizardPage } from './SetupWizardPage';
import type { SchoolWorkspaceData } from '../firebase/schoolData';

const mockSaveSchoolInfoStep = vi.fn().mockResolvedValue(undefined);
const mockSaveAcademicYearStep = vi.fn().mockResolvedValue('yr_2026');
const mockSaveLevelsAndClassesStep = vi.fn().mockResolvedValue(undefined);
const mockSaveSubjectsStep = vi.fn().mockResolvedValue(undefined);
const mockSaveTeacherAssignmentsStep = vi.fn().mockResolvedValue(undefined);

const emptyWorkspace: SchoolWorkspaceData = {
  school: {
    id: 'sch_empty',
    name: 'New Demo School, Bamenda',
    status: 'active',
    createdAt: new Date('2026-09-01T00:00:00Z'),
    sections: [],
    settings: {
      attendanceMode: 'optional',
      markVisibility: 'onSubmit',
      showRank: true,
      countedTypes: ['test', 'exam'],
    },
  },
  years: [],
  levels: [],
  classes: [],
  subjects: [],
  classSubjects: [],
  students: [],
  teachers: [],
  assessments: [],
};

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'uid_admin', email: 'admin@demo.cm', displayName: 'School Admin' },
    profile: { uid: 'uid_admin', email: 'admin@demo.cm', displayName: 'School Admin', platformAdmin: false },
    loading: false,
  }),
}));

vi.mock('../context/SchoolContext', () => ({
  useSchools: () => ({
    memberships: [
      {
        schoolId: 'sch_empty',
        schoolName: 'New Demo School, Bamenda',
        schoolStatus: 'active',
        uid: 'uid_admin',
        role: 'schoolAdmin',
        status: 'active',
        children: [],
      },
    ],
    activeSchool: {
      schoolId: 'sch_empty',
      schoolName: 'New Demo School, Bamenda',
      schoolStatus: 'active',
      uid: 'uid_admin',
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
    data: emptyWorkspace,
    activeYear: null,
    loading: false,
    error: null,
    retry: vi.fn(),
  }),
}));

vi.mock('../firebase/schoolData', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../firebase/schoolData')>();
  return {
    ...actual,
    saveSchoolInfoStep: (...args: unknown[]) => mockSaveSchoolInfoStep(...args),
    saveAcademicYearStep: (...args: unknown[]) => mockSaveAcademicYearStep(...args),
    saveLevelsAndClassesStep: (...args: unknown[]) => mockSaveLevelsAndClassesStep(...args),
    saveSubjectsStep: (...args: unknown[]) => mockSaveSubjectsStep(...args),
    saveTeacherAssignmentsStep: (...args: unknown[]) => mockSaveTeacherAssignmentsStep(...args),
  };
});

describe('SetupWizardPage six-step flow from empty school', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('walks through School -> Academic year (with + Add sequence) -> Classes presets -> Subjects', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <SetupWizardPage />
      </MemoryRouter>
    );

    // Step 1: School info
    expect(screen.getByRole('heading', { name: 'School information' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));

    await waitFor(() => {
      expect(mockSaveSchoolInfoStep).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('heading', { name: 'Set your academic year' })).toBeInTheDocument();
    });

    // Step 2: Academic year has 3 terms and lets admin add a sequence
    expect(screen.getByText('Term 1')).toBeInTheDocument();
    expect(screen.getByText('Term 2')).toBeInTheDocument();
    expect(screen.getByText('Term 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ Add sequence' }));
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));

    await waitFor(() => {
      expect(mockSaveAcademicYearStep).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('heading', { name: 'Levels and classes' })).toBeInTheDocument();
    });

    // Step 3: Load Cameroon presets and save levels & classes
    await user.click(screen.getAllByRole('button', { name: 'Add Cameroon presets' })[0]!);
    expect(screen.getByText('Form 4A')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));

    await waitFor(() => {
      expect(mockSaveLevelsAndClassesStep).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('heading', { name: 'Subjects and coefficients' })).toBeInTheDocument();
    });

    // Step 4: Load common subjects (including Chemistry composite components) and save
    await user.click(screen.getAllByRole('button', { name: 'Load common subjects' })[0]!);
    expect(screen.getAllByText('Chemistry Theory').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));

    await waitFor(() => {
      expect(mockSaveSubjectsStep).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('heading', { name: 'Import teachers and students' })).toBeInTheDocument();
    });
  });
});
