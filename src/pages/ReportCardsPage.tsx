import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Sparkles,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { FlowSteps } from '../components/FlowSteps';
import { PageHeader } from '../components/PageHeader';
import { StatusChip } from '../components/StatusChip';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusState';
import { useAuth } from '../context/AuthContext';
import { useSchools } from '../context/SchoolContext';
import {
  DISPLAY_DASH,
  buildClassReportSnapshots,
  formatMark,
} from '../engine';
import {
  generateDraftReportCards,
  publishReportCards,
  updateDraftReportCardComments,
} from '../firebase/adminOps';
import type { AuditActor } from '../firebase/batch';
import { loadMarksForAssessments } from '../firebase/schoolData';
import { useSchoolOps } from '../hooks/useSchoolOps';
import { useSchoolWorkspace } from '../hooks/useSchoolWorkspace';
import { downloadReportCardsPdf } from '../pdf';
import { strings } from '../strings/en';
import type { ReportCardDoc, ReportCardPeriodType } from '../types/models';

interface PeriodOption {
  readonly key: string;
  readonly type: ReportCardPeriodType;
  readonly id: string;
  readonly label: string;
}

export function ReportCardsPage() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { activeSchool, loading: schoolsLoading } = useSchools();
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

  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedPeriodKey, setSelectedPeriodKey] = useState('');
  const [selectedCardIds, setSelectedCardIds] = useState<Set<string>>(new Set());
  const [previewCardId, setPreviewCardId] = useState<string | null>(null);
  const [teacherCommentDraft, setTeacherCommentDraft] = useState('');
  const [principalCommentDraft, setPrincipalCommentDraft] = useState('');
  const [showPublishModal, setShowPublishModal] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [buildingPdf, setBuildingPdf] = useState(false);
  const [savingComments, setSavingComments] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const periodOptions = useMemo<PeriodOption[]>(() => {
    if (!activeYear) return [];
    const opts: PeriodOption[] = [];
    const termsById = new Map(activeYear.terms.map((t) => [t.id, t]));
    const sortedSeqs = [...activeYear.sequences].sort((a, b) => a.order - b.order);
    for (const seq of sortedSeqs) {
      const term = termsById.get(seq.termId);
      opts.push({
        key: `sequence:${seq.id}`,
        type: 'sequence',
        id: seq.id,
        label: term
          ? `${strings.setup.yearStep.termPrefix} ${term.order}, ${strings.setup.yearStep.sequencePrefix} ${seq.order}`
          : `${strings.setup.yearStep.sequencePrefix} ${seq.order}`,
      });
    }
    const sortedTerms = [...activeYear.terms].sort((a, b) => a.order - b.order);
    for (const term of sortedTerms) {
      opts.push({
        key: `term:${term.id}`,
        type: 'term',
        id: term.id,
        label: `${strings.setup.yearStep.termPrefix} ${term.order}`,
      });
    }
    opts.push({
      key: `annual:${activeYear.id}`,
      type: 'annual',
      id: activeYear.id,
      label: `${strings.csv.exports.periodTypes.annual} (${activeYear.label})`,
    });
    return opts;
  }, [activeYear]);

  useEffect(() => {
    if (workspace.classes.length > 0 && !selectedClassId) {
      setSelectedClassId(workspace.classes[0]!.id);
    }
  }, [workspace.classes, selectedClassId]);

  useEffect(() => {
    if (periodOptions.length > 0 && !selectedPeriodKey) {
      setSelectedPeriodKey(periodOptions[0]!.key);
    }
  }, [periodOptions, selectedPeriodKey]);

  const selectedClass = workspace.classes.find((c) => c.id === selectedClassId) ?? null;
  const selectedPeriod = periodOptions.find((p) => p.key === selectedPeriodKey) ?? null;

  // Latest active (non-superseded) card per student in selected class & period
  const classStudentIds = useMemo(() => {
    if (!selectedClass) return new Set<string>();
    return new Set(
      workspace.students
        .filter((s) => s.classId === selectedClass.id)
        .map((s) => s.id)
    );
  }, [selectedClass, workspace.students]);

  const currentPeriodCards = useMemo<ReportCardDoc[]>(() => {
    if (!selectedPeriod || classStudentIds.size === 0) return [];
    const byStudent = new Map<string, ReportCardDoc>();
    for (const card of ops.reportCards) {
      if (
        card.status === 'superseded' ||
        card.period.type !== selectedPeriod.type ||
        card.period.id !== selectedPeriod.id ||
        !classStudentIds.has(card.studentId)
      ) {
        continue;
      }
      const existing = byStudent.get(card.studentId);
      // Prefer highest version, and if same student has draft + published, prefer newer version (the draft)
      if (!existing || card.version > existing.version) {
        byStudent.set(card.studentId, card);
      }
    }

    return Array.from(byStudent.values()).sort((a, b) => {
      const rankA = a.snapshot.rank ?? Number.MAX_SAFE_INTEGER;
      const rankB = b.snapshot.rank ?? Number.MAX_SAFE_INTEGER;
      if (rankA !== rankB) return rankA - rankB;
      return a.snapshot.studentName.localeCompare(b.snapshot.studentName);
    });
  }, [ops.reportCards, selectedPeriod, classStudentIds]);

  // Keep selected card IDs in sync only when the set of visible card IDs changes
  const currentPeriodCardIdsKey = useMemo(
    () => currentPeriodCards.map((c) => c.id).join(','),
    [currentPeriodCards]
  );

  useEffect(() => {
    setSelectedCardIds(
      new Set(currentPeriodCardIdsKey ? currentPeriodCardIdsKey.split(',') : [])
    );
  }, [currentPeriodCardIdsKey]);

  const previewCard = useMemo(
    () => (previewCardId ? ops.reportCards.find((c) => c.id === previewCardId) ?? null : null),
    [previewCardId, ops.reportCards]
  );

  useEffect(() => {
    if (previewCard) {
      setTeacherCommentDraft(previewCard.snapshot.teacherComment ?? '');
      setPrincipalCommentDraft(previewCard.snapshot.principalComment ?? '');
    }
  }, [previewCard]);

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

  const selectedCards = useMemo(
    () => currentPeriodCards.filter((c) => selectedCardIds.has(c.id)),
    [currentPeriodCards, selectedCardIds]
  );
  const selectedDraftCards = useMemo(
    () => selectedCards.filter((c) => c.status === 'draft'),
    [selectedCards]
  );

  const handleGenerate = async () => {
    if (!activeSchool || !workspace.school || !selectedClass || !activeYear || !selectedPeriod || !actor) {
      return;
    }
    setGenerating(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const relevantCSIds = new Set(
        workspace.classSubjects
          .filter((cs) => cs.classId === selectedClass.id && cs.yearId === activeYear.id)
          .map((cs) => cs.id)
      );
      const relevantAssessments = workspace.assessments.filter((a) =>
        relevantCSIds.has(a.classSubjectId)
      );
      const marksMap = await loadMarksForAssessments(
        activeSchool.schoolId,
        relevantAssessments.map((a) => a.id)
      );

      const existingComments = new Map<
        string,
        { teacherComment?: string; principalComment?: string }
      >();
      for (const card of currentPeriodCards) {
        existingComments.set(card.studentId, {
          teacherComment: card.snapshot.teacherComment,
          principalComment: card.snapshot.principalComment,
        });
      }

      const generated = buildClassReportSnapshots({
        schoolName: workspace.school.name,
        classDoc: selectedClass,
        academicYear: activeYear,
        periodType: selectedPeriod.type,
        periodId: selectedPeriod.id,
        students: workspace.students,
        subjects: workspace.subjects,
        classSubjects: workspace.classSubjects,
        assessments: relevantAssessments,
        marksByAssessmentId: marksMap,
        countedTypes: workspace.school.settings.countedTypes,
        showRank: workspace.school.settings.showRank,
        existingCommentsByStudent: existingComments,
      });

      await generateDraftReportCards({
        schoolId: activeSchool.schoolId,
        period: { type: selectedPeriod.type, id: selectedPeriod.id },
        generated,
        existingCards: ops.reportCards,
        actor,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setGenerating(false);
    }
  };

  const handlePublishSelected = async () => {
    if (!activeSchool || !actor || selectedDraftCards.length === 0) return;
    setPublishing(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await publishReportCards({
        schoolId: activeSchool.schoolId,
        draftCards: selectedDraftCards,
        allCards: ops.reportCards,
        actor,
      });
      setShowPublishModal(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setPublishing(false);
    }
  };

  const handleSaveComments = async () => {
    if (!activeSchool || !actor || !previewCard || previewCard.status !== 'draft') return;
    setSavingComments(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await updateDraftReportCardComments(
        activeSchool.schoolId,
        previewCard,
        teacherCommentDraft,
        principalCommentDraft,
        actor
      );
      setNotice(strings.reportCards.preview.commentsSaved);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setSavingComments(false);
    }
  };

  const handleDownloadPdf = async (cardsToDownload: readonly ReportCardDoc[], nameHint: string) => {
    if (cardsToDownload.length === 0) return;
    setBuildingPdf(true);
    setErrorMsg(null);
    try {
      const slug = nameHint.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      await downloadReportCardsPdf(cardsToDownload, `report_cards_${slug}.pdf`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setBuildingPdf(false);
    }
  };

  const toggleAllSelected = () => {
    if (selectedCardIds.size === currentPeriodCards.length) {
      setSelectedCardIds(new Set());
    } else {
      setSelectedCardIds(new Set(currentPeriodCards.map((c) => c.id)));
    }
  };

  const toggleOneSelected = (cardId: string) => {
    setSelectedCardIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  if (schoolsLoading || workspaceLoading || opsLoading) {
    return <LoadingState message={strings.setup.loadingWorkspace} />;
  }

  if (workspaceError || opsError) {
    return (
      <ErrorState
        message={workspaceError ?? opsError ?? undefined}
        onRetry={() => {
          retryWorkspace();
          retryOps();
        }}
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

  // A4 REPORT CARD PREVIEW SCREEN matching A13 • Report card print preview.png
  if (previewCard) {
    const snap = previewCard.snapshot;
    const isDraft = previewCard.status === 'draft';
    const pubDateText = previewCard.publishedAt
      ? previewCard.publishedAt.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        })
      : '';

    return (
      <div className="flex flex-col gap-space-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm sm:gap-space-md">
          <h1 className="font-heading text-heading-lg sm:text-heading-xl text-text">
            {strings.reportCards.preview.heading}
          </h1>
          <div className="flex flex-wrap items-center gap-space-sm w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setPreviewCardId(null);
                setNotice(null);
              }}
              className="flex-1 sm:flex-none min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft inline-flex items-center justify-center gap-space-xs text-label-lg"
            >
              <ArrowLeft className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <span>{strings.reportCards.preview.backToList}</span>
            </button>
            <button
              type="button"
              disabled={buildingPdf}
              onClick={() => void handleDownloadPdf([previewCard], snap.studentName)}
              className="flex-1 sm:flex-none min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled inline-flex items-center justify-center gap-space-xs text-label-lg"
            >
              <Download className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <span>
                {buildingPdf
                  ? strings.reportCards.downloadingPdf
                  : strings.reportCards.downloadPdfButton}
              </span>
            </button>
          </div>
        </div>

        {errorMsg ? (
          <div
            role="alert"
            className="bg-error-soft text-on-error-soft rounded-control p-space-md flex items-center gap-space-sm"
          >
            <AlertCircle className="w-space-md h-space-md shrink-0" aria-hidden="true" />
            <p className="text-body-md">{errorMsg}</p>
          </div>
        ) : null}

        {notice ? (
          <div
            role="status"
            className="bg-success-soft text-on-success-soft rounded-control p-space-md flex items-center gap-space-sm"
          >
            <CheckCircle2 className="w-space-md h-space-md shrink-0" aria-hidden="true" />
            <p className="text-body-md">{notice}</p>
          </div>
        ) : null}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
          {/* Printable A4 Sheet Preview */}
          <article className="lg:col-span-8 bg-surface border border-border rounded-card p-space-md sm:p-space-xl flex flex-col gap-space-md sm:gap-space-lg min-w-0">
            <div className="flex flex-col gap-space-xs">
              <h2 className="font-heading text-heading-md text-text uppercase">
                {snap.schoolName}
              </h2>
              <p className="font-heading text-heading-lg text-primary">
                {strings.reportCards.pdfTitle}
              </p>
            </div>

            <div className="bg-background border border-border rounded-control p-space-md flex flex-col gap-space-xs">
              <p className="font-heading text-heading-md text-text">{snap.studentName}</p>
              <p className="text-body-md text-text-muted">
                {snap.className} · {snap.periodLabel}
              </p>
              <p className="text-label-md text-text-muted tabular-nums">
                {strings.reportCards.academicYearPrefix} {snap.academicYearLabel}
                {snap.matricule ? ` · ${snap.matricule}` : ''}
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-primary">
                    <th scope="col" className="py-space-sm pr-space-sm text-label-md text-text-muted">
                      {strings.reportCards.columns.subject}
                    </th>
                    <th scope="col" className="py-space-sm px-space-sm text-label-md text-text-muted text-right">
                      {strings.reportCards.columns.mark}
                    </th>
                    <th scope="col" className="py-space-sm px-space-sm text-label-md text-text-muted text-right">
                      {strings.reportCards.columns.coefficient}
                    </th>
                    <th scope="col" className="py-space-sm px-space-sm text-label-md text-text-muted text-right">
                      {strings.reportCards.columns.weighted}
                    </th>
                    <th scope="col" className="py-space-sm pl-space-sm text-label-md text-text-muted">
                      {strings.reportCards.columns.remark}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {snap.subjects.map((sub) => (
                    <tr key={sub.subjectId}>
                      <td className="py-space-sm pr-space-sm text-body-medium text-text">
                        {sub.subjectName}
                      </td>
                      <td className="py-space-sm px-space-sm text-body-md text-text text-right tabular-nums">
                        {formatMark(sub.mark)}
                      </td>
                      <td className="py-space-sm px-space-sm text-body-md text-text text-right tabular-nums">
                        {sub.coefficient}
                      </td>
                      <td className="py-space-sm px-space-sm text-body-md text-text text-right tabular-nums">
                        {formatMark(sub.weighted)}
                      </td>
                      <td className="py-space-sm pl-space-sm text-body-md text-text-muted">
                        {sub.remark ?? DISPLAY_DASH}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Summary box matching A13 */}
            <div className="bg-background border border-border rounded-control p-space-md grid grid-cols-1 sm:grid-cols-3 gap-space-md">
              <div className="flex flex-col gap-space-xs">
                <span className="text-label-md text-text-muted">
                  {strings.reportCards.columns.average}
                </span>
                <span className="font-heading text-heading-lg text-text tabular-nums">
                  {formatMark(snap.average)}
                </span>
              </div>

              {snap.showRank ? (
                <div className="flex flex-col gap-space-xs">
                  <span className="text-label-md text-text-muted">
                    {strings.reportCards.classRankLabel}
                  </span>
                  <span className="font-heading text-heading-sm text-text tabular-nums">
                    {snap.rank !== null
                      ? `${snap.rank} ${strings.reportCards.ofWord} ${snap.classSize}`
                      : DISPLAY_DASH}
                  </span>
                </div>
              ) : null}

              <div className="flex flex-col gap-space-xs">
                <span className="text-label-md text-text-muted">
                  {strings.reportCards.classAverageLabel}
                </span>
                <span className="font-heading text-heading-sm text-text tabular-nums">
                  {formatMark(snap.classAverage)}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-space-xs">
              <p className="font-heading text-heading-sm text-text">
                {strings.reportCards.overallRemarkLabel}: {snap.remark ?? DISPLAY_DASH}
              </p>
              {snap.teacherComment ? (
                <p className="text-body-md text-text">
                  <strong>{strings.reportCards.teacherCommentLabel}:</strong> {snap.teacherComment}
                </p>
              ) : null}
              {snap.principalComment ? (
                <p className="text-body-md text-text">
                  <strong>{strings.reportCards.principalCommentLabel}:</strong>{' '}
                  {snap.principalComment}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-lg sm:gap-space-xl pt-space-lg">
              <div className="flex flex-col gap-space-xs">
                <div className="border-b border-text h-space-lg" />
                <span className="text-label-md text-text-muted">
                  {strings.reportCards.classTeacherSignature}
                </span>
              </div>
              <div className="flex flex-col gap-space-xs">
                <div className="border-b border-text h-space-lg" />
                <span className="text-label-md text-text-muted">
                  {strings.reportCards.principalSignature}
                </span>
              </div>
            </div>

            <p className="text-label-md text-text-muted pt-space-sm border-t border-border tabular-nums">
              {strings.reportCards.versionPrefix} {previewCard.version}
              {pubDateText
                ? ` · ${strings.reportCards.publishedOnLabel} ${pubDateText}`
                : ` · ${strings.reportCards.statuses[previewCard.status]}`}
            </p>
          </article>

          {/* Right Side Panel: Metadata + Editable Comments (when Draft) */}
          <aside className="lg:col-span-4 flex flex-col gap-space-md">
            <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-md">
              <div className="flex items-center justify-between gap-space-sm">
                <h3 className="font-heading text-heading-sm text-text">
                  {isDraft
                    ? strings.reportCards.preview.draftSideTitle
                    : strings.reportCards.preview.readyToShareTitle}
                </h3>
                <StatusChip
                  label={strings.reportCards.statuses[previewCard.status]}
                  tone={isDraft ? 'muted' : 'success'}
                />
              </div>

              <p className="text-body-md text-text-muted">
                {isDraft
                  ? strings.reportCards.preview.draftSideBody
                  : strings.reportCards.preview.publishedSideBody}
              </p>

              <dl className="flex flex-col gap-space-xs text-label-md text-text-muted tabular-nums">
                <div>{strings.reportCards.preview.formatLabel}</div>
                <div>
                  {strings.reportCards.versionPrefix} {previewCard.version}
                </div>
                {pubDateText ? (
                  <div>
                    {strings.reportCards.publishedOnLabel} {pubDateText}
                  </div>
                ) : null}
              </dl>

              <p className="text-label-md text-text-muted">
                {strings.reportCards.preview.immutableNote}
              </p>
            </section>

            {isDraft && canWrite ? (
              <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-md">
                <h3 className="font-heading text-heading-sm text-text">
                  {strings.reportCards.preview.commentsHeading}
                </h3>

                <div className="flex flex-col gap-space-xs">
                  <label htmlFor="rc-teacher-comment" className="text-label-md text-text-muted">
                    {strings.reportCards.teacherCommentLabel}
                  </label>
                  <textarea
                    id="rc-teacher-comment"
                    rows={3}
                    value={teacherCommentDraft}
                    onChange={(e) => setTeacherCommentDraft(e.target.value)}
                    placeholder={strings.reportCards.teacherCommentPlaceholder}
                    className="p-space-sm rounded-control bg-background border border-border text-body-md text-text"
                  />
                </div>

                <div className="flex flex-col gap-space-xs">
                  <label htmlFor="rc-principal-comment" className="text-label-md text-text-muted">
                    {strings.reportCards.principalCommentLabel}
                  </label>
                  <textarea
                    id="rc-principal-comment"
                    rows={3}
                    value={principalCommentDraft}
                    onChange={(e) => setPrincipalCommentDraft(e.target.value)}
                    placeholder={strings.reportCards.principalCommentPlaceholder}
                    className="p-space-sm rounded-control bg-background border border-border text-body-md text-text"
                  />
                </div>

                <button
                  type="button"
                  disabled={savingComments}
                  onClick={() => void handleSaveComments()}
                  className="min-h-touch px-space-md py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled text-label-lg"
                >
                  {savingComments
                    ? strings.common.saving
                    : strings.reportCards.preview.saveCommentsButton}
                </button>
              </section>
            ) : null}
          </aside>
        </div>
      </div>
    );
  }

  const hasGeneratedCards = currentPeriodCards.length > 0;
  const hasPublishedPeriodCards = currentPeriodCards.some((c) => c.status === 'published');

  return (
    <div className="flex flex-col gap-space-lg">
      <PageHeader
        icon={FileText}
        title={strings.reportCards.title}
        subtitle={strings.reportCards.subtitle}
      />

      {activeYear && workspace.classes.length > 0 ? (
        <FlowSteps
          ariaLabel={strings.flows.reportCardsAria}
          steps={[
            {
              number: 1,
              title: strings.flows.reportCards[0].title,
              description: strings.flows.reportCards[0].description,
              status: selectedClassId ? 'done' : 'current',
            },
            {
              number: 2,
              title: strings.flows.reportCards[1].title,
              description: strings.flows.reportCards[1].description,
              status: hasGeneratedCards ? 'done' : selectedClassId ? 'current' : 'upcoming',
            },
            {
              number: 3,
              title: strings.flows.reportCards[2].title,
              description: strings.flows.reportCards[2].description,
              status: hasPublishedPeriodCards
                ? 'done'
                : hasGeneratedCards
                  ? 'current'
                  : 'upcoming',
            },
          ]}
        />
      ) : null}

      {!activeYear || workspace.classes.length === 0 ? (
        <EmptyState
          title={strings.reportCards.noClassOrYear}
          description={strings.dashboard.marksByClassEmptyDescription}
          actionLabel={strings.shell.openSetupWizard}
          onAction={() => navigate('/setup')}
        />
      ) : (
        <>
          {/* Top selectors + Generate */}
          <div className="bg-surface border border-border rounded-card p-space-md shadow-sm grid grid-cols-1 sm:flex sm:flex-wrap sm:items-end gap-space-sm sm:gap-space-md">
            <div className="flex flex-col gap-space-xs">
              <label htmlFor="rc-class" className="text-label-md text-text-muted">
                {strings.reportCards.classLabel}
              </label>
              <select
                id="rc-class"
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="w-full sm:w-auto min-h-touch px-space-md py-space-xs rounded-control bg-background border border-border text-body-md text-text"
              >
                {workspace.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-space-xs">
              <label htmlFor="rc-period" className="text-label-md text-text-muted">
                {strings.reportCards.periodLabel}
              </label>
              <select
                id="rc-period"
                value={selectedPeriodKey}
                onChange={(e) => setSelectedPeriodKey(e.target.value)}
                className="w-full sm:w-auto min-h-touch px-space-md py-space-xs rounded-control bg-background border border-border text-body-md text-text"
              >
                {periodOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={!canWrite || generating}
              onClick={() => void handleGenerate()}
              className="w-full sm:w-auto min-h-touch px-space-lg py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft disabled:text-text-muted inline-flex items-center justify-center gap-space-xs text-label-lg"
            >
              <Sparkles className="w-space-md h-space-md" aria-hidden="true" />
              <span>
                {generating ? strings.reportCards.generating : strings.reportCards.generateButton}
              </span>
            </button>
          </div>

          {errorMsg ? (
            <div
              role="alert"
              className="bg-error-soft text-on-error-soft rounded-control p-space-md flex items-center gap-space-sm"
            >
              <AlertCircle className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <p className="text-body-md">{errorMsg}</p>
            </div>
          ) : null}

          {currentPeriodCards.length === 0 ? (
            <EmptyState
              title={strings.reportCards.emptyTitle}
              description={strings.reportCards.emptyDescription}
              actionLabel={canWrite ? strings.reportCards.generateButton : undefined}
              onAction={canWrite ? () => void handleGenerate() : undefined}
            />
          ) : (
            <>
              {/* Toolbar matching A12 */}
              <div className="flex flex-wrap items-center justify-between gap-space-md">
                <p className="text-label-lg text-text tabular-nums">
                  {currentPeriodCards.length} {strings.reportCards.cardsCountSuffix} ·{' '}
                  {selectedCards.length} {strings.reportCards.selectedSuffix}
                </p>

                <div className="flex flex-wrap items-center gap-space-sm w-full sm:w-auto">
                  <button
                    type="button"
                    disabled={selectedCards.length === 0}
                    onClick={() => setPreviewCardId(selectedCards[0]!.id)}
                    className="flex-1 sm:flex-none min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft disabled:text-text-muted inline-flex items-center justify-center gap-space-xs text-label-lg"
                  >
                    <Eye className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                    <span>{strings.reportCards.previewButton}</span>
                  </button>

                  <button
                    type="button"
                    disabled={selectedCards.length === 0 || buildingPdf}
                    onClick={() =>
                      void handleDownloadPdf(
                        selectedCards,
                        `${selectedClass?.name ?? 'class'}_${selectedPeriod?.label ?? 'period'}`
                      )
                    }
                    className="flex-1 sm:flex-none min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft disabled:text-text-muted inline-flex items-center justify-center gap-space-xs text-label-lg"
                  >
                    <Download className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                    <span>
                      {buildingPdf
                        ? strings.reportCards.downloadingPdf
                        : strings.reportCards.downloadPdfButton}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!canWrite || selectedDraftCards.length === 0}
                    onClick={() => setShowPublishModal(true)}
                    className="w-full sm:w-auto min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled inline-flex items-center justify-center gap-space-xs text-label-lg"
                  >
                    <FileText className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                    <span>{strings.reportCards.approvePublishButton}</span>
                  </button>
                </div>
              </div>

              {/* Results table matching A12 (with Section 7 Remarks!) */}
              <div className="bg-surface border border-border rounded-card overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-background border-b border-border">
                      <th scope="col" className="px-space-md py-space-sm">
                        <input
                          type="checkbox"
                          aria-label={strings.reportCards.columns.select}
                          checked={
                            currentPeriodCards.length > 0 &&
                            selectedCardIds.size === currentPeriodCards.length
                          }
                          onChange={toggleAllSelected}
                          className="w-space-md h-space-md rounded-sm border-border text-primary"
                        />
                      </th>
                      <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                        {strings.reportCards.columns.rank}
                      </th>
                      <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                        {strings.reportCards.columns.student}
                      </th>
                      <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                        {strings.reportCards.columns.average}
                      </th>
                      <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                        {strings.reportCards.columns.remark}
                      </th>
                      <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                        {strings.reportCards.columns.version}
                      </th>
                      <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                        {strings.reportCards.columns.status}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {currentPeriodCards.map((card) => (
                      <tr
                        key={card.id}
                        onClick={() => setPreviewCardId(card.id)}
                        className="hover:bg-background cursor-pointer transition-colors duration-state-change"
                      >
                        <td
                          className="px-space-md py-space-md"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            aria-label={`${strings.reportCards.columns.select} ${card.snapshot.studentName}`}
                            checked={selectedCardIds.has(card.id)}
                            onChange={() => toggleOneSelected(card.id)}
                            className="w-space-md h-space-md rounded-sm border-border text-primary"
                          />
                        </td>
                        <td className="px-space-md py-space-md text-body-md text-text tabular-nums whitespace-nowrap">
                          {card.snapshot.showRank && card.snapshot.rank !== null
                            ? card.snapshot.rank
                            : DISPLAY_DASH}
                        </td>
                        <td className="px-space-md py-space-md text-body-medium text-text whitespace-nowrap">
                          {card.snapshot.studentName}
                        </td>
                        <td className="px-space-md py-space-md font-heading text-heading-sm text-text tabular-nums whitespace-nowrap">
                          {formatMark(card.snapshot.average)}
                        </td>
                        <td className="px-space-md py-space-md text-body-md text-text whitespace-nowrap">
                          {card.snapshot.remark ?? DISPLAY_DASH}
                        </td>
                        <td className="px-space-md py-space-md text-label-md text-text-muted tabular-nums whitespace-nowrap">
                          v{card.version}
                        </td>
                        <td className="px-space-md py-space-md whitespace-nowrap">
                          <StatusChip
                            label={strings.reportCards.statuses[card.status]}
                            tone={card.status === 'published' ? 'success' : 'outline'}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {/* PUBLISH CONFIRMATION MODAL matching A12 • Publish confirmation.png */}
      {showPublishModal ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={strings.reportCards.approvePublishButton}
          className="fixed inset-0 z-50 flex items-center justify-center bg-text/30 p-space-md"
          onClick={() => setShowPublishModal(false)}
        >
          <div
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col gap-space-xs">
              <h2 className="font-heading text-heading-lg text-text">
                {strings.reportCards.publishModal.titlePrefix} {selectedDraftCards.length}{' '}
                {strings.reportCards.publishModal.titleSuffix}
              </h2>
              <p className="text-label-md text-text-muted">
                {selectedClass?.name} · {selectedPeriod?.label}
              </p>
            </div>

            <p className="text-body-md text-text">{strings.reportCards.publishModal.body}</p>

            <div className="bg-background border border-border rounded-control p-space-md flex flex-col gap-space-xs">
              <p className="text-label-lg text-text tabular-nums">
                {selectedDraftCards.length} {strings.reportCards.cardsCountSuffix}{' '}
                {strings.reportCards.selectedSuffix}
              </p>
              <p className="text-label-md text-text-muted">
                {strings.reportCards.publishModal.selectedHint}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-space-sm pt-space-sm">
              <button
                type="button"
                onClick={() => setShowPublishModal(false)}
                className="min-h-touch px-space-lg py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-lg"
              >
                {strings.common.cancel}
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={() => void handlePublishSelected()}
                className="min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled text-label-lg"
              >
                {publishing
                  ? strings.reportCards.publishModal.publishing
                  : strings.reportCards.publishModal.confirmButton}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
