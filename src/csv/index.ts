export {
  UTF8_BOM,
  downloadCsvFile,
  getColumnValue,
  isValidEmailAddress,
  normalizeHeader,
  normalizeText,
  parseBooleanFlag,
  parseCsvText,
  parseFlexibleDate,
  parseScoreValue,
  serializeCsv,
  type ParsedCsvResult,
  type RawCsvRow,
} from './csvCore';

export {
  CSV_TEMPLATES,
  buildTemplateCsv,
  type CsvColumnSpec,
  type CsvImportKind,
  type CsvTemplateSpec,
} from './templates';

export {
  UNASSIGNED_TEACHER_ID,
  buildErrorReportCsv,
  validateAssignmentsCsv,
  validateMarksCsv,
  validatePromotionsCsv,
  validateStudentsCsv,
  validateTeachersCsv,
  type CsvSchoolContext,
  type PreviewRow,
  type PromotionDecision,
  type ValidatedAssignmentRow,
  type ValidatedMarkRow,
  type ValidatedPromotionRow,
  type ValidatedStudentRow,
  type ValidatedTeacherRow,
  type ValidationSummary,
} from './validators';

export {
  exportAttendanceCsv,
  exportLinkCodesCsv,
  exportResultsCsv,
  exportStudentsCsv,
  exportTeachersCsv,
  type AttendanceExportInput,
  type LinkCodeExportInput,
  type ResultsExportInput,
} from './exporters';
