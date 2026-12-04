import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Plus,
  Radio,
  Users,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { FlowSteps } from '../components/FlowSteps';
import { PageHeader } from '../components/PageHeader';
import { RegisterSchoolForm } from '../components/RegisterSchoolForm';
import { StatusChip, type ChipTone } from '../components/StatusChip';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusState';
import { useSchools } from '../context/SchoolContext';
import { useSchoolOps } from '../hooks/useSchoolOps';
import { useSchoolWorkspace } from '../hooks/useSchoolWorkspace';
import { strings } from '../strings/en';
import type { AssessmentDoc, SequenceConfig } from '../types/models';
import { formatAuditAction } from '../utils/formatAuditAction';

type MatrixCellStatus = 'notStarted' | 'draft' | 'submitted' | 'unlocked' | 'overdue';

function pickCurrentSequence(sequences: readonly SequenceConfig[], todayIso: string): SequenceConfig | null {
  if (sequences.length === 0) return null;
  const sorted = [...sequences].sort((a, b) => a.order - b.order);
  const active = sorted.find((s) => s.startDate <= todayIso && todayIso <= s.publishDate);
  if (active) return active;
  const upcoming = sorted.find((s) => s.endDate >= todayIso);
  return upcoming ?? sorted[sorted.length - 1] ?? null;
}

function resolveCellStatus(
  assessments: readonly AssessmentDoc[],
  markDeadline: string | null,
  todayIso: string
): MatrixCellStatus {
  const isPastDeadline = Boolean(markDeadline && todayIso > markDeadline);

  if (assessments.length === 0) {
    return isPastDeadline ? 'overdue' : 'notStarted';
  }
  if (assessments.every((a) => a.status === 'submitted')) {
    return 'submitted';
  }
  if (isPastDeadline) {
    return 'overdue';
  }
  if (assessments.some((a) => a.status === 'unlocked')) {
    return 'unlocked';
  }
  return 'draft';
}

function cellTone(status: MatrixCellStatus): ChipTone {
  switch (status) {
    case 'submitted':
      return 'primary';
    case 'overdue':
      return 'error';
    case 'unlocked':
      return 'warning';
    case 'draft':
      return 'muted';
    case 'notStarted':
      return 'outline';
  }
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { activeSchool, loading: schoolsLoading, error: schoolsError, retry: retrySchools } =
    useSchools();
  const {
    data: workspace,
    activeYear,
    loading: workspaceLoading,
    error: workspaceError,
    retry: retryWorkspace,
  } = useSchoolWorkspace(activeSchool?.schoolId ?? null);
  const {
    ops,
    loading: opsLoading,
    error: opsError,
    retry: retryOps,
  } = useSchoolOps(activeSchool?.schoolId ?? null);

  const [showRegisterForm, setShowRegisterForm] = useState(false);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const currentSequence = useMemo(
    () => (activeYear ? pickCurrentSequence(activeYear.sequences, todayIso) : null),
    [activeYear, todayIso]
  );

  const topSubjects = useMemo(
    () => workspace.subjects.filter((s) => !s.parentSubjectId),
    [workspace.subjects]
  );

  const activeStudentsCount = useMemo(
    () => workspace.students.filter((s) => s.status === 'active').length,
    [workspace.students]
  );
  const activeTeachersCount = useMemo(
    () => workspace.teachers.filter((t) => t.status === 'active').length,
    [workspace.teachers]
  );

  const todaySessions = useMemo(
    () => ops.attendanceSessions.filter((s) => s.date === todayIso),
    [ops.attendanceSessions, todayIso]
  );
  const submittedTodayCount = useMemo(
    () => todaySessions.filter((s) => s.status === 'submitted').length,
    [todaySessions]
  );
  const expectedTodayCount = Math.max(workspace.classes.length, todaySessions.length);

  const matrixData = useMemo(() => {
    const seqId = currentSequence?.id ?? null;
    const deadline = currentSequence?.markDeadline ?? null;
    const yearId = activeYear?.id ?? null;

    let totalCells = 0;
    let submittedCells = 0;
    const overdueItems: {
      readonly classId: string;
      readonly className: string;
      readonly subjectName: string;
      readonly dueDate: string;
    }[] = [];

    const rows = workspace.classes.map((cls) => {
      const cells = topSubjects.map((topSub) => {
        const componentIds = workspace.subjects
          .filter((s) => s.parentSubjectId === topSub.id)
          .map((s) => s.id);
        const targetSubjectIds = new Set(
          componentIds.length > 0 ? componentIds : [topSub.id]
        );
        const relevantCS = workspace.classSubjects.filter(
          (cs) =>
            cs.classId === cls.id &&
            targetSubjectIds.has(cs.subjectId) &&
            (!yearId || cs.yearId === yearId)
        );
        if (relevantCS.length === 0) {
          return { subjectId: topSub.id, status: null as MatrixCellStatus | null };
        }

        totalCells += 1;
        const csIds = new Set(relevantCS.map((cs) => cs.id));
        const relevantAssessments = workspace.assessments.filter(
          (a) => csIds.has(a.classSubjectId) && (!seqId || a.sequenceId === seqId)
        );
        const status = resolveCellStatus(relevantAssessments, deadline, todayIso);
        if (status === 'submitted') {
          submittedCells += 1;
        }
        if (status === 'overdue' && deadline) {
          overdueItems.push({
            classId: cls.id,
            className: cls.name,
            subjectName: topSub.name,
            dueDate: deadline,
          });
        }
        return { subjectId: topSub.id, status };
      });

      return { classDoc: cls, cells };
    });

    const submittedPercent =
      totalCells > 0 ? Math.round((submittedCells / totalCells) * 100) : 0;

    return { rows, submittedPercent, overdueItems };
  }, [workspace, topSubjects, currentSequence, activeYear, todayIso]);

  const pendingLinkRequests = useMemo(
    () => ops.linkRequests.filter((r) => r.status === 'pending'),
    [ops.linkRequests]
  );

  if (schoolsLoading || (activeSchool && (workspaceLoading || opsLoading))) {
    return <LoadingState message={strings.shell.loadingMemberships} />;
  }

  if (schoolsError || workspaceError || opsError) {
    return (
      <ErrorState
        title={strings.shell.membershipErrorTitle}
        message={schoolsError ?? workspaceError ?? opsError ?? undefined}
        onRetry={() => {
          retrySchools();
          retryWorkspace();
          retryOps();
        }}
      />
    );
  }

  if (!activeSchool) {
    return (
      <div className="flex flex-col gap-space-lg">
        <EmptyState
          title={strings.shell.emptyTitle}
          description={strings.shell.emptyDescription}
          actionLabel={strings.common.retry}
          onAction={retrySchools}
        />
        <RegisterSchoolForm />
      </div>
    );
  }

  const todayDisplay = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const isSetupDone =
    workspace.classes.length > 0 &&
    workspace.subjects.length > 0 &&
    activeStudentsCount > 0;
  const hasPublishedCards = ops.reportCards.some((rc) => rc.status === 'published');

  return (
    <div className="flex flex-col gap-space-lg">
      <PageHeader
        icon={LayoutDashboard}
        title={strings.dashboard.title}
        subtitle={`${todayDisplay}${
          currentSequence
            ? ` · ${strings.setup.yearStep.sequencePrefix} ${currentSequence.order}`
            : ''
        }`}
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowRegisterForm((v) => !v)}
              className="flex-1 sm:flex-none min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-text-muted hover:text-text hover:bg-muted-surface inline-flex items-center justify-center gap-space-xs text-label-md transition-colors duration-state-change"
            >
              <Plus className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <span>{strings.shell.registerAnotherSchool}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate(isSetupDone ? '/report-cards' : '/setup')}
              className="flex-1 sm:flex-none min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover inline-flex items-center justify-center gap-space-xs text-label-lg transition-colors duration-state-change"
            >
              <FileText className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <span>
                {isSetupDone ? strings.flows.openReportCards : strings.shell.openSetupWizard}
              </span>
            </button>
          </>
        }
      />

      {activeSchool.schoolStatus !== 'active' ? (
        <div
          role="status"
          className="bg-warning-soft text-on-warning-soft border border-border rounded-card p-space-md flex items-center gap-space-sm"
        >
          <AlertTriangle className="w-space-md h-space-md shrink-0" aria-hidden="true" />
          <div className="flex flex-col gap-space-xs">
            <p className="text-label-lg">
              {activeSchool.schoolStatus === 'pending'
                ? strings.shell.pendingBannerTitle
                : strings.shell.suspendedBannerTitle}
            </p>
            <p className="text-body-md">
              {activeSchool.schoolStatus === 'pending'
                ? strings.shell.pendingBannerDescription
                : strings.shell.suspendedBannerDescription}
            </p>
          </div>
        </div>
      ) : null}

      {showRegisterForm ? (
        <RegisterSchoolForm onRegistered={() => setShowRegisterForm(false)} />
      ) : null}

      {/* Simple 3-step school workflow guide */}
      <FlowSteps
        ariaLabel={strings.flows.dashboardAria}
        steps={[
          {
            number: 1,
            title: strings.flows.dashboard[0].title,
            description: strings.flows.dashboard[0].description,
            status: isSetupDone ? 'done' : 'current',
            onClick: () => navigate('/setup'),
          },
          {
            number: 2,
            title: strings.flows.dashboard[1].title,
            description: strings.flows.dashboard[1].description,
            status: !isSetupDone
              ? 'upcoming'
              : matrixData.submittedPercent === 100
                ? 'done'
                : 'current',
            onClick: () => navigate('/marks'),
          },
          {
            number: 3,
            title: strings.flows.dashboard[2].title,
            description: strings.flows.dashboard[2].description,
            status: hasPublishedCards
              ? 'done'
              : isSetupDone && matrixData.submittedPercent === 100
                ? 'current'
                : 'upcoming',
            onClick: () => navigate('/report-cards'),
          },
        ]}
      />

      {/* 4 KPI Cards with icon badges and visual progress */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-space-sm sm:gap-space-md">
        <article className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg shadow-sm flex flex-col gap-space-sm">
          <div className="flex items-center justify-between gap-space-xs">
            <span className="text-label-md text-text-muted">{strings.dashboard.studentsKpi}</span>
            <div
              className="w-space-lg h-space-lg sm:w-space-xl sm:h-space-xl rounded-control bg-primary-soft text-primary flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <GraduationCap className="w-space-md h-space-md" />
            </div>
          </div>
          <span className="font-heading text-heading-lg sm:text-heading-xl text-text tabular-nums">
            {activeStudentsCount}
          </span>
          <span className="text-label-md text-text-muted tabular-nums">
            {workspace.classes.length} {strings.setup.steps.classes.short.toLowerCase()}
          </span>
        </article>

        <article className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg shadow-sm flex flex-col gap-space-sm">
          <div className="flex items-center justify-between gap-space-xs">
            <span className="text-label-md text-text-muted">{strings.dashboard.teachersKpi}</span>
            <div
              className="w-space-lg h-space-lg sm:w-space-xl sm:h-space-xl rounded-control bg-primary-soft text-primary flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <Users className="w-space-md h-space-md" />
            </div>
          </div>
          <span className="font-heading text-heading-lg sm:text-heading-xl text-text tabular-nums">
            {activeTeachersCount}
          </span>
          <span className="text-label-md text-text-muted">
            {strings.dashboard.thisAcademicYear}
          </span>
        </article>

        <article className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg shadow-sm flex flex-col gap-space-sm">
          <div className="flex items-center justify-between gap-space-xs">
            <span className="text-label-md text-text-muted">
              {strings.dashboard.attendanceTodayKpi}
            </span>
            <div
              className="w-space-lg h-space-lg sm:w-space-xl sm:h-space-xl rounded-control bg-success-soft text-success flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <ClipboardCheck className="w-space-md h-space-md" />
            </div>
          </div>
          <span className="font-heading text-heading-lg sm:text-heading-xl text-text tabular-nums">
            {submittedTodayCount} / {expectedTodayCount}
          </span>
          <span className="text-label-md text-text-muted">
            {strings.dashboard.sessionsSubmitted}
          </span>
        </article>

        <article className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg shadow-sm flex flex-col gap-space-sm">
          <div className="flex items-center justify-between gap-space-xs">
            <span className="text-label-md text-text-muted">
              {strings.dashboard.marksSubmittedKpi}
            </span>
            <div
              className="w-space-lg h-space-lg sm:w-space-xl sm:h-space-xl rounded-control bg-warning-soft text-warning flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <Edit3 className="w-space-md h-space-md" />
            </div>
          </div>
          <span className="font-heading text-heading-lg sm:text-heading-xl text-text tabular-nums">
            {matrixData.submittedPercent}%
          </span>
          <div className="flex flex-col gap-space-xs">
            <div className="w-full h-space-xs rounded-pill bg-muted-surface overflow-hidden">
              <div
                className="h-full rounded-pill bg-primary transition-all duration-surface-enter"
                style={{ width: `${matrixData.submittedPercent}%` }}
              />
            </div>
            <span className="text-label-md text-text-muted">
              {currentSequence
                ? `${strings.setup.yearStep.sequencePrefix} ${currentSequence.order}`
                : strings.common.dash}
            </span>
          </div>
        </article>
      </section>

      {/* Main Grid: Marks by class matrix (left 8 cols) + Needs attention (right 4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-md items-start">
        <section className="lg:col-span-8 bg-surface border border-border rounded-card p-space-md sm:p-space-lg shadow-sm flex flex-col gap-space-md min-w-0">
          <div className="flex items-center justify-between gap-space-md">
            <h2 className="font-heading text-heading-md text-text">
              {strings.dashboard.marksByClassTitle}
            </h2>
            <span className="inline-flex items-center gap-space-xs px-space-sm py-space-xs rounded-pill bg-success-soft text-on-success-soft text-label-md">
              <Radio className="w-space-md h-space-md" aria-hidden="true" />
              <span>{strings.common.liveStatus}</span>
            </span>
          </div>

          {workspace.classes.length === 0 || topSubjects.length === 0 ? (
            <EmptyState
              title={strings.dashboard.marksByClassEmptyTitle}
              description={strings.dashboard.marksByClassEmptyDescription}
              actionLabel={strings.shell.openSetupWizard}
              onAction={() => navigate('/setup')}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-muted-surface/60 border-b border-border">
                    <th scope="col" className="py-space-sm px-space-sm text-label-md text-text-muted whitespace-nowrap">
                      {strings.marks.columns.className}
                    </th>
                    {topSubjects.map((sub) => (
                      <th
                        key={sub.id}
                        scope="col"
                        className="py-space-sm px-space-sm text-label-md text-text-muted whitespace-nowrap"
                      >
                        {sub.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {matrixData.rows.map(({ classDoc, cells }) => (
                    <tr
                      key={classDoc.id}
                      className="hover:bg-primary-soft/20 transition-colors duration-state-change"
                    >
                      <td className="py-space-md px-space-sm text-body-medium text-text whitespace-nowrap">
                        {classDoc.name}
                      </td>
                      {cells.map((cell) => (
                        <td key={cell.subjectId} className="py-space-md px-space-sm">
                          {cell.status ? (
                            <button
                              type="button"
                              onClick={() => navigate(`/marks?classId=${classDoc.id}`)}
                              className="focus:outline-none"
                            >
                              <StatusChip
                                label={strings.dashboard.statuses[cell.status]}
                                tone={cellTone(cell.status)}
                              />
                            </button>
                          ) : (
                            <span className="text-label-md text-text-muted">
                              {strings.common.dash}
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Needs attention right panel */}
        <aside className="lg:col-span-4 bg-surface border border-border rounded-card p-space-md sm:p-space-lg shadow-sm flex flex-col gap-space-md">
          <h2 className="font-heading text-heading-md text-text">
            {strings.dashboard.needsAttentionTitle}
          </h2>

          {matrixData.overdueItems.length === 0 && pendingLinkRequests.length === 0 ? (
            <div className="rounded-control bg-success-soft/50 border border-success/20 p-space-md flex items-start gap-space-sm">
              <CheckCircle2
                className="w-space-md h-space-md text-success shrink-0 mt-space-xs"
                aria-hidden="true"
              />
              <p className="text-body-md text-text">{strings.dashboard.allCaughtUp}</p>
            </div>
          ) : (
            <div className="flex flex-col gap-space-lg">
              {matrixData.overdueItems.length > 0 ? (
                <div className="rounded-control bg-error-soft/40 border border-error/20 p-space-md flex flex-col gap-space-sm">
                  <div>
                    <StatusChip label={strings.dashboard.overdueLabel} tone="error" />
                  </div>
                  {matrixData.overdueItems.slice(0, 3).map((item) => (
                    <div key={`${item.classId}-${item.subjectName}`} className="flex flex-col">
                      <p className="text-body-medium text-text">
                        {item.className} · {item.subjectName}
                      </p>
                      <p className="text-label-md text-text-muted tabular-nums">
                        {strings.dashboard.marksDuePrefix} {item.dueDate}
                      </p>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => navigate('/marks?status=overdue')}
                    className="min-h-touch px-space-md py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover text-label-lg transition-colors duration-state-change"
                  >
                    {strings.dashboard.reviewMarksButton}
                  </button>
                </div>
              ) : null}

              {pendingLinkRequests.length > 0 ? (
                <div className="rounded-control bg-warning-soft/40 border border-warning/20 p-space-md flex flex-col gap-space-xs">
                  <p className="text-body-medium text-text tabular-nums">
                    {pendingLinkRequests.length} {strings.dashboard.pendingRequestsSuffix}
                  </p>
                  <p className="text-label-md text-text-muted">
                    {strings.dashboard.pendingRequestsHelp}
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/users?tab=requests')}
                    className="min-h-touch text-left text-label-lg text-primary hover:underline inline-flex items-center gap-space-xs"
                  >
                    <span>{strings.dashboard.reviewRequestsButton}</span>
                    <ArrowRight className="w-space-md h-space-md" aria-hidden="true" />
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </aside>
      </div>

      {/* Recent activity (human-readable labels instead of raw keys/paths) */}
      <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg shadow-sm flex flex-col gap-space-md">
        <div className="flex items-center justify-between gap-space-md">
          <h2 className="font-heading text-heading-md text-text">
            {strings.dashboard.recentActivityTitle}
          </h2>
          <button
            type="button"
            onClick={() => navigate('/audit-log')}
            className="text-label-md text-primary hover:underline inline-flex items-center gap-space-xs"
          >
            <span>{strings.nav.auditLog}</span>
            <ArrowRight className="w-space-md h-space-md" aria-hidden="true" />
          </button>
        </div>

        {ops.auditLog.length === 0 ? (
          <p className="text-body-md text-text-muted">{strings.dashboard.noRecentActivity}</p>
        ) : (
          <ul className="divide-y divide-border">
            {ops.auditLog.slice(0, 6).map((entry) => {
              const formatted = formatAuditAction(entry.action);
              return (
                <li
                  key={entry.id}
                  className="py-space-sm flex flex-wrap items-center justify-between gap-space-sm"
                >
                  <div className="flex flex-wrap items-center gap-space-sm min-w-0">
                    <StatusChip label={formatted.areaLabel} tone={formatted.areaTone} />
                    <div className="flex flex-col">
                      <span className="text-body-medium text-text">{formatted.label}</span>
                      {entry.reason ? (
                        <span className="text-label-md text-text-muted">{entry.reason}</span>
                      ) : null}
                    </div>
                  </div>
                  <span className="text-label-md text-text-muted tabular-nums">
                    {entry.createdAt.toLocaleString('en-GB', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
