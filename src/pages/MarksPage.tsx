import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Edit3, Lock, Unlock, X } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FlowSteps } from '../components/FlowSteps';
import { PageHeader } from '../components/PageHeader';
import { StatusChip, type ChipTone } from '../components/StatusChip';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusState';
import { useAuth } from '../context/AuthContext';
import { useSchools } from '../context/SchoolContext';
import { UNASSIGNED_TEACHER_ID, parseScoreValue } from '../csv';
import {
  fetchAssessmentMarksCounts,
  saveAdminMarksOnBehalf,
  subscribeAssessmentMarks,
  unlockAssessment,
  type AdminMarkEntryInput,
} from '../firebase/adminOps';
import type { AuditActor } from '../firebase/batch';
import { useSchoolWorkspace } from '../hooks/useSchoolWorkspace';
import { strings } from '../strings/en';
import type { AssessmentDoc, AssessmentType, MarkDoc } from '../types/models';

type MarksFilterStatus = 'all' | 'draft' | 'submitted' | 'unlocked' | 'overdue';
type AdminReasonCategory = 'illness' | 'noDevice' | 'workload' | 'other';

interface RowMarkDraft {
  scoreText: string;
  absent: boolean;
  error?: string;
}

export function MarksPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, profile } = useAuth();
  const { activeSchool, loading: schoolsLoading } = useSchools();
  const {
    data: workspace,
    activeYear,
    loading: workspaceLoading,
    error: workspaceError,
    retry: retryWorkspace,
  } = useSchoolWorkspace(activeSchool?.schoolId ?? null);

  const [sequenceFilter, setSequenceFilter] = useState<string>('');
  const [classFilter, setClassFilter] = useState<string>(searchParams.get('classId') ?? '');
  const [statusFilter, setStatusFilter] = useState<MarksFilterStatus>(
    (searchParams.get('status') as MarksFilterStatus) || 'all'
  );
  const [enteredCounts, setEnteredCounts] = useState<Map<string, number>>(new Map());

  // Unlock modal state
  const [unlockTarget, setUnlockTarget] = useState<AssessmentDoc | null>(null);
  const [unlockReason, setUnlockReason] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlockBusy, setUnlockBusy] = useState(false);

  // Admin entry / View modal state
  const [modalMode, setModalMode] = useState<'closed' | 'view' | 'enter'>('closed');
  const [activeAssessment, setActiveAssessment] = useState<AssessmentDoc | null>(null);
  const [selectedCSId, setSelectedCSId] = useState('');
  const [newSeqId, setNewSeqId] = useState('');
  const [newType, setNewType] = useState<AssessmentType>('test');
  const [newTitle, setNewTitle] = useState('Test 1');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reasonCategory, setReasonCategory] = useState<AdminReasonCategory>('noDevice');
  const [reasonNote, setReasonNote] = useState('');
  const [submitAfterSave, setSubmitAfterSave] = useState(false);
  const [loadedMarks, setLoadedMarks] = useState<MarkDoc[]>([]);
  const [markDrafts, setMarkDrafts] = useState<Record<string, RowMarkDraft>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savingMarks, setSavingMarks] = useState(false);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  useEffect(() => {
    if (activeYear && !sequenceFilter && activeYear.sequences.length > 0) {
      setSequenceFilter(activeYear.sequences[0]!.id);
    }
    if (activeYear && !newSeqId && activeYear.sequences.length > 0) {
      setNewSeqId(activeYear.sequences[0]!.id);
    }
  }, [activeYear, sequenceFilter, newSeqId]);

  const schoolId = activeSchool?.schoolId ?? null;
  const assessmentIdsKey = useMemo(
    () => workspace.assessments.map((a) => a.id).join(','),
    [workspace.assessments]
  );

  useEffect(() => {
    if (!schoolId || assessmentIdsKey.length === 0) {
      setEnteredCounts(new Map());
      return;
    }
    let cancelled = false;
    void fetchAssessmentMarksCounts(schoolId, assessmentIdsKey.split(',')).then((counts) => {
      if (!cancelled) setEnteredCounts(counts);
    });
    return () => {
      cancelled = true;
    };
  }, [schoolId, assessmentIdsKey]);

  // Subscribe live to marks when viewing or editing an existing assessment
  const activeAssessmentId = activeAssessment?.id ?? null;
  useEffect(() => {
    if (!schoolId || !activeAssessmentId || modalMode === 'closed') {
      setLoadedMarks([]);
      return;
    }
    return subscribeAssessmentMarks(
      schoolId,
      activeAssessmentId,
      (marks) => {
        setLoadedMarks(marks);
        setMarkDrafts((prev) => {
          const next = { ...prev };
          for (const m of marks) {
            if (!(m.studentId in next)) {
              next[m.studentId] = {
                scoreText: m.score !== null ? String(m.score) : '',
                absent: m.absent,
              };
            }
          }
          return next;
        });
      },
      () => {
        // Handled cleanly in UI
      }
    );
  }, [schoolId, activeAssessmentId, modalMode]);

  const actor = useMemo<AuditActor | null>(() => {
    if (!user || !activeSchool) return null;
    return {
      uid: user.uid,
      role: profile?.platformAdmin ? 'platformAdmin' : activeSchool.role,
    };
  }, [user, activeSchool, profile]);

  const canWrite = Boolean(
    activeSchool?.role === 'schoolAdmin' && activeSchool.schoolStatus === 'active' && actor
  );

  const classesById = useMemo(
    () => new Map(workspace.classes.map((c) => [c.id, c])),
    [workspace.classes]
  );
  const subjectsById = useMemo(
    () => new Map(workspace.subjects.map((s) => [s.id, s])),
    [workspace.subjects]
  );
  const teachersById = useMemo(
    () => new Map(workspace.teachers.map((t) => [t.id, t])),
    [workspace.teachers]
  );
  const classSubjectsById = useMemo(
    () => new Map(workspace.classSubjects.map((cs) => [cs.id, cs])),
    [workspace.classSubjects]
  );
  const sequencesById = useMemo(
    () => new Map((activeYear?.sequences ?? []).map((s) => [s.id, s])),
    [activeYear]
  );

  const assignedClassSubjects = useMemo(
    () =>
      workspace.classSubjects.filter((cs) => cs.teacherId !== UNASSIGNED_TEACHER_ID),
    [workspace.classSubjects]
  );

  const enrichedAssessments = useMemo(() => {
    return workspace.assessments
      .map((assessment) => {
        const cs = classSubjectsById.get(assessment.classSubjectId);
        const cls = cs ? classesById.get(cs.classId) : undefined;
        const subj = cs ? subjectsById.get(cs.subjectId) : undefined;
        const teacher = cs ? teachersById.get(cs.teacherId) : undefined;
        const seq = sequencesById.get(assessment.sequenceId);
        const isOverdue = Boolean(
          assessment.status !== 'submitted' && seq && todayIso > seq.markDeadline
        );
        const displayStatus: Exclude<MarksFilterStatus, 'all'> = isOverdue
          ? 'overdue'
          : assessment.status;
        const classStudentCount = cls
          ? workspace.students.filter((s) => s.classId === cls.id && s.status === 'active').length
          : 0;
        const enteredCount = enteredCounts.get(assessment.id) ?? 0;

        return {
          assessment,
          cs,
          cls,
          subj,
          teacher,
          seq,
          displayStatus,
          classStudentCount,
          enteredCount,
        };
      })
      .filter((row) => {
        if (sequenceFilter && row.assessment.sequenceId !== sequenceFilter) return false;
        if (classFilter && row.cs?.classId !== classFilter) return false;
        if (statusFilter !== 'all' && row.displayStatus !== statusFilter) return false;
        return true;
      })
      .sort((a, b) =>
        (a.cls?.name ?? '').localeCompare(b.cls?.name ?? '') ||
        (a.subj?.name ?? '').localeCompare(b.subj?.name ?? '')
      );
  }, [
    workspace.assessments,
    workspace.students,
    classSubjectsById,
    classesById,
    subjectsById,
    teachersById,
    sequencesById,
    sequenceFilter,
    classFilter,
    statusFilter,
    todayIso,
    enteredCounts,
  ]);

  const openAssessmentModal = (assessment: AssessmentDoc, mode: 'view' | 'enter') => {
    setActiveAssessment(assessment);
    setSelectedCSId(assessment.classSubjectId);
    setNewSeqId(assessment.sequenceId);
    setNewType(assessment.type);
    setNewTitle(assessment.title);
    setNewDate(assessment.date);
    setMarkDrafts({});
    setReasonNote('');
    setSaveError(null);
    setSubmitAfterSave(false);
    setModalMode(mode);
  };

  const openNewOnBehalfModal = () => {
    const firstCS = assignedClassSubjects[0];
    setActiveAssessment(null);
    setSelectedCSId(firstCS?.id ?? '');
    setNewSeqId(sequenceFilter || activeYear?.sequences[0]?.id || '');
    setNewType('test');
    setNewTitle('Test 1');
    setNewDate(todayIso);
    setMarkDrafts({});
    setReasonNote('');
    setSaveError(null);
    setSubmitAfterSave(false);
    setModalMode('enter');
  };

  const modalCS = classSubjectsById.get(selectedCSId);
  const modalTeacher = modalCS ? teachersById.get(modalCS.teacherId) : undefined;
  const modalStudents = useMemo(() => {
    if (!modalCS) return [];
    return workspace.students
      .filter((s) => s.classId === modalCS.classId && s.status === 'active')
      .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`));
  }, [modalCS, workspace.students]);

  const updateRowScore = (studentId: string, text: string) => {
    const trimmed = text.trim();
    let error: string | undefined;
    if (trimmed.length > 0) {
      const check = parseScoreValue(trimmed);
      if (!check.ok) {
        error = strings.marks.adminModal.maxScoreError;
      }
    }
    setMarkDrafts((prev) => ({
      ...prev,
      [studentId]: { scoreText: text, absent: false, error },
    }));
  };

  const toggleRowAbsent = (studentId: string) => {
    setMarkDrafts((prev) => {
      const current = prev[studentId] ?? { scoreText: '', absent: false };
      const nextAbsent = !current.absent;
      return {
        ...prev,
        [studentId]: {
          scoreText: nextAbsent ? '' : current.scoreText,
          absent: nextAbsent,
          error: undefined,
        },
      };
    });
  };

  const handleConfirmUnlock = async () => {
    if (!activeSchool || !actor || !unlockTarget) return;
    if (!unlockReason.trim()) {
      setUnlockError(strings.marks.unlockModal.reasonRequiredError);
      return;
    }
    setUnlockBusy(true);
    setUnlockError(null);
    try {
      await unlockAssessment(activeSchool.schoolId, unlockTarget, unlockReason, actor);
      const unlockedCopy: AssessmentDoc = { ...unlockTarget, status: 'unlocked' };
      setUnlockTarget(null);
      setUnlockReason('');
      // If user opened unlock from view modal, update modal to editable
      if (activeAssessment?.id === unlockedCopy.id) {
        setActiveAssessment(unlockedCopy);
        setModalMode('enter');
      }
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleSaveAdminMarks = async () => {
    if (!activeSchool || !actor || !canWrite || !modalCS) return;
    setSaveError(null);

    const categoryLabel = strings.marks.adminModal.reasonOptions[reasonCategory];
    const fullReason = reasonNote.trim()
      ? `${categoryLabel}: ${reasonNote.trim()}`
      : categoryLabel;

    if (!newSeqId || !newTitle.trim() || !newDate || !fullReason) {
      setSaveError(strings.marks.adminModal.missingMetaError);
      return;
    }

    const entries: AdminMarkEntryInput[] = [];
    for (const student of modalStudents) {
      const draft = markDrafts[student.id];
      if (!draft) continue;
      if (draft.absent) {
        entries.push({ studentId: student.id, score: null, absent: true });
      } else if (draft.scoreText.trim().length > 0) {
        const parsed = parseScoreValue(draft.scoreText);
        if (!parsed.ok) {
          setSaveError(`${student.firstName} ${student.lastName}: ${parsed.reason}`);
          return;
        }
        entries.push({ studentId: student.id, score: parsed.score, absent: false });
      }
    }

    setSavingMarks(true);
    try {
      const savedId = await saveAdminMarksOnBehalf({
        schoolId: activeSchool.schoolId,
        existingAssessment: activeAssessment,
        classSubject: modalCS,
        sequenceId: newSeqId,
        type: newType,
        title: newTitle,
        date: newDate,
        entries,
        reason: fullReason,
        submitAfterSave,
        actor,
      });

      setEnteredCounts((prev) => {
        const next = new Map(prev);
        next.set(savedId, entries.length);
        return next;
      });
      setModalMode('closed');
      setActiveAssessment(null);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setSavingMarks(false);
    }
  };

  const statusTone = (st: Exclude<MarksFilterStatus, 'all'>): ChipTone => {
    switch (st) {
      case 'submitted':
        return 'primary';
      case 'overdue':
        return 'error';
      case 'unlocked':
        return 'warning';
      case 'draft':
        return 'muted';
    }
  };

  if (schoolsLoading || workspaceLoading) {
    return <LoadingState message={strings.setup.loadingWorkspace} />;
  }

  if (workspaceError) {
    return <ErrorState message={workspaceError} onRetry={retryWorkspace} />;
  }

  if (!activeSchool) {
    return (
      <EmptyState
        title={strings.shell.emptyTitle}
        description={strings.shell.emptyDescription}
        actionLabel={strings.shell.openSetupWizard}
        onAction={() => navigate('/setup')}
      />
    );
  }

  const loadedMarksByStudent = new Map(loadedMarks.map((m) => [m.studentId, m]));

  return (
    <div className="flex flex-col gap-space-lg">
      <PageHeader
        icon={Edit3}
        title={strings.marks.title}
        subtitle={strings.marks.subtitle}
        actions={
          <button
            type="button"
            disabled={!canWrite || assignedClassSubjects.length === 0}
            onClick={openNewOnBehalfModal}
            className="w-full sm:w-auto min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled text-label-lg transition-colors duration-state-change"
          >
            {strings.marks.enterOnBehalfButton}
          </button>
        }
      />

      <FlowSteps
        ariaLabel={strings.flows.marksAria}
        steps={[
          {
            number: 1,
            title: strings.flows.marks[0].title,
            description: strings.flows.marks[0].description,
            status: 'current',
          },
          {
            number: 2,
            title: strings.flows.marks[1].title,
            description: strings.flows.marks[1].description,
            status: 'upcoming',
          },
          {
            number: 3,
            title: strings.flows.marks[2].title,
            description: strings.flows.marks[2].description,
            status: 'upcoming',
          },
        ]}
      />

      {/* Filters toolbar */}
      <div className="bg-surface border border-border rounded-card p-space-md shadow-sm">
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap sm:items-end gap-space-sm">
          <div className="flex flex-col gap-space-xs">
            <label htmlFor="marks-period" className="text-label-md text-text-muted">
              {strings.marks.periodFilterLabel}
            </label>
            <select
              id="marks-period"
              value={sequenceFilter}
              onChange={(e) => setSequenceFilter(e.target.value)}
              className="w-full sm:w-auto min-h-touch px-space-md py-space-xs rounded-control bg-background border border-border text-body-md text-text"
            >
              <option value="">{strings.common.all}</option>
              {(activeYear?.sequences ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {strings.setup.yearStep.sequencePrefix} {s.order}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-space-xs">
            <label htmlFor="marks-class" className="text-label-md text-text-muted">
              {strings.marks.classFilterLabel}
            </label>
            <select
              id="marks-class"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full sm:w-auto min-h-touch px-space-md py-space-xs rounded-control bg-background border border-border text-body-md text-text"
            >
              <option value="">{strings.users.allClasses}</option>
              {workspace.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-space-xs">
            <label htmlFor="marks-status" className="text-label-md text-text-muted">
              {strings.marks.statusFilterLabel}
            </label>
            <select
              id="marks-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as MarksFilterStatus)}
              className="w-full sm:w-auto min-h-touch px-space-md py-space-xs rounded-control bg-background border border-border text-body-md text-text"
            >
              <option value="all">{strings.marks.allStatuses}</option>
              <option value="submitted">{strings.dashboard.statuses.submitted}</option>
              <option value="draft">{strings.dashboard.statuses.draft}</option>
              <option value="unlocked">{strings.dashboard.statuses.unlocked}</option>
              <option value="overdue">{strings.dashboard.statuses.overdue}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Assessments Table */}
      {enrichedAssessments.length === 0 ? (
        <EmptyState
          title={strings.marks.emptyTitle}
          description={strings.marks.emptyDescription}
          actionLabel={
            canWrite && assignedClassSubjects.length > 0
              ? strings.marks.enterOnBehalfButton
              : undefined
          }
          onAction={
            canWrite && assignedClassSubjects.length > 0 ? openNewOnBehalfModal : undefined
          }
        />
      ) : (
        <div className="bg-surface border border-border rounded-card shadow-sm overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-muted-surface/60 border-b border-border">
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.marks.columns.className}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.marks.columns.subject}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.marks.columns.teacher}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.marks.columns.assessment}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.marks.columns.status}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.marks.columns.entered}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.marks.columns.actions}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {enrichedAssessments.map((row) => (
                <tr key={row.assessment.id}>
                  <td className="px-space-md py-space-md text-body-medium text-text whitespace-nowrap">
                    {row.cls?.name ?? strings.common.dash}
                  </td>
                  <td className="px-space-md py-space-md text-body-md text-text whitespace-nowrap">
                    {row.subj?.name ?? strings.common.dash}
                  </td>
                  <td className="px-space-md py-space-md text-body-md text-text whitespace-nowrap">
                    {row.teacher
                      ? `${row.teacher.firstName} ${row.teacher.lastName}`
                      : strings.common.dash}
                  </td>
                  <td className="px-space-md py-space-md text-body-md text-text whitespace-nowrap">
                    {row.assessment.title} /20
                  </td>
                  <td className="px-space-md py-space-md whitespace-nowrap">
                    <StatusChip
                      label={strings.dashboard.statuses[row.displayStatus]}
                      tone={statusTone(row.displayStatus)}
                    />
                  </td>
                  <td className="px-space-md py-space-md text-body-md text-text tabular-nums whitespace-nowrap">
                    {row.enteredCount} / {row.classStudentCount}
                  </td>
                  <td className="px-space-md py-space-md whitespace-nowrap">
                    <div className="inline-flex items-center gap-space-md">
                      <button
                        type="button"
                        onClick={() =>
                          openAssessmentModal(
                            row.assessment,
                            row.assessment.status === 'submitted' ? 'view' : 'enter'
                          )
                        }
                        className="text-label-lg text-primary hover:underline"
                      >
                        {row.assessment.status === 'submitted'
                          ? strings.marks.viewAction
                          : strings.marks.enterAction}
                      </button>

                      {row.assessment.status === 'submitted' && canWrite ? (
                        <button
                          type="button"
                          onClick={() => {
                            setUnlockTarget(row.assessment);
                            setUnlockReason('');
                            setUnlockError(null);
                          }}
                          className="text-label-lg text-primary hover:underline inline-flex items-center gap-space-xs"
                        >
                          <Unlock className="w-space-md h-space-md" aria-hidden="true" />
                          <span>{strings.marks.unlockAction}</span>
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Audit note footer matching A11 */}
      <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-xs">
        <h2 className="font-heading text-heading-sm text-text">{strings.marks.auditBannerTitle}</h2>
        <p className="text-body-md text-text-muted">{strings.marks.auditBannerBody}</p>
      </section>

      {/* UNLOCK MARKS MODAL matching A11 • Unlock marks.png */}
      {unlockTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={strings.marks.unlockModal.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-text/30 p-space-md"
          onClick={() => setUnlockTarget(null)}
        >
          <div
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-heading text-heading-lg text-text">
              {strings.marks.unlockModal.title}
            </h2>

            <div className="bg-warning-soft text-on-warning-soft rounded-control p-space-md flex flex-col gap-space-xs">
              <div className="flex items-center gap-space-xs">
                <Lock className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                <p className="text-label-lg">{strings.marks.unlockModal.warningTitle}</p>
              </div>
              <p className="text-body-md">{strings.marks.unlockModal.warningBody}</p>
            </div>

            <div className="flex flex-col gap-space-xs">
              <label htmlFor="unlock-reason-input" className="text-label-lg text-text">
                {strings.marks.unlockModal.reasonLabel}
              </label>
              <input
                id="unlock-reason-input"
                type="text"
                value={unlockReason}
                onChange={(e) => setUnlockReason(e.target.value)}
                placeholder={strings.marks.unlockModal.reasonPlaceholder}
                className="min-h-touch px-space-md py-space-sm rounded-control bg-background border border-border text-body-md text-text focus:border-primary focus:outline-none"
              />
              <p className="text-label-md text-text-muted">{strings.marks.unlockModal.auditHint}</p>
            </div>

            {unlockError ? (
              <div
                role="alert"
                className="bg-error-soft text-on-error-soft rounded-control p-space-sm text-label-md"
              >
                {unlockError}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-space-sm pt-space-sm">
              <button
                type="button"
                onClick={() => setUnlockTarget(null)}
                className="min-h-touch px-space-lg py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-lg"
              >
                {strings.common.cancel}
              </button>
              <button
                type="button"
                disabled={unlockBusy}
                onClick={() => void handleConfirmUnlock()}
                className="min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled text-label-lg"
              >
                {strings.marks.unlockModal.confirmButton}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* VIEW / ENTER MARKS ON BEHALF MODAL matching A11 • Enter marks as admin.png */}
      {modalMode !== 'closed' ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            modalMode === 'view' ? strings.marks.adminModal.viewTitle : strings.marks.adminModal.title
          }
          className="fixed inset-0 z-50 flex items-center justify-center bg-text/30 p-space-md"
          onClick={() => setModalMode('closed')}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] bg-surface border border-border rounded-card p-space-md sm:p-space-lg overflow-y-auto flex flex-col gap-space-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-space-md">
              <div className="flex flex-col gap-space-xs">
                <h2 className="font-heading text-heading-lg text-text">
                  {modalMode === 'view'
                    ? strings.marks.adminModal.viewTitle
                    : strings.marks.adminModal.title}
                </h2>
                {modalCS ? (
                  <p className="text-label-md text-text-muted">
                    {classesById.get(modalCS.classId)?.name} ·{' '}
                    {subjectsById.get(modalCS.subjectId)?.name} · {newTitle} · /20
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                aria-label={strings.common.close}
                onClick={() => setModalMode('closed')}
                className="min-h-touch px-space-sm text-text-muted hover:text-text"
              >
                <X className="w-space-md h-space-md" aria-hidden="true" />
              </button>
            </div>

            {modalMode === 'view' && activeAssessment?.status === 'submitted' ? (
              <div className="bg-warning-soft text-on-warning-soft rounded-control p-space-md flex flex-wrap items-center justify-between gap-space-sm">
                <div className="flex flex-wrap items-center gap-space-sm w-full sm:w-auto justify-end">
                  <AlertTriangle className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                  <p className="text-body-md">{strings.marks.adminModal.lockedNotice}</p>
                </div>
                {canWrite ? (
                  <button
                    type="button"
                    onClick={() => {
                      setUnlockTarget(activeAssessment);
                      setUnlockReason('');
                      setUnlockError(null);
                    }}
                    className="min-h-touch px-space-md py-space-xs rounded-control bg-primary text-on-primary text-label-md"
                  >
                    {strings.marks.unlockAction}
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="bg-muted-surface text-text rounded-control p-space-md text-label-lg">
                {strings.marks.adminModal.adminBanner}
              </div>
            )}

            {/* Metadata selector when creating a new assessment on behalf */}
            {!activeAssessment ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-sm">
                <div className="flex flex-col gap-space-xs">
                  <label htmlFor="admin-cs" className="text-label-md text-text-muted">
                    {strings.marks.adminModal.classSubjectLabel}
                  </label>
                  <select
                    id="admin-cs"
                    value={selectedCSId}
                    onChange={(e) => {
                      setSelectedCSId(e.target.value);
                      setMarkDrafts({});
                    }}
                    className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                  >
                    {assignedClassSubjects.map((cs) => (
                      <option key={cs.id} value={cs.id}>
                        {classesById.get(cs.classId)?.name} ·{' '}
                        {subjectsById.get(cs.subjectId)?.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-space-xs">
                  <label htmlFor="admin-seq" className="text-label-md text-text-muted">
                    {strings.marks.adminModal.sequenceLabel}
                  </label>
                  <select
                    id="admin-seq"
                    value={newSeqId}
                    onChange={(e) => setNewSeqId(e.target.value)}
                    className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                  >
                    {(activeYear?.sequences ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {strings.setup.yearStep.sequencePrefix} {s.order}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-space-xs">
                  <label htmlFor="admin-type" className="text-label-md text-text-muted">
                    {strings.marks.adminModal.typeLabel}
                  </label>
                  <select
                    id="admin-type"
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as AssessmentType)}
                    className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                  >
                    <option value="quiz">{strings.marks.assessmentTypes.quiz}</option>
                    <option value="test">{strings.marks.assessmentTypes.test}</option>
                    <option value="exam">{strings.marks.assessmentTypes.exam}</option>
                  </select>
                </div>

                <div className="flex flex-col gap-space-xs">
                  <label htmlFor="admin-title" className="text-label-md text-text-muted">
                    {strings.marks.adminModal.titleLabel}
                  </label>
                  <input
                    id="admin-title"
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder={strings.marks.adminModal.titlePlaceholder}
                    className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                  />
                </div>

                <div className="flex flex-col gap-space-xs">
                  <label htmlFor="admin-date" className="text-label-md text-text-muted">
                    {strings.marks.adminModal.dateLabel}
                  </label>
                  <input
                    id="admin-date"
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text tabular-nums"
                  />
                </div>
              </div>
            ) : null}

            {/* Teacher read-only + Required reason */}
            {modalMode === 'enter' ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-sm">
                  <div className="flex flex-col gap-space-xs">
                    <label htmlFor="admin-teacher-ro" className="text-label-md text-text-muted">
                      {strings.marks.adminModal.teacherLabel}
                    </label>
                    <input
                      id="admin-teacher-ro"
                      type="text"
                      readOnly
                      value={
                        modalTeacher
                          ? `${modalTeacher.firstName} ${modalTeacher.lastName}`
                          : strings.common.dash
                      }
                      className="min-h-touch px-space-sm py-space-xs rounded-control bg-muted-surface border border-border text-body-md text-text"
                    />
                  </div>

                  <div className="flex flex-col gap-space-xs">
                    <label htmlFor="admin-reason-cat" className="text-label-md text-text-muted">
                      {strings.marks.adminModal.reasonCategoryLabel}
                    </label>
                    <select
                      id="admin-reason-cat"
                      value={reasonCategory}
                      onChange={(e) => setReasonCategory(e.target.value as AdminReasonCategory)}
                      className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                    >
                      <option value="illness">{strings.marks.adminModal.reasonOptions.illness}</option>
                      <option value="noDevice">
                        {strings.marks.adminModal.reasonOptions.noDevice}
                      </option>
                      <option value="workload">
                        {strings.marks.adminModal.reasonOptions.workload}
                      </option>
                      <option value="other">{strings.marks.adminModal.reasonOptions.other}</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-col gap-space-xs">
                  <label htmlFor="admin-reason-note" className="text-label-md text-text-muted">
                    {strings.marks.adminModal.reasonNoteLabel}
                  </label>
                  <input
                    id="admin-reason-note"
                    type="text"
                    value={reasonNote}
                    onChange={(e) => setReasonNote(e.target.value)}
                    placeholder={strings.marks.adminModal.reasonNotePlaceholder}
                    className="min-h-touch px-space-md py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                  />
                </div>
              </>
            ) : null}

            {saveError ? (
              <div
                role="alert"
                className="bg-error-soft text-on-error-soft rounded-control p-space-md flex items-center gap-space-sm"
              >
                <AlertCircle className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                <p className="text-body-md">{saveError}</p>
              </div>
            ) : null}

            {/* Student marks grid */}
            <div className="divide-y divide-border border-t border-b border-border">
              {modalStudents.map((student) => {
                const saved = loadedMarksByStudent.get(student.id);
                const draft = markDrafts[student.id] ?? {
                  scoreText: saved?.score !== null && saved?.score !== undefined ? String(saved.score) : '',
                  absent: saved?.absent ?? false,
                };

                return (
                  <div
                    key={student.id}
                    className="py-space-sm flex flex-wrap items-center justify-between gap-space-sm"
                  >
                    <div className="flex flex-wrap items-center gap-space-sm w-full sm:w-auto justify-end">
                      <span className="text-body-medium text-text">
                        {student.firstName} {student.lastName}
                      </span>
                      {saved?.source === 'admin' ? (
                        <StatusChip
                          label={strings.marks.adminModal.enteredByAdminTag}
                          tone="warning"
                        />
                      ) : null}
                    </div>

                    {modalMode === 'view' ? (
                      <span className="font-heading text-heading-sm text-text tabular-nums">
                        {saved?.absent
                          ? strings.marks.adminModal.absToggle
                          : saved?.score !== null && saved?.score !== undefined
                            ? saved.score.toFixed(2)
                            : strings.common.dash}
                      </span>
                    ) : (
                      <div className="flex flex-col items-end gap-space-xs">
                        <div className="flex items-center gap-space-xs">
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`${student.firstName} ${student.lastName} score`}
                            disabled={draft.absent}
                            value={draft.absent ? '' : draft.scoreText}
                            onChange={(e) => updateRowScore(student.id, e.target.value)}
                            placeholder="0–20"
                            className={`w-space-xxl min-h-touch px-space-sm py-space-xs rounded-control border text-center font-heading text-heading-sm tabular-nums ${
                              draft.error
                                ? 'border-error bg-error-soft text-on-error-soft'
                                : 'border-border bg-background text-text'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => toggleRowAbsent(student.id)}
                            className={`min-h-touch px-space-sm py-space-xs rounded-control border text-label-md transition-colors duration-state-change ${
                              draft.absent
                                ? 'bg-warning-soft border-warning text-on-warning-soft'
                                : 'bg-surface border-border text-text-muted hover:text-text'
                            }`}
                          >
                            {strings.marks.adminModal.absToggle}
                          </button>
                        </div>
                        {draft.error ? (
                          <span className="text-label-md text-error">{draft.error}</span>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {modalMode === 'enter' ? (
              <div className="flex flex-wrap items-center justify-between gap-space-md pt-space-xs">
                <label className="flex items-center gap-space-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={submitAfterSave}
                    onChange={(e) => setSubmitAfterSave(e.target.checked)}
                    className="w-space-md h-space-md rounded-sm border-border text-primary"
                  />
                  <span className="text-label-md text-text">
                    {strings.marks.adminModal.submitAfterSaveLabel}
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-space-sm w-full sm:w-auto justify-end">
                  <button
                    type="button"
                    onClick={() => setModalMode('closed')}
                    className="min-h-touch px-space-lg py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-lg"
                  >
                    {strings.common.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={savingMarks || !canWrite}
                    onClick={() => void handleSaveAdminMarks()}
                    className="min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled text-label-lg"
                  >
                    {savingMarks ? strings.common.saving : strings.marks.adminModal.saveButton}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setModalMode('closed')}
                  className="min-h-touch px-space-lg py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-lg"
                >
                  {strings.common.close}
                </button>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
