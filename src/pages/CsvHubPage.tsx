import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CsvImportWizard, type AnyValidatedRow } from '../components/CsvImportWizard';
import { PageHeader } from '../components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusState';
import { useAuth } from '../context/AuthContext';
import { useSchools } from '../context/SchoolContext';
import {
  downloadCsvFile,
  exportAttendanceCsv,
  exportLinkCodesCsv,
  exportResultsCsv,
  exportStudentsCsv,
  exportTeachersCsv,
  type CsvImportKind,
  type CsvSchoolContext,
  type ValidatedAssignmentRow,
  type ValidatedMarkRow,
  type ValidatedPromotionRow,
  type ValidatedStudentRow,
  type ValidatedTeacherRow,
} from '../csv';
import type { AuditActor } from '../firebase/batch';
import {
  commitAssignmentsImport,
  commitMarksImport,
  commitPromotionsImport,
  commitStudentsImport,
  commitTeachersImport,
  loadAttendanceForExport,
  loadLinkCodesForExport,
  loadMarksForAssessments,
  type CsvCommitResult,
} from '../firebase/schoolData';
import { useSchoolWorkspace } from '../hooks/useSchoolWorkspace';
import { strings } from '../strings/en';
import type { ReportCardPeriodType } from '../types/models';

const IMPORT_KINDS: readonly CsvImportKind[] = [
  'students',
  'teachers',
  'assignments',
  'marks',
  'promotions',
];

function isCsvImportKind(value: string | null): value is CsvImportKind {
  return value !== null && (IMPORT_KINDS as readonly string[]).includes(value);
}

export function CsvHubPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, profile } = useAuth();
  const { activeSchool, loading: schoolsLoading } = useSchools();
  const {
    data: workspace,
    activeYear,
    loading: workspaceLoading,
    error: workspaceError,
    retry: retryWorkspace,
  } = useSchoolWorkspace(activeSchool?.schoolId ?? null);

  const initialTab = searchParams.get('tab') === 'export' ? 'export' : 'import';
  const paramKind = searchParams.get('kind');
  const [activeTab, setActiveTab] = useState<'import' | 'export'>(initialTab);
  const [selectedKind, setSelectedKind] = useState<CsvImportKind>(
    isCsvImportKind(paramKind) ? paramKind : 'students'
  );

  // Export selectors & feedback
  const [resultsClassId, setResultsClassId] = useState('');
  const [resultsPeriodType, setResultsPeriodType] = useState<ReportCardPeriodType>('sequence');
  const [resultsPeriodId, setResultsPeriodId] = useState('');
  const [attendanceClassId, setAttendanceClassId] = useState('');
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    if (workspace.classes.length > 0 && !resultsClassId) {
      setResultsClassId(workspace.classes[0]!.id);
    }
  }, [workspace.classes, resultsClassId]);

  useEffect(() => {
    if (!activeYear) {
      setResultsPeriodId('');
      return;
    }
    if (resultsPeriodType === 'sequence') {
      setResultsPeriodId(activeYear.sequences[0]?.id ?? '');
    } else if (resultsPeriodType === 'term') {
      setResultsPeriodId(activeYear.terms[0]?.id ?? '');
    } else {
      setResultsPeriodId(activeYear.id);
    }
  }, [activeYear, resultsPeriodType]);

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

  const canWrite = Boolean(
    activeSchool?.role === 'schoolAdmin' && activeSchool.schoolStatus === 'active' && actor
  );

  const disabledReason =
    activeSchool?.role !== 'schoolAdmin'
      ? strings.shell.notAdminNotice
      : activeSchool?.schoolStatus === 'pending'
        ? strings.shell.pendingBannerDescription
        : activeSchool?.schoolStatus === 'suspended'
          ? strings.shell.suspendedBannerDescription
          : undefined;

  const handleSelectKind = (kind: CsvImportKind) => {
    setSelectedKind(kind);
    setSearchParams({ tab: 'import', kind }, { replace: true });
  };

  const handleSelectTab = (tab: 'import' | 'export') => {
    setActiveTab(tab);
    setExportNotice(null);
    setExportError(null);
    setSearchParams(tab === 'import' ? { tab, kind: selectedKind } : { tab }, { replace: true });
  };

  const handleCommit = async (
    kind: CsvImportKind,
    validRows: readonly AnyValidatedRow[]
  ): Promise<CsvCommitResult> => {
    if (!activeSchool || !actor) {
      throw new Error(strings.common.genericError);
    }
    switch (kind) {
      case 'students':
        return commitStudentsImport(
          activeSchool.schoolId,
          validRows as readonly ValidatedStudentRow[],
          actor
        );
      case 'teachers':
        return commitTeachersImport(
          activeSchool.schoolId,
          validRows as readonly ValidatedTeacherRow[],
          actor
        );
      case 'assignments':
        return commitAssignmentsImport(
          activeSchool.schoolId,
          validRows as readonly ValidatedAssignmentRow[],
          workspace.subjects,
          actor
        );
      case 'marks':
        return commitMarksImport(
          activeSchool.schoolId,
          validRows as readonly ValidatedMarkRow[],
          actor
        );
      case 'promotions':
        return commitPromotionsImport(
          activeSchool.schoolId,
          validRows as readonly ValidatedPromotionRow[],
          actor
        );
    }
  };

  const handleExportResults = async () => {
    if (!activeSchool || !workspace.school || !activeYear) return;
    const cls = workspace.classes.find((c) => c.id === resultsClassId);
    if (!cls) return;

    setExportingKey('results');
    setExportNotice(null);
    setExportError(null);
    try {
      const relevantCSIds = new Set(
        workspace.classSubjects
          .filter((cs) => cs.classId === cls.id && cs.yearId === activeYear.id)
          .map((cs) => cs.id)
      );
      const relevantAssessments = workspace.assessments.filter((a) =>
        relevantCSIds.has(a.classSubjectId)
      );
      const marksMap = await loadMarksForAssessments(
        activeSchool.schoolId,
        relevantAssessments.map((a) => a.id)
      );

      const csv = exportResultsCsv({
        classDoc: cls,
        academicYear: activeYear,
        periodType: resultsPeriodType,
        periodId: resultsPeriodId || activeYear.id,
        students: workspace.students,
        subjects: workspace.subjects,
        classSubjects: workspace.classSubjects,
        assessments: relevantAssessments,
        marksByAssessmentId: marksMap,
        countedTypes: workspace.school.settings.countedTypes,
        showRank: workspace.school.settings.showRank,
      });

      const slug = cls.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      downloadCsvFile(`results_${slug}_${resultsPeriodType}.csv`, csv);
      setExportNotice(strings.csv.exports.exportedSuccess);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportAttendance = async () => {
    if (!activeSchool) return;
    setExportingKey('attendance');
    setExportNotice(null);
    setExportError(null);
    try {
      const { sessions, recordsBySessionId } = await loadAttendanceForExport(
        activeSchool.schoolId,
        attendanceClassId || undefined
      );
      if (sessions.length === 0) {
        setExportError(strings.csv.exports.emptyAttendance);
        return;
      }
      const csv = exportAttendanceCsv({
        sessions,
        recordsBySessionId,
        classes: workspace.classes,
        subjects: workspace.subjects,
        students: workspace.students,
      });
      downloadCsvFile('attendance_export.csv', csv);
      setExportNotice(strings.csv.exports.exportedSuccess);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportLinkCodes = async () => {
    if (!activeSchool) return;
    setExportingKey('linkCodes');
    setExportNotice(null);
    setExportError(null);
    try {
      const linkCodes = await loadLinkCodesForExport(activeSchool.schoolId);
      if (linkCodes.length === 0) {
        setExportError(strings.csv.exports.emptyLinkCodes);
        return;
      }
      const csv = exportLinkCodesCsv({
        linkCodes,
        students: workspace.students,
        classes: workspace.classes,
      });
      downloadCsvFile('student_link_codes.csv', csv);
      setExportNotice(strings.csv.exports.exportedSuccess);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportStudents = () => {
    setExportNotice(null);
    setExportError(null);
    const csv = exportStudentsCsv(workspace.students, workspace.classes);
    downloadCsvFile('students_export.csv', csv);
    setExportNotice(strings.csv.exports.exportedSuccess);
  };

  const handleExportTeachers = () => {
    setExportNotice(null);
    setExportError(null);
    const csv = exportTeachersCsv(workspace.teachers);
    downloadCsvFile('teachers_export.csv', csv);
    setExportNotice(strings.csv.exports.exportedSuccess);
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
      <EmptyState
        title={strings.shell.emptyTitle}
        description={strings.shell.emptyDescription}
        actionLabel={strings.shell.openSetupWizard}
        onAction={() => navigate('/setup')}
      />
    );
  }

  return (
    <div className="flex flex-col gap-space-lg">
      <PageHeader
        icon={FileSpreadsheet}
        title={strings.csv.pageTitle}
        subtitle={strings.csv.pageSubtitle}
        actions={
          <div className="flex sm:inline-flex w-full sm:w-auto rounded-control border border-border bg-surface p-space-xs gap-space-xs">
            <button
              type="button"
              onClick={() => handleSelectTab('import')}
              className={`flex-1 sm:flex-none min-h-touch px-space-md py-space-xs rounded-sm inline-flex items-center justify-center gap-space-xs text-label-lg transition-colors duration-state-change ${
                activeTab === 'import'
                  ? 'bg-primary text-on-primary'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              <Upload className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <span>{strings.csv.importTab}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('export')}
              className={`flex-1 sm:flex-none min-h-touch px-space-md py-space-xs rounded-sm inline-flex items-center justify-center gap-space-xs text-label-lg transition-colors duration-state-change ${
                activeTab === 'export'
                  ? 'bg-primary text-on-primary'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              <Download className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <span>{strings.csv.exportTab}</span>
            </button>
          </div>
        }
      />

      {activeTab === 'import' ? (
        <div className="flex flex-col gap-space-lg">
          <div className="flex flex-wrap gap-space-sm">
            {IMPORT_KINDS.map((kind) => {
              const active = selectedKind === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => handleSelectKind(kind)}
                  className={`min-h-touch px-space-md py-space-sm rounded-control border text-label-lg transition-colors duration-state-change ${
                    active
                      ? 'bg-primary-soft border-primary text-primary'
                      : 'bg-surface border-border text-text-muted hover:text-text'
                  }`}
                >
                  {strings.csv.kinds[kind].label}
                </button>
              );
            })}
          </div>

          <CsvImportWizard
            key={selectedKind}
            kind={selectedKind}
            schoolContext={schoolContext}
            disabled={!canWrite}
            disabledReason={disabledReason}
            onCommit={handleCommit}
            onDone={() => navigate('/')}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-space-md">
          <div className="flex flex-col gap-space-xs">
            <h2 className="font-heading text-heading-md text-text">
              {strings.csv.exports.heading}
            </h2>
            <p className="text-body-md text-text-muted">{strings.csv.exports.subtitle}</p>
          </div>

          {exportError ? (
            <div
              role="alert"
              className="bg-error-soft text-on-error-soft rounded-control p-space-md flex items-center gap-space-sm"
            >
              <AlertCircle className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <p className="text-body-md">{exportError}</p>
            </div>
          ) : null}

          {exportNotice ? (
            <div
              role="status"
              className="bg-success-soft text-on-success-soft rounded-control p-space-md flex items-center gap-space-sm"
            >
              <CheckCircle2 className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <p className="text-body-md">{exportNotice}</p>
            </div>
          ) : null}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
            {/* 1. Class results export */}
            <article className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col justify-between gap-space-md">
              <div className="flex flex-col gap-space-md">
                <div className="flex items-start gap-space-sm">
                  <div className="w-space-xl h-space-xl rounded-control bg-primary-soft text-primary flex items-center justify-center shrink-0">
                    <FileSpreadsheet className="w-space-md h-space-md" aria-hidden="true" />
                  </div>
                  <div className="flex flex-col gap-space-xs">
                    <h3 className="font-heading text-heading-sm text-text">
                      {strings.csv.exports.resultsTitle}
                    </h3>
                    <p className="text-label-md text-text-muted">
                      {strings.csv.exports.resultsDescription}
                    </p>
                  </div>
                </div>

                {activeYear && workspace.classes.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-sm">
                    <div className="flex flex-col gap-space-xs">
                      <label htmlFor="exp-res-class" className="text-label-md text-text-muted">
                        {strings.csv.exports.classLabel}
                      </label>
                      <select
                        id="exp-res-class"
                        value={resultsClassId}
                        onChange={(e) => setResultsClassId(e.target.value)}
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
                      <label htmlFor="exp-res-ptype" className="text-label-md text-text-muted">
                        {strings.csv.exports.periodTypeLabel}
                      </label>
                      <select
                        id="exp-res-ptype"
                        value={resultsPeriodType}
                        onChange={(e) =>
                          setResultsPeriodType(e.target.value as ReportCardPeriodType)
                        }
                        className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                      >
                        <option value="sequence">{strings.csv.exports.periodTypes.sequence}</option>
                        <option value="term">{strings.csv.exports.periodTypes.term}</option>
                        <option value="annual">{strings.csv.exports.periodTypes.annual}</option>
                      </select>
                    </div>

                    {resultsPeriodType !== 'annual' ? (
                      <div className="flex flex-col gap-space-xs">
                        <label htmlFor="exp-res-period" className="text-label-md text-text-muted">
                          {strings.csv.exports.periodLabel}
                        </label>
                        <select
                          id="exp-res-period"
                          value={resultsPeriodId}
                          onChange={(e) => setResultsPeriodId(e.target.value)}
                          className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                        >
                          {resultsPeriodType === 'sequence'
                            ? activeYear.sequences.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {strings.setup.yearStep.sequencePrefix} {s.order}
                                </option>
                              ))
                            : activeYear.terms.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {strings.setup.yearStep.termPrefix} {t.order}
                                </option>
                              ))}
                        </select>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-label-md text-text-muted">
                    {strings.csv.exports.needYearAndClass}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={
                  !activeYear ||
                  workspace.classes.length === 0 ||
                  exportingKey === 'results'
                }
                onClick={() => void handleExportResults()}
                className="min-h-touch px-space-md py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled inline-flex items-center justify-center gap-space-sm text-label-lg"
              >
                <Download className="w-space-md h-space-md" aria-hidden="true" />
                <span>
                  {exportingKey === 'results'
                    ? strings.csv.exports.exporting
                    : strings.csv.exports.downloadResults}
                </span>
              </button>
            </article>

            {/* 2. Attendance export */}
            <article className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col justify-between gap-space-md">
              <div className="flex flex-col gap-space-md">
                <div className="flex items-start gap-space-sm">
                  <div className="w-space-xl h-space-xl rounded-control bg-primary-soft text-primary flex items-center justify-center shrink-0">
                    <FileSpreadsheet className="w-space-md h-space-md" aria-hidden="true" />
                  </div>
                  <div className="flex flex-col gap-space-xs">
                    <h3 className="font-heading text-heading-sm text-text">
                      {strings.csv.exports.attendanceTitle}
                    </h3>
                    <p className="text-label-md text-text-muted">
                      {strings.csv.exports.attendanceDescription}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-space-xs">
                  <label htmlFor="exp-att-class" className="text-label-md text-text-muted">
                    {strings.csv.exports.classLabel}
                  </label>
                  <select
                    id="exp-att-class"
                    value={attendanceClassId}
                    onChange={(e) => setAttendanceClassId(e.target.value)}
                    className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                  >
                    <option value="">{strings.csv.exports.allClassesOption}</option>
                    {workspace.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="button"
                disabled={exportingKey === 'attendance'}
                onClick={() => void handleExportAttendance()}
                className="min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft inline-flex items-center justify-center gap-space-sm text-label-lg"
              >
                <Download className="w-space-md h-space-md" aria-hidden="true" />
                <span>
                  {exportingKey === 'attendance'
                    ? strings.csv.exports.exporting
                    : strings.csv.exports.downloadAttendance}
                </span>
              </button>
            </article>

            {/* 3. Link codes export */}
            <article className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col justify-between gap-space-md">
              <div className="flex items-start gap-space-sm">
                <div className="w-space-xl h-space-xl rounded-control bg-primary-soft text-primary flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-space-md h-space-md" aria-hidden="true" />
                </div>
                <div className="flex flex-col gap-space-xs">
                  <h3 className="font-heading text-heading-sm text-text">
                    {strings.csv.exports.linkCodesTitle}
                  </h3>
                  <p className="text-label-md text-text-muted">
                    {strings.csv.exports.linkCodesDescription}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={exportingKey === 'linkCodes'}
                onClick={() => void handleExportLinkCodes()}
                className="min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft inline-flex items-center justify-center gap-space-sm text-label-lg"
              >
                <Download className="w-space-md h-space-md" aria-hidden="true" />
                <span>
                  {exportingKey === 'linkCodes'
                    ? strings.csv.exports.exporting
                    : strings.csv.exports.downloadLinkCodes}
                </span>
              </button>
            </article>

            {/* 4. Students & teachers rosters export */}
            <article className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col justify-between gap-space-md">
              <div className="flex items-start gap-space-sm">
                <div className="w-space-xl h-space-xl rounded-control bg-primary-soft text-primary flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-space-md h-space-md" aria-hidden="true" />
                </div>
                <div className="flex flex-col gap-space-xs">
                  <h3 className="font-heading text-heading-sm text-text">
                    {strings.csv.exports.rostersTitle}
                  </h3>
                  <p className="text-label-md text-text-muted">
                    {strings.csv.exports.rostersDescription}
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-space-sm">
                <button
                  type="button"
                  onClick={handleExportStudents}
                  className="flex-1 min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft inline-flex items-center justify-center gap-space-xs text-label-md"
                >
                  <Download className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                  <span>{strings.csv.exports.downloadStudents}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportTeachers}
                  className="flex-1 min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft inline-flex items-center justify-center gap-space-xs text-label-md"
                >
                  <Download className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                  <span>{strings.csv.exports.downloadTeachers}</span>
                </button>
              </div>
            </article>
          </div>
        </div>
      )}
    </div>
  );
}
