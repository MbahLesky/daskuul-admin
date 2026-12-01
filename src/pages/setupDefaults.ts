import type { AcademicYearDoc, SectionType, TeachingModel } from '../types/models';

export function createLocalId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const stamp = Date.now().toString(36).slice(-5);
  return `${prefix}_${stamp}_${rand}`;
}

export function defaultTeachingModel(section: SectionType): TeachingModel {
  return section === 'nursery' || section === 'primary' ? 'classTeacher' : 'subjectTeacher';
}

export function createDefaultAcademicYear(): AcademicYearDoc {
  return {
    id: '',
    label: '2026/2027',
    startDate: '2026-09-07',
    endDate: '2027-06-25',
    status: 'active',
    terms: [
      { id: 'term_1', order: 1, startDate: '2026-09-07', endDate: '2026-12-18' },
      { id: 'term_2', order: 2, startDate: '2027-01-04', endDate: '2027-04-02' },
      { id: 'term_3', order: 3, startDate: '2027-04-19', endDate: '2027-06-25' },
    ],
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
      {
        id: 'seq_2',
        termId: 'term_1',
        order: 2,
        startDate: '2026-10-26',
        endDate: '2026-12-18',
        markDeadline: '2026-12-11',
        publishDate: '2026-12-15',
      },
      {
        id: 'seq_3',
        termId: 'term_2',
        order: 3,
        startDate: '2027-01-04',
        endDate: '2027-02-12',
        markDeadline: '2027-02-17',
        publishDate: '2027-02-22',
      },
      {
        id: 'seq_4',
        termId: 'term_2',
        order: 4,
        startDate: '2027-02-15',
        endDate: '2027-04-02',
        markDeadline: '2027-03-26',
        publishDate: '2027-04-02',
      },
      {
        id: 'seq_5',
        termId: 'term_3',
        order: 5,
        startDate: '2027-04-19',
        endDate: '2027-05-14',
        markDeadline: '2027-05-19',
        publishDate: '2027-05-24',
      },
      {
        id: 'seq_6',
        termId: 'term_3',
        order: 6,
        startDate: '2027-05-17',
        endDate: '2027-06-25',
        markDeadline: '2027-06-21',
        publishDate: '2027-06-25',
      },
    ],
  };
}

export const PRESET_LEVELS_BY_SECTION: Record<
  SectionType,
  readonly { readonly name: string; readonly defaultClasses: readonly string[] }[]
> = {
  nursery: [
    { name: 'Nursery 1', defaultClasses: ['Nursery 1A'] },
    { name: 'Nursery 2', defaultClasses: ['Nursery 2A'] },
  ],
  primary: [
    { name: 'Class 4', defaultClasses: ['Class 4A'] },
    { name: 'Class 5', defaultClasses: ['Class 5A', 'Class 5B'] },
    { name: 'Class 6', defaultClasses: ['Class 6A'] },
  ],
  secondary: [
    { name: 'Form 4', defaultClasses: ['Form 4A', 'Form 4B'] },
    { name: 'Form 5', defaultClasses: ['Form 5A'] },
  ],
  highSchool: [
    { name: 'Lower Sixth', defaultClasses: ['Lower Sixth Science'] },
    { name: 'Upper Sixth', defaultClasses: ['Upper Sixth Science'] },
  ],
};

export interface SubjectPreset {
  readonly name: string;
  readonly coefficient: number;
  readonly components?: readonly string[];
}

export const PRESET_SUBJECTS_SECONDARY: readonly SubjectPreset[] = [
  { name: 'Mathematics', coefficient: 3 },
  { name: 'English', coefficient: 3 },
  { name: 'Physics', coefficient: 2 },
  { name: 'Chemistry', coefficient: 2, components: ['Chemistry Theory', 'Chemistry Practical'] },
  { name: 'Biology', coefficient: 2 },
  { name: 'History', coefficient: 2 },
  { name: 'French', coefficient: 2 },
];

export const PRESET_SUBJECTS_PRIMARY: readonly SubjectPreset[] = [
  { name: 'English', coefficient: 1 },
  { name: 'Mathematics', coefficient: 1 },
  { name: 'Science', coefficient: 1 },
  { name: 'Social Studies', coefficient: 1 },
  { name: 'French', coefficient: 1 },
];
