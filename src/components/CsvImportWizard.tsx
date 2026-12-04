import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import {
  CSV_TEMPLATES,
  buildErrorReportCsv,
  buildTemplateCsv,
  downloadCsvFile,
  parseCsvText,
  validateAssignmentsCsv,
  validateMarksCsv,
  validatePromotionsCsv,
  validateStudentsCsv,
  validateTeachersCsv,
  type CsvImportKind,
  type CsvSchoolContext,
  type PreviewRow,
  type ValidatedAssignmentRow,
  type ValidatedMarkRow,
  type ValidatedPromotionRow,
  type ValidatedStudentRow,
  type ValidatedTeacherRow,
  type ValidationSummary,
} from '../csv';
import type { CsvCommitResult } from '../firebase/schoolData';
import { strings } from '../strings/en';

type WizardStep = 1 | 2 | 3 | 4;
type RowFilter = 'all' | 'valid' | 'problems';

export type AnyValidatedRow =
  | ValidatedStudentRow
  | ValidatedTeacherRow
  | ValidatedAssignmentRow
  | ValidatedMarkRow
  | ValidatedPromotionRow;

export interface CsvImportWizardProps {
  readonly kind: CsvImportKind;
  readonly schoolContext: CsvSchoolContext;
  readonly disabled?: boolean;
  readonly disabledReason?: string;
  readonly onCommit: (
    kind: CsvImportKind,
    validRows: readonly AnyValidatedRow[]
  ) => Promise<CsvCommitResult>;
  readonly onDone?: () => void;
  readonly doneLabel?: string;
}

interface ColumnDef {
  readonly key: string;
  readonly label: string;
  readonly tabular?: boolean;
}

const PREVIEW_COLUMNS: Record<CsvImportKind, readonly ColumnDef[]> = {
  students: [
    { key: 'name', label: strings.csv.step3.columns.name },
    { key: 'className', label: strings.csv.step3.columns.className },
    { key: 'matricule', label: strings.csv.step3.columns.matricule, tabular: true },
    { key: 'dob', label: strings.csv.step3.columns.dob, tabular: true },
  ],
  teachers: [
    { key: 'name', label: strings.csv.step3.columns.name },
    { key: 'email', label: strings.csv.step3.columns.email },
    { key: 'phone', label: strings.csv.step3.columns.phone, tabular: true },
    { key: 'status', label: strings.csv.step3.columns.status },
  ],
  assignments: [
    { key: 'className', label: strings.csv.step3.columns.className },
    { key: 'subjectName', label: strings.csv.step3.columns.subjectName },
    { key: 'teacher', label: strings.csv.step3.columns.teacher },
    { key: 'coefficient', label: strings.csv.step3.columns.coefficient, tabular: true },
  ],
  marks: [
    { key: 'student', label: strings.csv.step3.columns.student },
    { key: 'assessment', label: strings.csv.step3.columns.assessment },
    { key: 'sequence', label: strings.csv.step3.columns.sequence },
    { key: 'score', label: strings.csv.step3.columns.score, tabular: true },
  ],
  promotions: [
    { key: 'student', label: strings.csv.step3.columns.student },
    { key: 'currentClass', label: strings.csv.step3.columns.currentClass },
    { key: 'targetClass', label: strings.csv.step3.columns.targetClass },
    { key: 'decision', label: strings.csv.step3.columns.decision },
  ],
};

function runValidation(
  kind: CsvImportKind,
  rawText: string,
  ctx: CsvSchoolContext,
  defaultMarksReason: string
): {
  readonly summary: ValidationSummary<AnyValidatedRow> | null;
  readonly parseErrors: readonly string[];
} {
  const parsed = parseCsvText(rawText);
  if (parsed.parseErrors.length > 0 && parsed.rows.length === 0) {
    return { summary: null, parseErrors: parsed.parseErrors };
  }
  if (parsed.rows.length === 0) {
    return { summary: null, parseErrors: [strings.csv.step2.emptyFileError] };
  }

  let summary: ValidationSummary<AnyValidatedRow>;
  switch (kind) {
    case 'students':
      summary = validateStudentsCsv(parsed.rows, ctx);
      break;
    case 'teachers':
      summary = validateTeachersCsv(parsed.rows, ctx);
      break;
    case 'assignments':
      summary = validateAssignmentsCsv(parsed.rows, ctx);
      break;
    case 'marks':
      summary = validateMarksCsv(parsed.rows, ctx, defaultMarksReason);
      break;
    case 'promotions':
      summary = validatePromotionsCsv(parsed.rows, ctx);
      break;
  }

  return { summary, parseErrors: parsed.parseErrors };
}

export function CsvImportWizard({
  kind,
  schoolContext,
  disabled = false,
  disabledReason,
  onCommit,
  onDone,
  doneLabel = strings.csv.step4.goToDashboard,
}: CsvImportWizardProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [fileName, setFileName] = useState<string>('');
  const [rawCsvText, setRawCsvText] = useState<string>('');
  const [marksReason, setMarksReason] = useState<string>('');
  const [parseErrors, setParseErrors] = useState<readonly string[]>([]);
  const [filter, setFilter] = useState<RowFilter>('all');
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<{
    readonly importedCount: number;
    readonly skippedCount: number;
    readonly batchCount: number;
    readonly errorRows: readonly PreviewRow<AnyValidatedRow>[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const templateSpec = CSV_TEMPLATES[kind];
  const kindCopy = strings.csv.kinds[kind];

  const validation = useMemo(() => {
    if (!rawCsvText) {
      return { summary: null, parseErrors: [] as readonly string[] };
    }
    return runValidation(kind, rawCsvText, schoolContext, marksReason);
  }, [kind, rawCsvText, schoolContext, marksReason]);

  const summary = validation.summary;

  const filteredRows = useMemo(() => {
    if (!summary) return [];
    if (filter === 'valid') return summary.rows.filter((r) => r.valid);
    if (filter === 'problems') return summary.rows.filter((r) => !r.valid);
    return summary.rows;
  }, [summary, filter]);

  const handleDownloadTemplate = () => {
    downloadCsvFile(templateSpec.filename, buildTemplateCsv(kind));
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setCommitError(null);
    setFileName(file.name);
    try {
      const text = await file.text();
      setRawCsvText(text);
      const checked = runValidation(kind, text, schoolContext, marksReason);
      setParseErrors(checked.parseErrors);
      if (checked.summary) {
        setStep(3);
      }
    } catch {
      setParseErrors([strings.csv.step2.parseErrorTitle]);
    }
  };

  const handleDownloadErrorReport = (rows: readonly PreviewRow<AnyValidatedRow>[]) => {
    const csv = buildErrorReportCsv(kind, rows);
    const baseName = fileName ? fileName.replace(/\.csv$/i, '') : kind;
    downloadCsvFile(`${baseName}_error_report.csv`, csv);
  };

  const handleConfirmImport = async () => {
    if (!summary || summary.validCount === 0 || disabled) return;
    setCommitting(true);
    setCommitError(null);
    try {
      const validRows = summary.rows
        .filter((r): r is PreviewRow<AnyValidatedRow> & { parsed: AnyValidatedRow } =>
          r.valid && r.parsed !== undefined
        )
        .map((r) => r.parsed);

      const res = await onCommit(kind, validRows);
      setCommitResult({
        importedCount: res.importedCount,
        skippedCount: summary.problemCount,
        batchCount: res.batchCount,
        errorRows: summary.rows.filter((r) => !r.valid),
      });
      setStep(4);
    } catch (err) {
      setCommitError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setCommitting(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setFileName('');
    setRawCsvText('');
    setParseErrors([]);
    setCommitError(null);
    setCommitResult(null);
    setFilter('all');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const stepItems: readonly { readonly num: WizardStep; readonly label: string }[] = [
    { num: 1, label: strings.csv.steps.template },
    { num: 2, label: strings.csv.steps.upload },
    { num: 3, label: strings.csv.steps.preview },
    { num: 4, label: strings.csv.steps.result },
  ];

  const headingTitle =
    step === 3
      ? kindCopy.previewTitle
      : step === 4
        ? kindCopy.resultTitle
        : kindCopy.title;

  const headingSubtitle =
    step === 3
      ? strings.csv.step3.subtitle
      : step === 4
        ? strings.csv.step4.subtitle
        : kindCopy.description;

  const previewColumns = PREVIEW_COLUMNS[kind];

  return (
    <div className="flex flex-col gap-space-md">
      <div className="flex flex-col gap-space-xs">
        <h2 className="font-heading text-heading-lg text-text">{headingTitle}</h2>
        <p className="text-body-md text-text-muted">{headingSubtitle}</p>
      </div>

      {disabled && disabledReason ? (
        <div
          role="status"
          className="bg-warning-soft text-on-warning-soft border border-border rounded-card p-space-md flex items-center gap-space-sm"
        >
          <AlertTriangle className="w-space-md h-space-md shrink-0" aria-hidden="true" />
          <p className="text-body-md">{disabledReason}</p>
        </div>
      ) : null}

      {/* 4-Step Horizontal Stepper matching A15 */}
      <nav
        aria-label={strings.csv.stepsNavLabel}
        className="bg-surface border border-border rounded-card p-space-md"
      >
        <ol className="grid grid-cols-2 lg:grid-cols-4 gap-space-md">
          {stepItems.map((item) => {
            const isDone = item.num < step;
            const isActive = item.num === step;
            return (
              <li
                key={item.num}
                aria-current={isActive ? 'step' : undefined}
                className="flex items-center gap-space-sm"
              >
                <span
                  className={`w-space-lg h-space-lg rounded-pill flex items-center justify-center text-label-md tabular-nums shrink-0 ${
                    isDone
                      ? 'bg-success-soft text-on-success-soft'
                      : isActive
                        ? 'bg-primary text-on-primary'
                        : 'bg-muted-surface text-text-muted'
                  }`}
                >
                  {isDone ? (
                    <Check className="w-space-md h-space-md" aria-hidden="true" />
                  ) : (
                    item.num
                  )}
                </span>
                <span
                  className={
                    isActive
                      ? 'text-label-lg text-primary'
                      : isDone
                        ? 'text-label-md text-text'
                        : 'text-label-md text-text-muted'
                  }
                >
                  {item.num}. {item.label}
                </span>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Step 1: Download template */}
      {step === 1 ? (
        <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-lg">
          <div className="flex flex-col gap-space-xs">
            <h3 className="font-heading text-heading-md text-text">{strings.csv.step1.heading}</h3>
            <p className="text-body-md text-text-muted">{strings.csv.step1.help}</p>
          </div>

          <div className="flex flex-col gap-space-sm">
            <h4 className="text-label-lg text-text">{strings.csv.step1.columnsHeading}</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-space-sm">
              {templateSpec.columns.map((col) => (
                <div
                  key={col.key}
                  className="bg-background border border-border rounded-control p-space-sm flex flex-col gap-space-xs"
                >
                  <div className="flex items-center justify-between gap-space-sm">
                    <code className="text-label-md text-text font-semibold">{col.key}</code>
                    <span
                      className={`px-space-sm py-space-xs rounded-pill text-label-md ${
                        col.required
                          ? 'bg-primary-soft text-primary'
                          : 'bg-muted-surface text-text-muted'
                      }`}
                    >
                      {col.required ? strings.common.required : strings.common.optional}
                    </span>
                  </div>
                  <p className="text-label-md text-text-muted">{col.hint}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm sm:gap-space-md pt-space-sm border-t border-border">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="w-full sm:w-auto min-h-touch px-space-lg py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft inline-flex items-center justify-center gap-space-sm text-label-lg transition-colors duration-state-change"
            >
              <Download className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <span>{strings.csv.step1.downloadTemplate}</span>
            </button>

            <button
              type="button"
              onClick={() => setStep(2)}
              className="w-full sm:w-auto min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover inline-flex items-center justify-center gap-space-sm text-label-lg transition-colors duration-state-change"
            >
              <span>{strings.csv.step1.haveFileReady}</span>
            </button>
          </div>
        </section>
      ) : null}

      {/* Step 2: Upload */}
      {step === 2 ? (
        <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-lg">
          <div className="flex flex-col gap-space-xs">
            <h3 className="font-heading text-heading-md text-text">{strings.csv.step2.heading}</h3>
            <p className="text-body-md text-text-muted">{strings.csv.step2.help}</p>
          </div>

          {kind === 'marks' ? (
            <div className="flex flex-col gap-space-xs">
              <label htmlFor="csv-marks-reason" className="text-label-lg text-text">
                {strings.csv.step2.marksReasonLabel}
              </label>
              <input
                id="csv-marks-reason"
                type="text"
                value={marksReason}
                onChange={(e) => setMarksReason(e.target.value)}
                placeholder={strings.csv.step2.marksReasonPlaceholder}
                className="min-h-touch px-space-md py-space-sm rounded-control bg-background border border-border text-body-md text-text focus:border-primary focus:outline-none"
              />
              <p className="text-label-md text-text-muted">{strings.csv.step2.marksReasonHelp}</p>
            </div>
          ) : null}

          <div className="border-2 border-dashed border-border rounded-card bg-background p-space-lg sm:p-space-xl flex flex-col items-center justify-center gap-space-md text-center">
            <div className="w-space-xxl h-space-xxl rounded-pill bg-primary-soft text-primary flex items-center justify-center">
              <FileSpreadsheet className="w-space-lg h-space-lg" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-space-xs">
              <p className="text-body-medium text-text">
                {fileName || strings.csv.step2.dropPrompt}
              </p>
              <p className="text-label-md text-text-muted">{templateSpec.filename}</p>
            </div>

            <input
              ref={fileInputRef}
              id={`csv-upload-${kind}`}
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => void handleFileChange(e)}
              className="sr-only"
            />
            <label
              htmlFor={`csv-upload-${kind}`}
              className="min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover inline-flex items-center gap-space-sm text-label-lg cursor-pointer transition-colors duration-state-change"
            >
              <Upload className="w-space-md h-space-md" aria-hidden="true" />
              <span>
                {fileName ? strings.csv.step2.changeFile : strings.csv.step2.chooseFile}
              </span>
            </label>
          </div>

          {parseErrors.length > 0 ? (
            <div
              role="alert"
              className="bg-error-soft text-on-error-soft rounded-control p-space-md flex flex-col gap-space-xs"
            >
              <div className="flex items-center gap-space-sm">
                <AlertCircle className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                <p className="text-label-lg">{strings.csv.step2.parseErrorTitle}</p>
              </div>
              <ul className="list-disc pl-space-lg text-label-md">
                {parseErrors.map((err, idx) => (
                  <li key={idx}>{err}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm sm:gap-space-md pt-space-sm border-t border-border">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="w-full sm:w-auto min-h-touch px-space-lg py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-lg transition-colors duration-state-change"
            >
              {strings.common.back}
            </button>

            {summary ? (
              <button
                type="button"
                onClick={() => setStep(3)}
                className="w-full sm:w-auto min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover text-label-lg transition-colors duration-state-change"
              >
                {strings.csv.step2.reviewPreview}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Step 3: Preview matching A15 */}
      {step === 3 && summary ? (
        <section className="flex flex-col gap-space-md">
          {kind === 'marks' ? (
            <div className="bg-surface border border-border rounded-card p-space-md flex flex-col gap-space-xs">
              <label htmlFor="csv-marks-reason-preview" className="text-label-lg text-text">
                {strings.csv.step2.marksReasonLabel}
              </label>
              <input
                id="csv-marks-reason-preview"
                type="text"
                value={marksReason}
                onChange={(e) => setMarksReason(e.target.value)}
                placeholder={strings.csv.step2.marksReasonPlaceholder}
                className="min-h-touch px-space-md py-space-sm rounded-control bg-background border border-border text-body-md text-text focus:border-primary focus:outline-none"
              />
            </div>
          ) : null}

          {/* Summary Row matching A15 */}
          <div className="flex flex-wrap items-center justify-between gap-space-md">
            <div className="flex flex-wrap items-center gap-space-md">
              <span className="text-label-lg text-success tabular-nums">
                {summary.validCount} {strings.csv.step3.validRowsLabel}
              </span>
              {summary.problemCount > 0 ? (
                <span className="text-label-lg text-error tabular-nums">
                  {summary.problemCount} {strings.csv.step3.problemRowsLabel}
                </span>
              ) : null}
              <span className="text-label-md text-text-muted tabular-nums">
                {fileName} · {summary.totalRows} {strings.csv.step3.rowsTotalLabel}
              </span>
            </div>

            <div className="flex sm:inline-flex w-full sm:w-auto rounded-control border border-border bg-surface p-space-xs gap-space-xs">
              {(['all', 'valid', 'problems'] as const).map((nextFilter) => {
                const label =
                  nextFilter === 'all'
                    ? strings.csv.step3.filterAll
                    : nextFilter === 'valid'
                      ? strings.csv.step3.filterValid
                      : strings.csv.step3.filterProblems;
                const active = filter === nextFilter;
                return (
                  <button
                    key={nextFilter}
                    type="button"
                    onClick={() => setFilter(nextFilter)}
                    className={`flex-1 sm:flex-none px-space-sm py-space-xs rounded-sm text-label-md transition-colors duration-state-change ${
                      active
                        ? 'bg-primary-soft text-primary'
                        : 'text-text-muted hover:text-text'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {commitError ? (
            <div
              role="alert"
              className="bg-error-soft text-on-error-soft rounded-control p-space-md flex items-center gap-space-sm"
            >
              <AlertCircle className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <p className="text-body-md">{commitError}</p>
            </div>
          ) : null}

          {/* Preview Table */}
          <div className="bg-surface border border-border rounded-card overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-background border-b border-border">
                  <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                    {strings.csv.step3.rowColumn}
                  </th>
                  {previewColumns.map((col) => (
                    <th
                      key={col.key}
                      scope="col"
                      className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap"
                    >
                      {col.label}
                    </th>
                  ))}
                  <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                    {strings.csv.step3.problemColumn}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredRows.map((row) => {
                  const isUpdate =
                    kind === 'assignments' &&
                    row.valid &&
                    (row.parsed as ValidatedAssignmentRow | undefined)?.action === 'update';
                  return (
                    <tr
                      key={row.rowNumber}
                      className={
                        row.valid
                          ? ''
                          : 'bg-error-soft border-l-4 border-error text-on-error-soft'
                      }
                    >
                      <td className="px-space-md py-space-sm text-body-md tabular-nums">
                        {row.rowNumber}
                      </td>
                      {previewColumns.map((col) => (
                        <td
                          key={col.key}
                          className={`px-space-md py-space-sm text-body-md ${
                            col.tabular ? 'tabular-nums' : ''
                          } ${row.valid ? 'text-text' : 'text-on-error-soft'}`}
                        >
                          {row.display[col.key] ?? strings.common.dash}
                        </td>
                      ))}
                      <td className="px-space-md py-space-sm text-label-md">
                        {row.valid ? (
                          <span className="text-text-muted">
                            {isUpdate
                              ? strings.csv.step3.updateExisting
                              : strings.csv.step3.readyToImport}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-space-xs text-error">
                            <AlertCircle className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                            <span>{row.problems.join('; ')}</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Footer actions matching A15 */}
          <div className="flex flex-wrap items-center justify-between gap-space-md pt-space-xs">
            <div className="flex flex-wrap items-center gap-space-md">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-touch px-space-lg py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-lg transition-colors duration-state-change"
              >
                {strings.common.back}
              </button>
              <p className="text-label-md text-text-muted">
                {summary.validCount > 0
                  ? strings.csv.step3.footerHint
                  : strings.csv.step3.noValidRowsHint}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-space-sm w-full sm:w-auto">
              {summary.problemCount > 0 ? (
                <button
                  type="button"
                  onClick={() => handleDownloadErrorReport(summary.rows)}
                  className="w-full sm:w-auto min-h-touch px-space-lg py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft inline-flex items-center justify-center gap-space-sm text-label-lg transition-colors duration-state-change"
                >
                  <Download className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                  <span>{strings.csv.step3.downloadErrorReport}</span>
                </button>
              ) : null}

              <button
                type="button"
                disabled={disabled || committing || summary.validCount === 0}
                onClick={() => void handleConfirmImport()}
                className="w-full sm:w-auto min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled inline-flex items-center justify-center gap-space-sm text-label-lg transition-colors duration-state-change"
              >
                <Upload className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                <span>
                  {committing ? strings.csv.step3.importing : strings.csv.step3.importValidRows}
                </span>
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Step 4: Result matching A15 • Import result.png */}
      {step === 4 && commitResult ? (
        <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-xl flex flex-col gap-space-lg">
          <div className="flex items-center gap-space-sm">
            <CheckCircle2 className="w-space-lg h-space-lg text-success shrink-0" aria-hidden="true" />
            <h3 className="font-heading text-heading-md text-text">
              {strings.csv.step4.cardTitle}
            </h3>
          </div>

          <div className="flex flex-wrap items-start gap-space-xl">
            <div className="flex flex-col gap-space-xs">
              <span className="font-heading text-heading-xl text-success tabular-nums">
                {commitResult.importedCount}
              </span>
              <span className="text-body-md text-text-muted">
                {kindCopy.itemPlural} {strings.csv.step4.importedLabel}
              </span>
            </div>

            <div className="flex flex-col gap-space-xs">
              <span
                className={`font-heading text-heading-xl tabular-nums ${
                  commitResult.skippedCount > 0 ? 'text-error' : 'text-text-muted'
                }`}
              >
                {commitResult.skippedCount}
              </span>
              <span className="text-body-md text-text-muted">
                {strings.csv.step4.skippedLabel}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-space-xs">
            <p className="text-body-md text-text">
              {commitResult.skippedCount > 0
                ? strings.csv.step4.nextWithErrors
                : strings.csv.step4.nextClean}
            </p>
            <p className="text-label-md text-text-muted">{strings.csv.step4.batchesNote}</p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-space-sm pt-space-sm border-t border-border">
            {commitResult.skippedCount > 0 ? (
              <button
                type="button"
                onClick={() => handleDownloadErrorReport(commitResult.errorRows)}
                className="w-full sm:w-auto min-h-touch px-space-lg py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft inline-flex items-center justify-center gap-space-sm text-label-lg transition-colors duration-state-change"
              >
                <Download className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                <span>{strings.csv.step3.downloadErrorReport}</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={handleReset}
              className="w-full sm:w-auto min-h-touch px-space-lg py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-lg transition-colors duration-state-change"
            >
              {strings.csv.step4.importAnother}
            </button>

            {onDone ? (
              <button
                type="button"
                onClick={onDone}
                className="w-full sm:w-auto min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover text-label-lg transition-colors duration-state-change"
              >
                {doneLabel}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
