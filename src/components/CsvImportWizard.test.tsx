import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CsvImportWizard } from './CsvImportWizard';
import type { CsvSchoolContext } from '../csv';

const MOCK_CTX: CsvSchoolContext = {
  activeYear: null,
  classes: [{ id: 'cls_4a', levelId: 'lvl_f4', name: 'Form 4A' }],
  subjects: [],
  classSubjects: [],
  students: [
    {
      id: 'stu_existing',
      firstName: 'Mercy',
      lastName: 'Bih',
      dob: '2011-05-14',
      gender: 'F',
      matricule: 'DSB-2026-001',
      classId: 'cls_4a',
      status: 'active',
    },
  ],
  teachers: [],
  assessments: [],
};

describe('CsvImportWizard UI flow', () => {
  it('walks through template, upload, preview with row errors, confirm, and result report', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn().mockResolvedValue({
      importedCount: 1,
      createdCount: 1,
      updatedCount: 0,
      batchCount: 1,
    });

    render(
      <CsvImportWizard
        kind="students"
        schoolContext={MOCK_CTX}
        onCommit={onCommit}
      />
    );

    // Step 1: Download template step visible
    expect(screen.getByText('Import students from CSV')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue to upload' }));

    // Step 2: Upload a CSV containing 1 valid row and 3 invalid rows
    const csvContent = [
      'firstName,lastName,dob,gender,className,matricule,status',
      'Grace,Nche,2011-05-14,F,Form 4A,DSB-2026-010,active',
      'Elvis,Fon,2011-05-14,M,Form 4Z,DSB-2026-011,active',
      'Brian,Aka,,M,Form 4A,DSB-2026-012,active',
      'Paul,Nfor,2011-05-14,M,Form 4A,DSB-2026-001,active',
    ].join('\n');

    const file = new File([csvContent], 'students_form4a.csv', { type: 'text/csv' });
    // JSDOM File may not implement .text() in some versions; ensure it works cleanly
    if (typeof file.text !== 'function') {
      Object.defineProperty(file, 'text', {
        value: async () => csvContent,
      });
    }

    const input = document.getElementById('csv-upload-students') as HTMLInputElement;
    await user.upload(input, file);

    // Step 3: Preview shows valid count, problem count, and exact row error reasons
    await waitFor(() => {
      expect(screen.getByText('Check your student import')).toBeInTheDocument();
    });
    expect(screen.getByText('1 valid rows')).toBeInTheDocument();
    expect(screen.getByText('3 with problems')).toBeInTheDocument();
    expect(screen.getByText('Class not found')).toBeInTheDocument();
    expect(screen.getByText('Missing date of birth')).toBeInTheDocument();
    expect(screen.getByText('Matricule already exists')).toBeInTheDocument();

    // Confirm import of valid rows
    await user.click(screen.getByRole('button', { name: 'Import valid rows' }));

    // Step 4: Result report
    await waitFor(() => {
      expect(screen.getByText('Import complete')).toBeInTheDocument();
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0]?.[0]).toBe('students');
    expect(onCommit.mock.calls[0]?.[1]).toHaveLength(1);
    expect(screen.getByText('Your students are ready')).toBeInTheDocument();
  });
});
