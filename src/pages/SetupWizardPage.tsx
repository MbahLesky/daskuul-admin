import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ListChecks,
  Plus,
  Trash2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { CsvImportWizard, type AnyValidatedRow } from '../components/CsvImportWizard';
import { PageHeader } from '../components/PageHeader';
import { RegisterSchoolForm } from '../components/RegisterSchoolForm';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusState';
import { useAuth } from '../context/AuthContext';
import { useSchools } from '../context/SchoolContext';
import {
  UNASSIGNED_TEACHER_ID,
  parseFlexibleDate,
  type CsvImportKind,
  type CsvSchoolContext,
  type ValidatedStudentRow,
  type ValidatedTeacherRow,
} from '../csv';
import type { AuditActor } from '../firebase/batch';
import {
  commitStudentsImport,
  commitTeachersImport,
  createSingleStudent,
  createSingleTeacher,
  saveAcademicYearStep,
  saveLevelsAndClassesStep,
  saveSchoolInfoStep,
  saveSubjectsStep,
  saveTeacherAssignmentsStep,
  type CsvCommitResult,
} from '../firebase/schoolData';
import { useSchoolWorkspace } from '../hooks/useSchoolWorkspace';
import { strings } from '../strings/en';
import type {
  AcademicYearDoc,
  ClassDoc,
  ClassSubjectDoc,
  LevelDoc,
  SchoolSection,
  SectionType,
  SequenceConfig,
  SubjectDoc,
  TeachingModel,
} from '../types/models';
import {
  PRESET_LEVELS_BY_SECTION,
  PRESET_SUBJECTS_PRIMARY,
  PRESET_SUBJECTS_SECONDARY,
  createDefaultAcademicYear,
  createLocalId,
  defaultTeachingModel,
} from './setupDefaults';

type SetupStep = 1 | 2 | 3 | 4 | 5 | 6;

const ALL_SECTION_TYPES: readonly SectionType[] = [
  'nursery',
  'primary',
  'secondary',
  'highSchool',
];

export function SetupWizardPage() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { activeSchool, loading: schoolsLoading, retry: retrySchools } = useSchools();
  const {
    data: workspace,
    activeYear,
    loading: workspaceLoading,
    error: workspaceError,
    retry: retryWorkspace,
  } = useSchoolWorkspace(activeSchool?.schoolId ?? null);

  const [step, setStep] = useState<SetupStep>(1);
  const [saving, setSaving] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const [stepNotice, setStepNotice] = useState<string | null>(null);

  // Step 1 state: School info & sections
  const [schoolName, setSchoolName] = useState('');
  const [sections, setSections] = useState<SchoolSection[]>([]);

  // Step 2 state: Academic year
  const [yearDraft, setYearDraft] = useState<AcademicYearDoc>(createDefaultAcademicYear);
  const [expandedTerms, setExpandedTerms] = useState<Record<string, boolean>>({
    term_1: true,
    term_2: false,
    term_3: false,
  });

  // Step 3 state: Levels & classes
  const [levelsDraft, setLevelsDraft] = useState<LevelDoc[]>([]);
  const [classesDraft, setClassesDraft] = useState<ClassDoc[]>([]);
  const [removedLevelIds, setRemovedLevelIds] = useState<string[]>([]);
  const [removedClassIds, setRemovedClassIds] = useState<string[]>([]);
  const [newLevelName, setNewLevelName] = useState('');
  const [newLevelSection, setNewLevelSection] = useState<SectionType>('secondary');
  const [newClassByLevel, setNewClassByLevel] = useState<Record<string, string>>({});

  // Step 4 state: Subjects & class-subject coefficients
  const [subjectsDraft, setSubjectsDraft] = useState<SubjectDoc[]>([]);
  const [classSubjectsDraft, setClassSubjectsDraft] = useState<ClassSubjectDoc[]>([]);
  const [removedSubjectIds, setRemovedSubjectIds] = useState<string[]>([]);
  const [removedClassSubjectIds, setRemovedClassSubjectIds] = useState<string[]>([]);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectParentId, setNewSubjectParentId] = useState('');
  const [selectedClassIdForSubjects, setSelectedClassIdForSubjects] = useState('');

  // Step 5 state: Import people (CSV + quick manual add)
  const [peopleTab, setPeopleTab] = useState<'teachers' | 'students'>('teachers');
  const [showManualTeacher, setShowManualTeacher] = useState(false);
  const [showManualStudent, setShowManualStudent] = useState(false);
  const [manualTeacher, setManualTeacher] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
  });
  const [manualStudent, setManualStudent] = useState({
    firstName: '',
    lastName: '',
    dob: '',
    gender: 'F',
    classId: '',
    matricule: '',
  });

  // Hydrate drafts from live workspace when school changes or data arrives
  useEffect(() => {
    if (!workspace.school) return;
    setSchoolName(workspace.school.name);
    const nextSections =
      workspace.school.sections.length > 0
        ? workspace.school.sections
        : [{ type: 'secondary' as SectionType, teachingModel: 'subjectTeacher' as TeachingModel }];
    setSections(nextSections);
    setNewLevelSection(nextSections[0]?.type ?? 'secondary');
  }, [workspace.school]);

  useEffect(() => {
    if (activeYear) {
      setYearDraft(activeYear);
      const firstTermId = activeYear.terms[0]?.id;
      if (firstTermId) {
        setExpandedTerms((prev) =>
          Object.keys(prev).length > 0 && firstTermId in prev
            ? prev
            : { [firstTermId]: true }
        );
      }
    } else {
      const defaults = createDefaultAcademicYear();
      setYearDraft(defaults);
      setExpandedTerms({ term_1: true, term_2: false, term_3: false });
    }
  }, [activeYear]);

  useEffect(() => {
    setLevelsDraft(workspace.levels);
    setClassesDraft(workspace.classes);
    setRemovedLevelIds([]);
    setRemovedClassIds([]);
    setSelectedClassIdForSubjects((prev) =>
      prev && workspace.classes.some((c) => c.id === prev)
        ? prev
        : workspace.classes[0]?.id ?? ''
    );
    setManualStudent((prev) => ({
      ...prev,
      classId:
        prev.classId && workspace.classes.some((c) => c.id === prev.classId)
          ? prev.classId
          : workspace.classes[0]?.id ?? '',
    }));
  }, [workspace.levels, workspace.classes]);

  useEffect(() => {
    setSubjectsDraft(workspace.subjects);
    setClassSubjectsDraft(workspace.classSubjects);
    setRemovedSubjectIds([]);
    setRemovedClassSubjectIds([]);
  }, [workspace.subjects, workspace.classSubjects]);

  const schoolContext = useMemo<CsvSchoolContext>(
    () => ({
      activeYear,
      classes: workspace.classes,
      subjects: workspace.subjects,
      classSubjects: workspace.classSubjects,
      students: workspace.students,
      teachers: workspace.teachers,
      assessments: workspace.assessments,
    }),
    [activeYear, workspace]
  );

  const actor = useMemo<AuditActor | null>(() => {
    if (!user || !activeSchool) return null;
    return {
      uid: user.uid,
      role: profile?.platformAdmin ? 'platformAdmin' : activeSchool.role,
    };
  }, [user, activeSchool, profile]);

  const isAdmin = activeSchool?.role === 'schoolAdmin';
  const isSchoolActive = activeSchool?.schoolStatus === 'active';
  const canWrite = Boolean(isAdmin && isSchoolActive && actor);

  const writeBlockedReason = !isAdmin
    ? strings.shell.notAdminNotice
    : activeSchool?.schoolStatus === 'pending'
      ? strings.shell.pendingBannerDescription
      : activeSchool?.schoolStatus === 'suspended'
        ? strings.shell.suspendedBannerDescription
        : undefined;

  const stepMeta: readonly {
    readonly num: SetupStep;
    readonly short: string;
    readonly title: string;
    readonly subtitle: string;
    readonly completed: boolean;
  }[] = [
    {
      num: 1,
      ...strings.setup.steps.school,
      completed: Boolean(workspace.school && workspace.school.sections.length > 0),
    },
    {
      num: 2,
      ...strings.setup.steps.year,
      completed: Boolean(activeYear && activeYear.terms.length > 0 && activeYear.sequences.length > 0),
    },
    {
      num: 3,
      ...strings.setup.steps.classes,
      completed: workspace.levels.length > 0 && workspace.classes.length > 0,
    },
    {
      num: 4,
      ...strings.setup.steps.subjects,
      completed: workspace.subjects.length > 0 && workspace.classSubjects.length > 0,
    },
    {
      num: 5,
      ...strings.setup.steps.people,
      completed: workspace.teachers.length > 0 && workspace.students.length > 0,
    },
    {
      num: 6,
      ...strings.setup.steps.assign,
      completed:
        workspace.classSubjects.length > 0 &&
        workspace.classSubjects.every((cs) => cs.teacherId !== UNASSIGNED_TEACHER_ID),
    },
  ];

  const currentStepInfo = stepMeta[step - 1] ?? stepMeta[0]!;

  // Step 1 handlers
  const toggleSection = (type: SectionType) => {
    setSections((prev) => {
      if (prev.some((s) => s.type === type)) {
        return prev.filter((s) => s.type !== type);
      }
      return [...prev, { type, teachingModel: defaultTeachingModel(type) }];
    });
  };

  const changeTeachingModel = (type: SectionType, teachingModel: TeachingModel) => {
    setSections((prev) =>
      prev.map((s) => (s.type === type ? { ...s, teachingModel } : s))
    );
  };

  // Step 2 handlers
  const updateTermField = (termId: string, field: 'startDate' | 'endDate', value: string) => {
    setYearDraft((prev) => {
      const nextTerms = prev.terms.map((t) =>
        t.id === termId ? { ...t, [field]: value } : t
      );
      return {
        ...prev,
        startDate: nextTerms[0]?.startDate ?? prev.startDate,
        endDate: nextTerms[nextTerms.length - 1]?.endDate ?? prev.endDate,
        terms: nextTerms,
      };
    });
  };

  const updateSequenceField = (
    seqId: string,
    field: 'startDate' | 'endDate' | 'markDeadline' | 'publishDate',
    value: string
  ) => {
    setYearDraft((prev) => ({
      ...prev,
      sequences: prev.sequences.map((s) =>
        s.id === seqId ? { ...s, [field]: value } : s
      ),
    }));
  };

  const addSequenceToTerm = (termId: string) => {
    setYearDraft((prev) => {
      if (prev.sequences.length >= 18) return prev;
      const term = prev.terms.find((t) => t.id === termId);
      const termSeqs = prev.sequences.filter((s) => s.termId === termId);
      const lastSeq = termSeqs[termSeqs.length - 1];
      const nextOrder = prev.sequences.length + 1;
      const newSeq: SequenceConfig = {
        id: createLocalId('seq'),
        termId,
        order: nextOrder,
        startDate: lastSeq?.endDate ?? term?.startDate ?? prev.startDate,
        endDate: term?.endDate ?? prev.endDate,
        markDeadline: term?.endDate ?? prev.endDate,
        publishDate: term?.endDate ?? prev.endDate,
      };
      const updated = [...prev.sequences, newSeq].map((s, idx) => ({ ...s, order: idx + 1 }));
      return { ...prev, sequences: updated };
    });
  };

  const removeSequence = (seqId: string) => {
    setYearDraft((prev) => {
      const target = prev.sequences.find((s) => s.id === seqId);
      if (!target) return prev;
      const siblings = prev.sequences.filter((s) => s.termId === target.termId);
      if (siblings.length <= 1) return prev;
      const remaining = prev.sequences
        .filter((s) => s.id !== seqId)
        .map((s, idx) => ({ ...s, order: idx + 1 }));
      return { ...prev, sequences: remaining };
    });
  };

  // Step 3 handlers
  const handleAddPresetLevels = () => {
    const activeSections = sections.length > 0 ? sections : [{ type: 'secondary' as SectionType, teachingModel: 'subjectTeacher' as TeachingModel }];
    const nextLevels = [...levelsDraft];
    const nextClasses = [...classesDraft];

    for (const sec of activeSections) {
      const presets = PRESET_LEVELS_BY_SECTION[sec.type];
      for (const preset of presets) {
        let level = nextLevels.find(
          (l) => l.sectionType === sec.type && l.name.toLowerCase() === preset.name.toLowerCase()
        );
        if (!level) {
          level = {
            id: createLocalId('lvl'),
            sectionType: sec.type,
            name: preset.name,
            order: nextLevels.length + 1,
          };
          nextLevels.push(level);
        }
        for (const clsName of preset.defaultClasses) {
          const exists = nextClasses.some(
            (c) => c.name.toLowerCase() === clsName.toLowerCase()
          );
          if (!exists) {
            nextClasses.push({
              id: createLocalId('cls'),
              levelId: level.id,
              name: clsName,
            });
          }
        }
      }
    }

    setLevelsDraft(nextLevels);
    setClassesDraft(nextClasses);
  };

  const handleAddLevel = () => {
    const trimmed = newLevelName.trim();
    if (!trimmed) return;
    const next: LevelDoc = {
      id: createLocalId('lvl'),
      sectionType: newLevelSection,
      name: trimmed,
      order: levelsDraft.length + 1,
    };
    setLevelsDraft((prev) => [...prev, next]);
    setNewLevelName('');
  };

  const handleRemoveLevel = (levelId: string) => {
    const childClasses = classesDraft.filter((c) => c.levelId === levelId);
    setLevelsDraft((prev) => prev.filter((l) => l.id !== levelId));
    setClassesDraft((prev) => prev.filter((c) => c.levelId !== levelId));
    if (workspace.levels.some((l) => l.id === levelId)) {
      setRemovedLevelIds((prev) => [...prev, levelId]);
    }
    const existingChildIds = childClasses
      .filter((c) => workspace.classes.some((wc) => wc.id === c.id))
      .map((c) => c.id);
    if (existingChildIds.length > 0) {
      setRemovedClassIds((prev) => [...prev, ...existingChildIds]);
    }
  };

  const handleAddClass = (levelId: string) => {
    const raw = (newClassByLevel[levelId] ?? '').trim();
    if (!raw) return;
    setClassesDraft((prev) => [...prev, { id: createLocalId('cls'), levelId, name: raw }]);
    setNewClassByLevel((prev) => ({ ...prev, [levelId]: '' }));
  };

  const handleRemoveClass = (classId: string) => {
    setClassesDraft((prev) => prev.filter((c) => c.id !== classId));
    if (workspace.classes.some((wc) => wc.id === classId)) {
      setRemovedClassIds((prev) => [...prev, classId]);
    }
  };

  // Step 4 handlers
  const handleAddSubject = () => {
    const trimmed = newSubjectName.trim();
    if (!trimmed) return;
    const next: SubjectDoc = {
      id: createLocalId('subj'),
      name: trimmed,
      parentSubjectId: newSubjectParentId || undefined,
    };
    setSubjectsDraft((prev) => [...prev, next]);
    setNewSubjectName('');
    setNewSubjectParentId('');
  };

  const handleLoadPresetSubjects = () => {
    const hasSecondary = sections.some(
      (s) => s.type === 'secondary' || s.type === 'highSchool'
    );
    const presets = hasSecondary ? PRESET_SUBJECTS_SECONDARY : PRESET_SUBJECTS_PRIMARY;
    const nextSubjects = [...subjectsDraft];
    const nextCS = [...classSubjectsDraft];
    const targetYearId = activeYear?.id ?? yearDraft.id;
    const targetClassId = selectedClassIdForSubjects || classesDraft[0]?.id || '';

    for (const preset of presets) {
      let parent = nextSubjects.find(
        (s) => !s.parentSubjectId && s.name.toLowerCase() === preset.name.toLowerCase()
      );
      if (!parent) {
        parent = { id: createLocalId('subj'), name: preset.name };
        nextSubjects.push(parent);
      }

      if (preset.components && preset.components.length > 0) {
        for (const compName of preset.components) {
          let comp = nextSubjects.find(
            (s) =>
              s.parentSubjectId === parent!.id &&
              s.name.toLowerCase() === compName.toLowerCase()
          );
          if (!comp) {
            comp = {
              id: createLocalId('subj'),
              name: compName,
              parentSubjectId: parent.id,
            };
            nextSubjects.push(comp);
          }
          if (targetClassId && targetYearId) {
            const exists = nextCS.some(
              (cs) =>
                cs.classId === targetClassId &&
                cs.subjectId === comp!.id &&
                cs.yearId === targetYearId
            );
            if (!exists) {
              nextCS.push({
                id: createLocalId('cs'),
                classId: targetClassId,
                subjectId: comp.id,
                teacherId: UNASSIGNED_TEACHER_ID,
                coefficient: preset.coefficient,
                yearId: targetYearId,
              });
            }
          }
        }
      } else if (targetClassId && targetYearId) {
        const exists = nextCS.some(
          (cs) =>
            cs.classId === targetClassId &&
            cs.subjectId === parent!.id &&
            cs.yearId === targetYearId
        );
        if (!exists) {
          nextCS.push({
            id: createLocalId('cs'),
            classId: targetClassId,
            subjectId: parent.id,
            teacherId: UNASSIGNED_TEACHER_ID,
            coefficient: preset.coefficient,
            yearId: targetYearId,
          });
        }
      }
    }

    setSubjectsDraft(nextSubjects);
    setClassSubjectsDraft(nextCS);
  };

  const handleRemoveSubject = (subjectId: string) => {
    const childIds = subjectsDraft
      .filter((s) => s.parentSubjectId === subjectId)
      .map((s) => s.id);
    const toRemove = new Set([subjectId, ...childIds]);

    setSubjectsDraft((prev) => prev.filter((s) => !toRemove.has(s.id)));
    const removedCS = classSubjectsDraft.filter((cs) => toRemove.has(cs.subjectId));
    setClassSubjectsDraft((prev) => prev.filter((cs) => !toRemove.has(cs.subjectId)));

    for (const id of toRemove) {
      if (workspace.subjects.some((ws) => ws.id === id)) {
        setRemovedSubjectIds((prev) => [...prev, id]);
      }
    }
    for (const cs of removedCS) {
      if (workspace.classSubjects.some((wcs) => wcs.id === cs.id)) {
        setRemovedClassSubjectIds((prev) => [...prev, cs.id]);
      }
    }
  };

  const activeYearIdForSubjects = activeYear?.id ?? yearDraft.id;

  const toggleClassSubject = (classId: string, subjectId: string) => {
    if (!activeYearIdForSubjects) return;
    const existing = classSubjectsDraft.find(
      (cs) =>
        cs.classId === classId &&
        cs.subjectId === subjectId &&
        cs.yearId === activeYearIdForSubjects
    );

    if (existing) {
      setClassSubjectsDraft((prev) => prev.filter((cs) => cs.id !== existing.id));
      if (workspace.classSubjects.some((wcs) => wcs.id === existing.id)) {
        setRemovedClassSubjectIds((prev) => [...prev, existing.id]);
      }
    } else {
      setClassSubjectsDraft((prev) => [
        ...prev,
        {
          id: createLocalId('cs'),
          classId,
          subjectId,
          teacherId: UNASSIGNED_TEACHER_ID,
          coefficient: 1,
          yearId: activeYearIdForSubjects,
        },
      ]);
    }
  };

  const updateClassSubjectCoefficient = (csId: string, rawValue: string) => {
    const parsed = Number(rawValue);
    setClassSubjectsDraft((prev) =>
      prev.map((cs) =>
        cs.id === csId
          ? { ...cs, coefficient: Number.isFinite(parsed) ? parsed : cs.coefficient }
          : cs
      )
    );
  };

  const applySelectedClassSubjectsToAll = () => {
    if (!selectedClassIdForSubjects || !activeYearIdForSubjects) return;
    const sourceItems = classSubjectsDraft.filter(
      (cs) =>
        cs.classId === selectedClassIdForSubjects && cs.yearId === activeYearIdForSubjects
    );
    if (sourceItems.length === 0) return;

    const next = [...classSubjectsDraft];
    for (const cls of classesDraft) {
      if (cls.id === selectedClassIdForSubjects) continue;
      for (const src of sourceItems) {
        const existingIdx = next.findIndex(
          (cs) =>
            cs.classId === cls.id &&
            cs.subjectId === src.subjectId &&
            cs.yearId === activeYearIdForSubjects
        );
        if (existingIdx >= 0) {
          const prevItem = next[existingIdx]!;
          next[existingIdx] = { ...prevItem, coefficient: src.coefficient };
        } else {
          next.push({
            id: createLocalId('cs'),
            classId: cls.id,
            subjectId: src.subjectId,
            teacherId: UNASSIGNED_TEACHER_ID,
            coefficient: src.coefficient,
            yearId: activeYearIdForSubjects,
          });
        }
      }
    }
    setClassSubjectsDraft(next);
  };

  // Step 5 handlers (CSV + quick manual add)
  const handlePeopleCsvCommit = async (
    kind: CsvImportKind,
    validRows: readonly AnyValidatedRow[]
  ): Promise<CsvCommitResult> => {
    if (!activeSchool || !actor) {
      throw new Error(strings.common.genericError);
    }
    if (kind === 'teachers') {
      return commitTeachersImport(
        activeSchool.schoolId,
        validRows as readonly ValidatedTeacherRow[],
        actor
      );
    }
    return commitStudentsImport(
      activeSchool.schoolId,
      validRows as readonly ValidatedStudentRow[],
      actor
    );
  };

  const handleManualAddTeacher = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeSchool || !actor) return;
    setStepError(null);
    if (!manualTeacher.firstName.trim() || !manualTeacher.lastName.trim()) {
      setStepError(strings.setup.peopleStep.errorManualTeacher);
      return;
    }
    setSaving(true);
    try {
      await createSingleTeacher(
        activeSchool.schoolId,
        {
          firstName: manualTeacher.firstName.trim(),
          lastName: manualTeacher.lastName.trim(),
          email: manualTeacher.email.trim() || undefined,
          phone: manualTeacher.phone.trim() || undefined,
          status: 'active',
        },
        actor
      );
      setManualTeacher({ firstName: '', lastName: '', email: '', phone: '' });
      setStepNotice(strings.setup.peopleStep.addTeacherSuccess);
    } catch (err) {
      setStepError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setSaving(false);
    }
  };

  const handleManualAddStudent = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeSchool || !actor) return;
    setStepError(null);
    const parsedDob = parseFlexibleDate(manualStudent.dob);
    const matchedClass = workspace.classes.find((c) => c.id === manualStudent.classId);
    if (
      !manualStudent.firstName.trim() ||
      !manualStudent.lastName.trim() ||
      !parsedDob ||
      !manualStudent.gender.trim() ||
      !matchedClass
    ) {
      setStepError(strings.setup.peopleStep.errorManualStudent);
      return;
    }
    setSaving(true);
    try {
      await createSingleStudent(
        activeSchool.schoolId,
        {
          firstName: manualStudent.firstName.trim(),
          lastName: manualStudent.lastName.trim(),
          dob: parsedDob,
          gender: manualStudent.gender.trim(),
          classId: matchedClass.id,
          className: matchedClass.name,
          matricule: manualStudent.matricule.trim() || undefined,
          status: 'active',
        },
        actor
      );
      setManualStudent((prev) => ({
        ...prev,
        firstName: '',
        lastName: '',
        dob: '',
        matricule: '',
      }));
      setStepNotice(strings.setup.peopleStep.addStudentSuccess);
    } catch (err) {
      setStepError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setSaving(false);
    }
  };

  // Step 6 handlers
  const updateClassTeacher = (classId: string, teacherId: string) => {
    setClassesDraft((prev) =>
      prev.map((c) =>
        c.id === classId ? { ...c, classTeacherId: teacherId || undefined } : c
      )
    );
  };

  const applyClassTeacherToSubjects = (classId: string, teacherId: string) => {
    if (!teacherId) return;
    setClassSubjectsDraft((prev) =>
      prev.map((cs) => (cs.classId === classId ? { ...cs, teacherId } : cs))
    );
  };

  const updateClassSubjectTeacher = (csId: string, teacherId: string) => {
    setClassSubjectsDraft((prev) =>
      prev.map((cs) => (cs.id === csId ? { ...cs, teacherId } : cs))
    );
  };

  // Save & continue handler across all 6 steps
  const handleSaveAndContinue = async () => {
    if (!activeSchool || !workspace.school || !actor || !canWrite) return;
    setStepError(null);
    setStepNotice(null);

    if (step === 1) {
      if (!schoolName.trim()) {
        setStepError(strings.setup.schoolStep.errorNameRequired);
        return;
      }
      if (sections.length === 0) {
        setStepError(strings.setup.schoolStep.errorSectionRequired);
        return;
      }
      setSaving(true);
      try {
        await saveSchoolInfoStep(workspace.school, schoolName, sections, actor);
        retrySchools();
        setStep(2);
      } catch (err) {
        setStepError(err instanceof Error ? err.message : strings.common.genericError);
      } finally {
        setSaving(false);
      }
      return;
    }

    if (step === 2) {
      if (!yearDraft.label.trim()) {
        setStepError(strings.setup.yearStep.errorLabelRequired);
        return;
      }
      for (const term of yearDraft.terms) {
        if (!term.startDate || !term.endDate) {
          setStepError(strings.setup.yearStep.errorMissingDates);
          return;
        }
        if (term.startDate > term.endDate) {
          setStepError(strings.setup.yearStep.errorDateOrder);
          return;
        }
      }
      for (const seq of yearDraft.sequences) {
        if (!seq.startDate || !seq.endDate || !seq.markDeadline || !seq.publishDate) {
          setStepError(strings.setup.yearStep.errorMissingDates);
          return;
        }
        if (seq.startDate > seq.endDate) {
          setStepError(strings.setup.yearStep.errorDateOrder);
          return;
        }
      }

      setSaving(true);
      try {
        const normalizedYear: AcademicYearDoc = {
          ...yearDraft,
          startDate: yearDraft.terms[0]?.startDate ?? yearDraft.startDate,
          endDate: yearDraft.terms[yearDraft.terms.length - 1]?.endDate ?? yearDraft.endDate,
        };
        const savedId = await saveAcademicYearStep(activeSchool.schoolId, normalizedYear, actor);
        setYearDraft({ ...normalizedYear, id: savedId });
        setStep(3);
      } catch (err) {
        setStepError(err instanceof Error ? err.message : strings.common.genericError);
      } finally {
        setSaving(false);
      }
      return;
    }

    if (step === 3) {
      if (levelsDraft.length === 0 || classesDraft.length === 0) {
        setStepError(strings.setup.classesStep.errorNeedClass);
        return;
      }
      setSaving(true);
      try {
        await saveLevelsAndClassesStep(
          activeSchool.schoolId,
          levelsDraft,
          classesDraft,
          removedLevelIds,
          removedClassIds,
          actor
        );
        setStep(4);
      } catch (err) {
        setStepError(err instanceof Error ? err.message : strings.common.genericError);
      } finally {
        setSaving(false);
      }
      return;
    }

    if (step === 4) {
      if (subjectsDraft.length === 0 || classSubjectsDraft.length === 0) {
        setStepError(strings.setup.subjectsStep.errorNeedSubject);
        return;
      }
      const invalidCoef = classSubjectsDraft.some(
        (cs) => !Number.isFinite(cs.coefficient) || cs.coefficient <= 0 || cs.coefficient > 20
      );
      if (invalidCoef) {
        setStepError(strings.setup.subjectsStep.errorInvalidCoefficient);
        return;
      }
      setSaving(true);
      try {
        await saveSubjectsStep(
          activeSchool.schoolId,
          subjectsDraft,
          classSubjectsDraft,
          removedSubjectIds,
          removedClassSubjectIds,
          actor
        );
        setStep(5);
      } catch (err) {
        setStepError(err instanceof Error ? err.message : strings.common.genericError);
      } finally {
        setSaving(false);
      }
      return;
    }

    if (step === 5) {
      setStep(6);
      return;
    }

    if (step === 6) {
      setSaving(true);
      try {
        await saveTeacherAssignmentsStep(
          activeSchool.schoolId,
          classesDraft,
          classSubjectsDraft,
          actor
        );
        navigate('/');
      } catch (err) {
        setStepError(err instanceof Error ? err.message : strings.common.genericError);
      } finally {
        setSaving(false);
      }
    }
  };

  if (schoolsLoading || workspaceLoading) {
    return <LoadingState message={strings.setup.loadingWorkspace} />;
  }

  if (workspaceError) {
    return (
      <ErrorState
        title={strings.setup.loadErrorTitle}
        message={workspaceError}
        onRetry={retryWorkspace}
      />
    );
  }

  if (!activeSchool) {
    return (
      <div className="flex flex-col gap-space-lg">
        <EmptyState
          title={strings.shell.emptyTitle}
          description={strings.shell.emptyDescription}
        />
        <RegisterSchoolForm />
      </div>
    );
  }

  const standaloneSubjects = subjectsDraft.filter((s) => !s.parentSubjectId);
  const subjectsById = new Map(subjectsDraft.map((s) => [s.id, s]));
  const levelsById = new Map(levelsDraft.map((l) => [l.id, l]));
  const sectionsByType = new Map(sections.map((s) => [s.type, s]));

  // Assignable subjects for Step 4: leaf subjects (either standalone without children, or child components)
  const parentIdsWithChildren = new Set(
    subjectsDraft
      .map((s) => s.parentSubjectId)
      .filter((id): id is string => Boolean(id))
  );
  const assignableSubjects = subjectsDraft.filter((s) => !parentIdsWithChildren.has(s.id));

  const unassignedCount = classSubjectsDraft.filter(
    (cs) => cs.teacherId === UNASSIGNED_TEACHER_ID
  ).length;

  return (
    <div className="flex flex-col gap-space-lg">
      <PageHeader
        icon={ListChecks}
        title={currentStepInfo.title}
        subtitle={currentStepInfo.subtitle}
      />

      {writeBlockedReason ? (
        <div
          role="status"
          className="bg-warning-soft text-on-warning-soft border border-border rounded-card p-space-md flex items-center gap-space-sm"
        >
          <AlertTriangle className="w-space-md h-space-md shrink-0" aria-hidden="true" />
          <p className="text-body-md">{writeBlockedReason}</p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        {/* Left Vertical 6-step Stepper matching A02 */}
        <nav
          aria-label={strings.setup.stepsNavLabel}
          className="lg:col-span-3 flex flex-row lg:flex-col gap-space-xs overflow-x-auto bg-surface border border-border rounded-card p-space-xs lg:bg-transparent lg:border-0 lg:p-0"
        >
          {stepMeta.map((item) => {
            const isActive = item.num === step;
            return (
              <button
                key={item.num}
                type="button"
                aria-current={isActive ? 'step' : undefined}
                onClick={() => {
                  setStepError(null);
                  setStepNotice(null);
                  setStep(item.num);
                }}
                className={`min-h-touch px-space-sm py-space-sm rounded-control flex items-center gap-space-sm text-left shrink-0 transition-colors duration-state-change ${
                  isActive
                    ? 'bg-primary-soft text-primary text-label-lg'
                    : 'text-text-muted hover:bg-surface hover:text-text text-body-medium'
                }`}
              >
                <span
                  className={`w-space-lg h-space-lg rounded-pill flex items-center justify-center text-label-md tabular-nums shrink-0 ${
                    isActive
                      ? 'bg-primary text-on-primary'
                      : item.completed
                        ? 'bg-success-soft text-on-success-soft'
                        : 'bg-muted-surface text-text-muted'
                  }`}
                >
                  {item.completed && !isActive ? (
                    <Check className="w-space-md h-space-md" aria-hidden="true" />
                  ) : (
                    item.num
                  )}
                </span>
                <span>{item.short}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Step Content Column */}
        <div className="lg:col-span-9 flex flex-col gap-space-lg min-w-0">
          {stepError ? (
            <div
              role="alert"
              className="bg-error-soft text-on-error-soft rounded-control p-space-md flex items-center gap-space-sm"
            >
              <AlertCircle className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <p className="text-body-md">{stepError}</p>
            </div>
          ) : null}

          {stepNotice ? (
            <div
              role="status"
              className="bg-success-soft text-on-success-soft rounded-control p-space-md flex items-center gap-space-sm"
            >
              <CheckCircle2 className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <p className="text-body-md">{stepNotice}</p>
            </div>
          ) : null}

          {/* STEP 1: School info & sections */}
          {step === 1 ? (
            <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-lg">
              <div className="flex flex-col gap-space-xs">
                <label htmlFor="wizard-school-name" className="text-label-lg text-text">
                  {strings.setup.schoolStep.schoolNameLabel}
                </label>
                <input
                  id="wizard-school-name"
                  type="text"
                  value={schoolName}
                  disabled={!canWrite}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder={strings.setup.schoolStep.schoolNamePlaceholder}
                  className="min-h-touch px-space-md py-space-sm rounded-control bg-background border border-border text-body-md text-text focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-space-sm">
                <div>
                  <h2 className="font-heading text-heading-sm text-text">
                    {strings.setup.schoolStep.sectionsHeading}
                  </h2>
                  <p className="text-label-md text-text-muted">
                    {strings.setup.schoolStep.sectionsHelp}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                  {ALL_SECTION_TYPES.map((type) => {
                    const selected = sections.find((s) => s.type === type);
                    return (
                      <div
                        key={type}
                        className={`rounded-card border p-space-md flex flex-col gap-space-sm ${
                          selected
                            ? 'bg-primary-soft border-primary'
                            : 'bg-background border-border'
                        }`}
                      >
                        <label className="flex items-center gap-space-sm cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={!canWrite}
                            checked={Boolean(selected)}
                            onChange={() => toggleSection(type)}
                            className="w-space-md h-space-md rounded-sm border-border text-primary"
                          />
                          <span className="text-label-lg text-text">
                            {strings.sections[type]}
                          </span>
                        </label>

                        {selected ? (
                          <div className="flex flex-col gap-space-xs">
                            <label
                              htmlFor={`step1-model-${type}`}
                              className="text-label-md text-text-muted"
                            >
                              {strings.setup.schoolStep.teachingModelLabel}
                            </label>
                            <select
                              id={`step1-model-${type}`}
                              disabled={!canWrite}
                              value={selected.teachingModel}
                              onChange={(e) =>
                                changeTeachingModel(type, e.target.value as TeachingModel)
                              }
                              className="min-h-touch px-space-sm py-space-xs rounded-control bg-surface border border-border text-body-md text-text"
                            >
                              <option value="classTeacher">
                                {strings.teachingModels.classTeacher}
                              </option>
                              <option value="subjectTeacher">
                                {strings.teachingModels.subjectTeacher}
                              </option>
                            </select>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          ) : null}

          {/* STEP 2: Academic year matching A02 • Academic year setup.png */}
          {step === 2 ? (
            <div className="flex flex-col gap-space-md">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm sm:gap-space-md">
                <div className="flex flex-col sm:flex-row sm:items-center gap-space-xs sm:gap-space-md">
                  <label htmlFor="wizard-year-label" className="text-label-lg text-text">
                    {strings.setup.yearStep.yearLabel}
                  </label>
                  <input
                    id="wizard-year-label"
                    type="text"
                    disabled={!canWrite}
                    value={yearDraft.label}
                    onChange={(e) =>
                      setYearDraft((prev) => ({ ...prev, label: e.target.value }))
                    }
                    placeholder={strings.setup.yearStep.yearPlaceholder}
                    className="w-full sm:w-auto min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border font-heading text-heading-sm text-text tabular-nums focus:border-primary focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  disabled={!canWrite}
                  onClick={() => {
                    const defaults = createDefaultAcademicYear();
                    setYearDraft({ ...defaults, id: yearDraft.id });
                    setExpandedTerms({ term_1: true, term_2: false, term_3: false });
                  }}
                  className="w-full sm:w-auto min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-md transition-colors duration-state-change"
                >
                  {strings.setup.yearStep.resetDefaults}
                </button>
              </div>

              {yearDraft.terms.map((term) => {
                const isExpanded = expandedTerms[term.id] === true;
                const termSeqs = yearDraft.sequences.filter((s) => s.termId === term.id);
                const seqNames = termSeqs
                  .map((s) => `${strings.setup.yearStep.sequencePrefix} ${s.order}`)
                  .join(' · ');

                return (
                  <section
                    key={term.id}
                    className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-md"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-space-md">
                      <div className="flex flex-wrap items-baseline gap-space-md">
                        <h2 className="font-heading text-heading-md text-text">
                          {strings.setup.yearStep.termPrefix} {term.order}
                        </h2>
                        <span className="text-body-md text-text-muted tabular-nums">
                          {term.startDate} – {term.endDate}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTerms((prev) => ({ ...prev, [term.id]: !isExpanded }))
                        }
                        className="min-h-touch px-space-sm py-space-xs rounded-control text-primary hover:bg-primary-soft inline-flex items-center gap-space-xs text-label-md transition-colors duration-state-change"
                      >
                        <span>
                          {isExpanded
                            ? strings.setup.yearStep.collapseTerm
                            : strings.setup.yearStep.expandToEdit}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-space-md h-space-md" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-space-md h-space-md" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    {!isExpanded ? (
                      <p className="text-label-md text-text-muted">
                        {seqNames} · {strings.setup.yearStep.expandToEdit}
                      </p>
                    ) : (
                      <div className="flex flex-col gap-space-md pt-space-sm border-t border-border">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
                          <div className="flex flex-col gap-space-xs">
                            <label
                              htmlFor={`${term.id}-start`}
                              className="text-label-md text-text-muted"
                            >
                              {strings.setup.yearStep.startLabel}
                            </label>
                            <input
                              id={`${term.id}-start`}
                              type="date"
                              disabled={!canWrite}
                              value={term.startDate}
                              onChange={(e) =>
                                updateTermField(term.id, 'startDate', e.target.value)
                              }
                              className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text tabular-nums"
                            />
                          </div>
                          <div className="flex flex-col gap-space-xs">
                            <label
                              htmlFor={`${term.id}-end`}
                              className="text-label-md text-text-muted"
                            >
                              {strings.setup.yearStep.endLabel}
                            </label>
                            <input
                              id={`${term.id}-end`}
                              type="date"
                              disabled={!canWrite}
                              value={term.endDate}
                              onChange={(e) =>
                                updateTermField(term.id, 'endDate', e.target.value)
                              }
                              className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text tabular-nums"
                            />
                          </div>
                        </div>

                        <div className="flex flex-col gap-space-sm">
                          {termSeqs.map((seq) => (
                            <div
                              key={seq.id}
                              className="bg-background border border-border rounded-control p-space-md flex flex-col gap-space-sm"
                            >
                              <div className="flex items-center justify-between gap-space-sm">
                                <span className="text-label-lg text-text">
                                  {strings.setup.yearStep.sequencePrefix} {seq.order}
                                </span>
                                {termSeqs.length > 1 && canWrite ? (
                                  <button
                                    type="button"
                                    onClick={() => removeSequence(seq.id)}
                                    className="text-label-md text-error hover:underline"
                                  >
                                    {strings.setup.yearStep.removeSequence}
                                  </button>
                                ) : null}
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-sm">
                                <div className="flex flex-col gap-space-xs">
                                  <label
                                    htmlFor={`${seq.id}-start`}
                                    className="text-label-md text-text-muted"
                                  >
                                    {strings.setup.yearStep.startDateLabel}
                                  </label>
                                  <input
                                    id={`${seq.id}-start`}
                                    type="date"
                                    disabled={!canWrite}
                                    value={seq.startDate}
                                    onChange={(e) =>
                                      updateSequenceField(seq.id, 'startDate', e.target.value)
                                    }
                                    className="min-h-touch px-space-sm py-space-xs rounded-control bg-surface border border-border text-body-md text-text tabular-nums"
                                  />
                                </div>
                                <div className="flex flex-col gap-space-xs">
                                  <label
                                    htmlFor={`${seq.id}-end`}
                                    className="text-label-md text-text-muted"
                                  >
                                    {strings.setup.yearStep.endDateLabel}
                                  </label>
                                  <input
                                    id={`${seq.id}-end`}
                                    type="date"
                                    disabled={!canWrite}
                                    value={seq.endDate}
                                    onChange={(e) =>
                                      updateSequenceField(seq.id, 'endDate', e.target.value)
                                    }
                                    className="min-h-touch px-space-sm py-space-xs rounded-control bg-surface border border-border text-body-md text-text tabular-nums"
                                  />
                                </div>
                                <div className="flex flex-col gap-space-xs">
                                  <label
                                    htmlFor={`${seq.id}-deadline`}
                                    className="text-label-md text-text-muted"
                                  >
                                    {strings.setup.yearStep.marksDueLabel}
                                  </label>
                                  <input
                                    id={`${seq.id}-deadline`}
                                    type="date"
                                    disabled={!canWrite}
                                    value={seq.markDeadline}
                                    onChange={(e) =>
                                      updateSequenceField(seq.id, 'markDeadline', e.target.value)
                                    }
                                    className="min-h-touch px-space-sm py-space-xs rounded-control bg-surface border border-border text-body-md text-text tabular-nums"
                                  />
                                </div>
                                <div className="flex flex-col gap-space-xs">
                                  <label
                                    htmlFor={`${seq.id}-publish`}
                                    className="text-label-md text-text-muted"
                                  >
                                    {strings.setup.yearStep.publishOnLabel}
                                  </label>
                                  <input
                                    id={`${seq.id}-publish`}
                                    type="date"
                                    disabled={!canWrite}
                                    value={seq.publishDate}
                                    onChange={(e) =>
                                      updateSequenceField(seq.id, 'publishDate', e.target.value)
                                    }
                                    className="min-h-touch px-space-sm py-space-xs rounded-control bg-surface border border-border text-body-md text-text tabular-nums"
                                  />
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div>
                          <button
                            type="button"
                            disabled={!canWrite || yearDraft.sequences.length >= 18}
                            onClick={() => addSequenceToTerm(term.id)}
                            className="min-h-touch px-space-sm py-space-xs text-label-lg text-primary hover:underline disabled:text-text-muted"
                          >
                            {strings.setup.yearStep.addSequence}
                          </button>
                        </div>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          ) : null}

          {/* STEP 3: Levels and classes */}
          {step === 3 ? (
            <div className="flex flex-col gap-space-md">
              <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-md">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-sm sm:gap-space-md">
                  <div className="grid grid-cols-1 sm:flex sm:flex-wrap sm:items-end gap-space-sm flex-1">
                    <div className="flex flex-col gap-space-xs">
                      <label htmlFor="new-level-section" className="text-label-md text-text-muted">
                        {strings.setup.classesStep.sectionLabel}
                      </label>
                      <select
                        id="new-level-section"
                        disabled={!canWrite}
                        value={newLevelSection}
                        onChange={(e) => setNewLevelSection(e.target.value as SectionType)}
                        className="w-full sm:w-auto min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                      >
                        {(sections.length > 0
                          ? sections.map((s) => s.type)
                          : ALL_SECTION_TYPES
                        ).map((sec) => (
                          <option key={sec} value={sec}>
                            {strings.sections[sec]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-space-xs flex-1 min-w-0">
                      <label htmlFor="new-level-name" className="text-label-md text-text-muted">
                        {strings.setup.classesStep.levelNameLabel}
                      </label>
                      <input
                        id="new-level-name"
                        type="text"
                        disabled={!canWrite}
                        value={newLevelName}
                        onChange={(e) => setNewLevelName(e.target.value)}
                        placeholder={strings.setup.classesStep.levelNamePlaceholder}
                        className="w-full min-h-touch px-space-md py-space-sm rounded-control bg-background border border-border text-body-md text-text"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={!canWrite || !newLevelName.trim()}
                      onClick={handleAddLevel}
                      className="w-full sm:w-auto min-h-touch px-space-md py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled inline-flex items-center justify-center gap-space-xs text-label-lg transition-colors duration-state-change"
                    >
                      <Plus className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                      <span>{strings.setup.classesStep.addLevelButton}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={handleAddPresetLevels}
                    className="w-full lg:w-auto min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-md transition-colors duration-state-change"
                  >
                    {strings.setup.classesStep.addPresetButton}
                  </button>
                </div>
              </section>

              {levelsDraft.length === 0 ? (
                <EmptyState
                  title={strings.setup.classesStep.noLevelsTitle}
                  description={strings.setup.classesStep.noLevelsDescription}
                  actionLabel={canWrite ? strings.setup.classesStep.addPresetButton : undefined}
                  onAction={canWrite ? handleAddPresetLevels : undefined}
                />
              ) : (
                <div className="flex flex-col gap-space-md">
                  {levelsDraft.map((level) => {
                    const levelClasses = classesDraft.filter((c) => c.levelId === level.id);
                    return (
                      <section
                        key={level.id}
                        className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-md"
                      >
                        <div className="flex items-center justify-between gap-space-md pb-space-sm border-b border-border">
                          <div className="flex items-center gap-space-sm">
                            <h2 className="font-heading text-heading-sm text-text">{level.name}</h2>
                            <span className="px-space-sm py-space-xs rounded-pill bg-muted-surface text-text-muted text-label-md">
                              {strings.sections[level.sectionType]}
                            </span>
                          </div>
                          {canWrite ? (
                            <button
                              type="button"
                              onClick={() => handleRemoveLevel(level.id)}
                              className="min-h-touch px-space-sm py-space-xs rounded-control text-error hover:bg-error-soft inline-flex items-center gap-space-xs text-label-md"
                            >
                              <Trash2 className="w-space-md h-space-md" aria-hidden="true" />
                              <span>{strings.common.remove}</span>
                            </button>
                          ) : null}
                        </div>

                        {levelClasses.length === 0 ? (
                          <p className="text-body-md text-text-muted">
                            {strings.setup.classesStep.noClassesYet}
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-space-sm">
                            {levelClasses.map((cls) => (
                              <div
                                key={cls.id}
                                className="inline-flex items-center gap-space-sm px-space-md py-space-sm rounded-control bg-background border border-border"
                              >
                                <span className="text-body-medium text-text">{cls.name}</span>
                                {canWrite ? (
                                  <button
                                    type="button"
                                    aria-label={`${strings.common.remove} ${cls.name}`}
                                    onClick={() => handleRemoveClass(cls.id)}
                                    className="text-text-muted hover:text-error"
                                  >
                                    <Trash2 className="w-space-md h-space-md" aria-hidden="true" />
                                  </button>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        )}

                        {canWrite ? (
                          <div className="flex flex-col sm:flex-row sm:items-center gap-space-sm">
                            <input
                              type="text"
                              value={newClassByLevel[level.id] ?? ''}
                              onChange={(e) =>
                                setNewClassByLevel((prev) => ({
                                  ...prev,
                                  [level.id]: e.target.value,
                                }))
                              }
                              placeholder={strings.setup.classesStep.classNamePlaceholder}
                              className="w-full sm:w-auto min-h-touch px-space-md py-space-sm rounded-control bg-background border border-border text-body-md text-text"
                            />
                            <button
                              type="button"
                              disabled={!(newClassByLevel[level.id] ?? '').trim()}
                              onClick={() => handleAddClass(level.id)}
                              className="w-full sm:w-auto min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft disabled:text-text-muted inline-flex items-center justify-center gap-space-xs text-label-md"
                            >
                              <Plus className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                              <span>{strings.setup.classesStep.addClassButton}</span>
                            </button>
                          </div>
                        ) : null}
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {/* STEP 4: Subjects and coefficients */}
          {step === 4 ? (
            <div className="flex flex-col gap-space-lg">
              <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-md">
                <div className="flex flex-wrap items-center justify-between gap-space-md">
                  <h2 className="font-heading text-heading-sm text-text">
                    {strings.setup.subjectsStep.addSubjectHeading}
                  </h2>
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={handleLoadPresetSubjects}
                    className="min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-md"
                  >
                    {strings.setup.subjectsStep.addPresetSubjects}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-space-sm items-end">
                  <div className="flex flex-col gap-space-xs">
                    <label htmlFor="new-subject-name" className="text-label-md text-text-muted">
                      {strings.setup.subjectsStep.addSubjectHeading}
                    </label>
                    <input
                      id="new-subject-name"
                      type="text"
                      disabled={!canWrite}
                      value={newSubjectName}
                      onChange={(e) => setNewSubjectName(e.target.value)}
                      placeholder={strings.setup.subjectsStep.subjectNamePlaceholder}
                      className="min-h-touch px-space-md py-space-sm rounded-control bg-background border border-border text-body-md text-text"
                    />
                  </div>

                  <div className="flex flex-col gap-space-xs">
                    <label htmlFor="new-subject-parent" className="text-label-md text-text-muted">
                      {strings.setup.subjectsStep.parentSubjectLabel}
                    </label>
                    <select
                      id="new-subject-parent"
                      disabled={!canWrite}
                      value={newSubjectParentId}
                      onChange={(e) => setNewSubjectParentId(e.target.value)}
                      className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                    >
                      <option value="">{strings.setup.subjectsStep.noParentOption}</option>
                      {standaloneSubjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={!canWrite || !newSubjectName.trim()}
                    onClick={handleAddSubject}
                    className="min-h-touch px-space-md py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled inline-flex items-center justify-center gap-space-xs text-label-lg"
                  >
                    <Plus className="w-space-md h-space-md" aria-hidden="true" />
                    <span>{strings.setup.subjectsStep.addSubjectButton}</span>
                  </button>
                </div>

                {subjectsDraft.length === 0 ? (
                  <EmptyState
                    title={strings.setup.subjectsStep.noSubjectsTitle}
                    description={strings.setup.subjectsStep.noSubjectsDescription}
                    actionLabel={
                      canWrite ? strings.setup.subjectsStep.addPresetSubjects : undefined
                    }
                    onAction={canWrite ? handleLoadPresetSubjects : undefined}
                  />
                ) : (
                  <div className="flex flex-wrap gap-space-sm pt-space-sm border-t border-border">
                    {subjectsDraft.map((subj) => {
                      const parent = subj.parentSubjectId
                        ? subjectsById.get(subj.parentSubjectId)
                        : undefined;
                      return (
                        <div
                          key={subj.id}
                          className="inline-flex items-center gap-space-sm px-space-md py-space-sm rounded-control bg-background border border-border"
                        >
                          <span className="text-body-medium text-text">{subj.name}</span>
                          {parent ? (
                            <span className="px-space-sm py-space-xs rounded-pill bg-primary-soft text-primary text-label-md">
                              {strings.setup.subjectsStep.componentBadge} {parent.name}
                            </span>
                          ) : null}
                          {canWrite ? (
                            <button
                              type="button"
                              aria-label={`${strings.common.remove} ${subj.name}`}
                              onClick={() => handleRemoveSubject(subj.id)}
                              className="text-text-muted hover:text-error"
                            >
                              <Trash2 className="w-space-md h-space-md" aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-md">
                <div className="flex flex-wrap items-end justify-between gap-space-md">
                  <div className="flex flex-col gap-space-xs">
                    <h2 className="font-heading text-heading-sm text-text">
                      {strings.setup.subjectsStep.classMappingHeading}
                    </h2>
                    <p className="text-label-md text-text-muted">
                      {strings.setup.subjectsStep.classMappingHelp}
                    </p>
                  </div>

                  {classesDraft.length > 0 ? (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-space-sm w-full sm:w-auto">
                      <label htmlFor="step4-class-select" className="text-label-md text-text-muted">
                        {strings.setup.subjectsStep.selectClassLabel}
                      </label>
                      <select
                        id="step4-class-select"
                        value={selectedClassIdForSubjects}
                        onChange={(e) => setSelectedClassIdForSubjects(e.target.value)}
                        className="w-full sm:w-auto min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                      >
                        {classesDraft.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      {classesDraft.length > 1 && canWrite ? (
                        <button
                          type="button"
                          onClick={applySelectedClassSubjectsToAll}
                          className="w-full sm:w-auto min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-md"
                        >
                          {strings.setup.subjectsStep.applyToAllClasses}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {classesDraft.length === 0 ? (
                  <p className="text-body-md text-text-muted">
                    {strings.setup.subjectsStep.noClassesNotice}
                  </p>
                ) : assignableSubjects.length === 0 ? (
                  <p className="text-body-md text-text-muted">
                    {strings.setup.subjectsStep.noSubjectsDescription}
                  </p>
                ) : (
                  <div className="divide-y divide-border">
                    {assignableSubjects.map((subj) => {
                      const parent = subj.parentSubjectId
                        ? subjectsById.get(subj.parentSubjectId)
                        : undefined;
                      const assigned = classSubjectsDraft.find(
                        (cs) =>
                          cs.classId === selectedClassIdForSubjects &&
                          cs.subjectId === subj.id &&
                          cs.yearId === activeYearIdForSubjects
                      );
                      return (
                        <div
                          key={subj.id}
                          className="py-space-sm flex flex-wrap items-center justify-between gap-space-md"
                        >
                          <label className="flex items-center gap-space-sm cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={!canWrite}
                              checked={Boolean(assigned)}
                              onChange={() =>
                                toggleClassSubject(selectedClassIdForSubjects, subj.id)
                              }
                              className="w-space-md h-space-md rounded-sm border-border text-primary"
                            />
                            <span className="text-body-medium text-text">{subj.name}</span>
                            {parent ? (
                              <span className="text-label-md text-text-muted">
                                ({parent.name})
                              </span>
                            ) : null}
                          </label>

                          {assigned ? (
                            <div className="flex items-center gap-space-sm">
                              <label
                                htmlFor={`coef-${assigned.id}`}
                                className="text-label-md text-text-muted"
                              >
                                {strings.setup.subjectsStep.coefficientLabel}
                              </label>
                              <input
                                id={`coef-${assigned.id}`}
                                type="number"
                                min={0.5}
                                max={20}
                                step={0.5}
                                disabled={!canWrite}
                                value={assigned.coefficient}
                                onChange={(e) =>
                                  updateClassSubjectCoefficient(assigned.id, e.target.value)
                                }
                                className="w-space-xxl min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text tabular-nums"
                              />
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          ) : null}

          {/* STEP 5: Import people (CSV + optional quick add) */}
          {step === 5 ? (
            <div className="flex flex-col gap-space-md">
              <div className="bg-surface border border-border rounded-card p-space-md flex flex-wrap items-center justify-between gap-space-md">
                <div className="flex flex-wrap items-center gap-space-md">
                  <span className="text-label-md text-text-muted">
                    {strings.setup.peopleStep.loadedSummary}:
                  </span>
                  <span className="px-space-sm py-space-xs rounded-pill bg-primary-soft text-primary text-label-md tabular-nums">
                    {workspace.teachers.length} {strings.setup.peopleStep.teachersCountLabel}
                  </span>
                  <span className="px-space-sm py-space-xs rounded-pill bg-success-soft text-on-success-soft text-label-md tabular-nums">
                    {workspace.students.length} {strings.setup.peopleStep.studentsCountLabel}
                  </span>
                </div>

                <div className="flex sm:inline-flex w-full sm:w-auto rounded-control border border-border bg-background p-space-xs gap-space-xs">
                  <button
                    type="button"
                    onClick={() => setPeopleTab('teachers')}
                    className={`flex-1 sm:flex-none min-h-touch px-space-md py-space-xs rounded-sm text-label-md transition-colors duration-state-change ${
                      peopleTab === 'teachers'
                        ? 'bg-primary text-on-primary'
                        : 'text-text-muted hover:text-text'
                    }`}
                  >
                    {strings.setup.peopleStep.teachersTab}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeopleTab('students')}
                    className={`flex-1 sm:flex-none min-h-touch px-space-md py-space-xs rounded-sm text-label-md transition-colors duration-state-change ${
                      peopleTab === 'students'
                        ? 'bg-primary text-on-primary'
                        : 'text-text-muted hover:text-text'
                    }`}
                  >
                    {strings.setup.peopleStep.studentsTab}
                  </button>
                </div>
              </div>

              <CsvImportWizard
                key={peopleTab}
                kind={peopleTab}
                schoolContext={schoolContext}
                disabled={!canWrite}
                disabledReason={writeBlockedReason}
                onCommit={handlePeopleCsvCommit}
                onDone={() =>
                  peopleTab === 'teachers' ? setPeopleTab('students') : setStep(6)
                }
                doneLabel={
                  peopleTab === 'teachers'
                    ? strings.setup.peopleStep.studentsTab
                    : strings.setup.steps.assign.short
                }
              />

              {/* Quick manual entry drawer */}
              {canWrite ? (
                <section className="bg-surface border border-border rounded-card p-space-md flex flex-col gap-space-md">
                  {peopleTab === 'teachers' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowManualTeacher((v) => !v)}
                        className="text-left text-label-lg text-primary hover:underline inline-flex items-center gap-space-xs"
                      >
                        <Plus className="w-space-md h-space-md" aria-hidden="true" />
                        <span>{strings.setup.peopleStep.manualAddTeacher}</span>
                      </button>

                      {showManualTeacher ? (
                        <form
                          onSubmit={(e) => void handleManualAddTeacher(e)}
                          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-sm pt-space-sm border-t border-border items-end"
                        >
                          <div className="flex flex-col gap-space-xs">
                            <label htmlFor="m-t-first" className="text-label-md text-text-muted">
                              {strings.setup.peopleStep.firstNameLabel}
                            </label>
                            <input
                              id="m-t-first"
                              type="text"
                              value={manualTeacher.firstName}
                              onChange={(e) =>
                                setManualTeacher((p) => ({ ...p, firstName: e.target.value }))
                              }
                              className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                            />
                          </div>
                          <div className="flex flex-col gap-space-xs">
                            <label htmlFor="m-t-last" className="text-label-md text-text-muted">
                              {strings.setup.peopleStep.lastNameLabel}
                            </label>
                            <input
                              id="m-t-last"
                              type="text"
                              value={manualTeacher.lastName}
                              onChange={(e) =>
                                setManualTeacher((p) => ({ ...p, lastName: e.target.value }))
                              }
                              className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                            />
                          </div>
                          <div className="flex flex-col gap-space-xs">
                            <label htmlFor="m-t-email" className="text-label-md text-text-muted">
                              {strings.setup.peopleStep.emailLabel}
                            </label>
                            <input
                              id="m-t-email"
                              type="email"
                              value={manualTeacher.email}
                              onChange={(e) =>
                                setManualTeacher((p) => ({ ...p, email: e.target.value }))
                              }
                              className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={saving}
                            className="min-h-touch px-space-md py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover text-label-lg"
                          >
                            {strings.common.add}
                          </button>
                        </form>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowManualStudent((v) => !v)}
                        className="text-left text-label-lg text-primary hover:underline inline-flex items-center gap-space-xs"
                      >
                        <Plus className="w-space-md h-space-md" aria-hidden="true" />
                        <span>{strings.setup.peopleStep.manualAddStudent}</span>
                      </button>

                      {showManualStudent ? (
                        <form
                          onSubmit={(e) => void handleManualAddStudent(e)}
                          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-space-sm pt-space-sm border-t border-border items-end"
                        >
                          <div className="flex flex-col gap-space-xs">
                            <label htmlFor="m-s-first" className="text-label-md text-text-muted">
                              {strings.setup.peopleStep.firstNameLabel}
                            </label>
                            <input
                              id="m-s-first"
                              type="text"
                              value={manualStudent.firstName}
                              onChange={(e) =>
                                setManualStudent((p) => ({ ...p, firstName: e.target.value }))
                              }
                              className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                            />
                          </div>
                          <div className="flex flex-col gap-space-xs">
                            <label htmlFor="m-s-last" className="text-label-md text-text-muted">
                              {strings.setup.peopleStep.lastNameLabel}
                            </label>
                            <input
                              id="m-s-last"
                              type="text"
                              value={manualStudent.lastName}
                              onChange={(e) =>
                                setManualStudent((p) => ({ ...p, lastName: e.target.value }))
                              }
                              className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                            />
                          </div>
                          <div className="flex flex-col gap-space-xs">
                            <label htmlFor="m-s-dob" className="text-label-md text-text-muted">
                              {strings.setup.peopleStep.dobLabel}
                            </label>
                            <input
                              id="m-s-dob"
                              type="date"
                              value={manualStudent.dob}
                              onChange={(e) =>
                                setManualStudent((p) => ({ ...p, dob: e.target.value }))
                              }
                              className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text tabular-nums"
                            />
                          </div>
                          <div className="flex flex-col gap-space-xs">
                            <label htmlFor="m-s-gender" className="text-label-md text-text-muted">
                              {strings.setup.peopleStep.genderLabel}
                            </label>
                            <select
                              id="m-s-gender"
                              value={manualStudent.gender}
                              onChange={(e) =>
                                setManualStudent((p) => ({ ...p, gender: e.target.value }))
                              }
                              className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                            >
                              <option value="F">F</option>
                              <option value="M">M</option>
                            </select>
                          </div>
                          <div className="flex flex-col gap-space-xs">
                            <label htmlFor="m-s-class" className="text-label-md text-text-muted">
                              {strings.setup.peopleStep.classLabel}
                            </label>
                            <select
                              id="m-s-class"
                              value={manualStudent.classId}
                              onChange={(e) =>
                                setManualStudent((p) => ({ ...p, classId: e.target.value }))
                              }
                              className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                            >
                              {workspace.classes.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex flex-col gap-space-xs">
                            <label htmlFor="m-s-mat" className="text-label-md text-text-muted">
                              {strings.setup.peopleStep.matriculeLabel}
                            </label>
                            <input
                              id="m-s-mat"
                              type="text"
                              value={manualStudent.matricule}
                              onChange={(e) =>
                                setManualStudent((p) => ({ ...p, matricule: e.target.value }))
                              }
                              className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text tabular-nums"
                            />
                          </div>
                          <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                            <button
                              type="submit"
                              disabled={saving}
                              className="min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover text-label-lg"
                            >
                              {strings.common.add}
                            </button>
                          </div>
                        </form>
                      ) : null}
                    </>
                  )}
                </section>
              ) : null}
            </div>
          ) : null}

          {/* STEP 6: Assign teachers to classes and class-subjects */}
          {step === 6 ? (
            <div className="flex flex-col gap-space-lg">
              {workspace.teachers.length === 0 ? (
                <EmptyState
                  title={strings.setup.assignStep.noTeachersTitle}
                  description={strings.setup.assignStep.noTeachersDescription}
                  actionLabel={strings.setup.steps.people.short}
                  onAction={() => setStep(5)}
                />
              ) : classSubjectsDraft.length === 0 ? (
                <EmptyState
                  title={strings.setup.assignStep.noClassSubjectsTitle}
                  description={strings.setup.assignStep.noClassSubjectsDescription}
                  actionLabel={strings.setup.steps.subjects.short}
                  onAction={() => setStep(4)}
                />
              ) : (
                <>
                  <div
                    role="status"
                    className={`rounded-card p-space-md flex flex-wrap items-center justify-between gap-space-md ${
                      unassignedCount > 0
                        ? 'bg-warning-soft text-on-warning-soft'
                        : 'bg-success-soft text-on-success-soft'
                    }`}
                  >
                    <p className="text-label-lg tabular-nums">
                      {unassignedCount > 0
                        ? `${unassignedCount} ${strings.setup.assignStep.unassignedWarning}`
                        : strings.setup.assignStep.allAssignedReady}
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('/csv?kind=assignments')}
                      className="text-label-md underline"
                    >
                      {strings.setup.assignStep.openAssignmentsCsv}
                    </button>
                  </div>

                  {/* Class teachers card */}
                  <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-md">
                    <div className="flex flex-col gap-space-xs">
                      <h2 className="font-heading text-heading-sm text-text">
                        {strings.setup.assignStep.classTeachersHeading}
                      </h2>
                      <p className="text-label-md text-text-muted">
                        {strings.setup.assignStep.classTeachersHelp}
                      </p>
                    </div>

                    <div className="divide-y divide-border">
                      {classesDraft.map((cls) => {
                        const lvl = levelsById.get(cls.levelId);
                        const secConfig = lvl ? sectionsByType.get(lvl.sectionType) : undefined;
                        return (
                          <div
                            key={cls.id}
                            className="py-space-sm flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm sm:gap-space-md"
                          >
                            <div className="flex items-center gap-space-sm">
                              <span className="text-body-medium text-text">{cls.name}</span>
                              {secConfig ? (
                                <span className="px-space-sm py-space-xs rounded-pill bg-muted-surface text-text-muted text-label-md">
                                  {secConfig.teachingModel === 'classTeacher'
                                    ? strings.teachingModels.classTeacherShort
                                    : strings.teachingModels.subjectTeacherShort}
                                </span>
                              ) : null}
                            </div>

                            <div className="flex flex-col sm:flex-row sm:items-center gap-space-sm w-full sm:w-auto">
                              <select
                                aria-label={`${strings.setup.assignStep.classTeacherColumn} ${cls.name}`}
                                disabled={!canWrite}
                                value={cls.classTeacherId ?? ''}
                                onChange={(e) => updateClassTeacher(cls.id, e.target.value)}
                                className="w-full sm:w-auto min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                              >
                                <option value="">
                                  {strings.setup.assignStep.unassignedOption}
                                </option>
                                {workspace.teachers.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.firstName} {t.lastName}
                                  </option>
                                ))}
                              </select>

                              {cls.classTeacherId && canWrite ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyClassTeacherToSubjects(cls.id, cls.classTeacherId!)
                                  }
                                  className="w-full sm:w-auto min-h-touch px-space-sm py-space-xs rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-md"
                                >
                                  {strings.setup.assignStep.applyToClassSubjects}
                                </button>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Subject teachers grid per class */}
                  <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-md">
                    <div className="flex flex-col gap-space-xs">
                      <h2 className="font-heading text-heading-sm text-text">
                        {strings.setup.assignStep.subjectMatrixHeading}
                      </h2>
                      <p className="text-label-md text-text-muted">
                        {strings.setup.assignStep.subjectMatrixHelp}
                      </p>
                    </div>

                    <div className="flex flex-col gap-space-lg">
                      {classesDraft.map((cls) => {
                        const rows = classSubjectsDraft.filter((cs) => cs.classId === cls.id);
                        if (rows.length === 0) return null;
                        return (
                          <div
                            key={cls.id}
                            className="border border-border rounded-control overflow-x-auto"
                          >
                            <div className="bg-background px-space-md py-space-sm border-b border-border">
                              <h3 className="font-heading text-heading-sm text-text">{cls.name}</h3>
                            </div>
                            <table className="w-full text-left border-collapse">
                              <tbody className="divide-y divide-border">
                                {rows.map((cs) => {
                                  const subj = subjectsById.get(cs.subjectId);
                                  const parent = subj?.parentSubjectId
                                    ? subjectsById.get(subj.parentSubjectId)
                                    : undefined;
                                  return (
                                    <tr key={cs.id}>
                                      <td className="px-space-md py-space-sm text-body-medium text-text">
                                        {subj?.name ?? cs.subjectId}
                                        {parent ? (
                                          <span className="text-label-md text-text-muted">
                                            {' '}
                                            ({parent.name})
                                          </span>
                                        ) : null}
                                      </td>
                                      <td className="px-space-md py-space-sm text-label-md text-text-muted tabular-nums whitespace-nowrap">
                                        {strings.setup.subjectsStep.coefficientLabel}{' '}
                                        {cs.coefficient}
                                      </td>
                                      <td className="px-space-md py-space-sm">
                                        <select
                                          aria-label={`${cls.name} ${subj?.name ?? cs.subjectId}`}
                                          disabled={!canWrite}
                                          value={
                                            cs.teacherId === UNASSIGNED_TEACHER_ID
                                              ? ''
                                              : cs.teacherId
                                          }
                                          onChange={(e) =>
                                            updateClassSubjectTeacher(
                                              cs.id,
                                              e.target.value || UNASSIGNED_TEACHER_ID
                                            )
                                          }
                                          className="w-full min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                                        >
                                          <option value="">
                                            {strings.setup.assignStep.unassignedOption}
                                          </option>
                                          {workspace.teachers.map((t) => (
                                            <option key={t.id} value={t.id}>
                                              {t.firstName} {t.lastName}
                                            </option>
                                          ))}
                                        </select>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </>
              )}
            </div>
          ) : null}

          {/* Wizard Footer matching A02 */}
          <footer className="pt-space-md border-t border-border flex flex-wrap items-center justify-between gap-space-sm sm:gap-space-md">
            <button
              type="button"
              disabled={step === 1 || saving}
              onClick={() => {
                setStepError(null);
                setStepNotice(null);
                setStep((s) => (s > 1 ? ((s - 1) as SetupStep) : 1));
              }}
              className="min-h-touch px-space-lg py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft disabled:text-text-muted text-label-lg transition-colors duration-state-change"
            >
              {strings.common.back}
            </button>

            <button
              type="button"
              disabled={!canWrite || saving}
              onClick={() => void handleSaveAndContinue()}
              className="min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled text-label-lg transition-colors duration-state-change"
            >
              {saving
                ? strings.common.saving
                : step === 6
                  ? strings.setup.finishSetup
                  : strings.setup.saveAndContinue}
            </button>
          </footer>
        </div>
      </div>
    </div>
  );
}
