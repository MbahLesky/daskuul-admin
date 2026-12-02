import { strings } from '../strings/en';
import type { ChipTone } from '../components/StatusChip';

export interface FormattedAuditSummary {
  readonly label: string;
  readonly areaLabel: string;
  readonly areaTone: ChipTone;
}

const ACTION_MAP: Record<string, { labelKey: keyof typeof strings.auditLabels; area: keyof typeof strings.auditLog.categories; tone: ChipTone }> = {
  'reportCards.generate': { labelKey: 'reportCardsGenerate', area: 'reportCards', tone: 'primary' },
  'reportCards.generateDrafts': { labelKey: 'reportCardsGenerate', area: 'reportCards', tone: 'primary' },
  'reportCard.generateDrafts': { labelKey: 'reportCardsGenerate', area: 'reportCards', tone: 'primary' },
  'reportCards.publish': { labelKey: 'reportCardsPublish', area: 'reportCards', tone: 'success' },
  'reportCard.publish': { labelKey: 'reportCardsPublish', area: 'reportCards', tone: 'success' },
  'reportCard.updateComments': { labelKey: 'reportCardComments', area: 'reportCards', tone: 'primary' },
  'assessment.unlock': { labelKey: 'assessmentUnlock', area: 'marks', tone: 'warning' },
  'marks.adminEntry': { labelKey: 'marksAdminEntry', area: 'marks', tone: 'warning' },
  'mark.adminEntry': { labelKey: 'marksAdminEntry', area: 'marks', tone: 'warning' },
  'marks.csvImport': { labelKey: 'marksCsvImport', area: 'marks', tone: 'primary' },
  'attendance.adminEdit': { labelKey: 'attendanceAdminEdit', area: 'attendance', tone: 'warning' },
  'attendance.submit': { labelKey: 'attendanceSubmit', area: 'attendance', tone: 'success' },
  'linkCode.generate': { labelKey: 'linkCodeGenerate', area: 'users', tone: 'primary' },
  'linkCode.revoke': { labelKey: 'linkCodeRevoke', area: 'users', tone: 'error' },
  'guardianLink.revoke': { labelKey: 'guardianLinkRevoke', area: 'users', tone: 'error' },
  'linkRequest.approve': { labelKey: 'linkRequestApprove', area: 'users', tone: 'success' },
  'linkRequest.reject': { labelKey: 'linkRequestReject', area: 'users', tone: 'error' },
  'student.statusChange': { labelKey: 'studentStatusChange', area: 'users', tone: 'muted' },
  'student.linkAccount': { labelKey: 'studentLinkAccount', area: 'users', tone: 'primary' },
  'teacher.linkAccount': { labelKey: 'teacherLinkAccount', area: 'users', tone: 'primary' },
  'students.csvImport': { labelKey: 'studentsCsvImport', area: 'users', tone: 'primary' },
  'teachers.csvImport': { labelKey: 'teachersCsvImport', area: 'users', tone: 'primary' },
  'promotions.csvImport': { labelKey: 'promotionsCsvImport', area: 'users', tone: 'primary' },
  'assignments.csvImport': { labelKey: 'assignmentsCsvImport', area: 'setup', tone: 'primary' },
  'school.settingsUpdate': { labelKey: 'schoolSettingsUpdate', area: 'setup', tone: 'muted' },
  'school.statusChange': { labelKey: 'schoolStatusChange', area: 'setup', tone: 'warning' },
  'school.setupUpdate': { labelKey: 'schoolSetupUpdate', area: 'setup', tone: 'primary' },
  'school.register': { labelKey: 'schoolRegister', area: 'setup', tone: 'success' },
};

export function formatAuditAction(action: string): FormattedAuditSummary {
  const exact = ACTION_MAP[action];
  if (exact) {
    return {
      label: strings.auditLabels[exact.labelKey],
      areaLabel: strings.auditLog.categories[exact.area],
      areaTone: exact.tone,
    };
  }

  const lower = action.toLowerCase();
  if (lower.includes('reportcard')) {
    return {
      label: strings.auditLabels.reportCardsUpdated,
      areaLabel: strings.auditLog.categories.reportCards,
      areaTone: 'primary',
    };
  }
  if (lower.includes('mark') || lower.includes('assessment')) {
    return {
      label: strings.auditLabels.marksUpdated,
      areaLabel: strings.auditLog.categories.marks,
      areaTone: 'warning',
    };
  }
  if (lower.includes('attendance')) {
    return {
      label: strings.auditLabels.attendanceUpdated,
      areaLabel: strings.auditLog.categories.attendance,
      areaTone: 'warning',
    };
  }
  if (lower.includes('link') || lower.includes('guardian') || lower.includes('student') || lower.includes('teacher')) {
    return {
      label: strings.auditLabels.usersUpdated,
      areaLabel: strings.auditLog.categories.users,
      areaTone: 'primary',
    };
  }
  return {
    label: strings.auditLabels.schoolUpdated,
    areaLabel: strings.auditLog.categories.setup,
    areaTone: 'muted',
  };
}
