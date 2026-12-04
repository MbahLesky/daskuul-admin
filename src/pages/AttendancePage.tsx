import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ClipboardCheck, Download, Edit3, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { FlowSteps } from '../components/FlowSteps';
import { PageHeader } from '../components/PageHeader';
import { StatusChip, type ChipTone } from '../components/StatusChip';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusState';
import { useAuth } from '../context/AuthContext';
import { useSchools } from '../context/SchoolContext';
import { downloadCsvFile, exportAttendanceCsv } from '../csv';
import {
  saveAttendanceEdits,
  subscribeAttendanceRecords,
} from '../firebase/adminOps';
import type { AuditActor } from '../firebase/batch';
import { loadAttendanceForExport } from '../firebase/schoolData';
import { useSchoolOps } from '../hooks/useSchoolOps';
import { useSchoolWorkspace } from '../hooks/useSchoolWorkspace';
import { strings } from '../strings/en';
import type {
  AttendanceRecordDoc,
  AttendanceSessionDoc,
  AttendanceStatus,
} from '../types/models';

const ATTENDANCE_STATUSES: readonly AttendanceStatus[] = [
  'present',
  'absent',
  'late',
  'excused',
];

function recordTone(status: AttendanceStatus): ChipTone {
  switch (status) {
    case 'present':
      return 'success';
    case 'absent':
      return 'error';
    case 'late':
      return 'warning';
    case 'excused':
      return 'muted';
  }
}

export function AttendancePage() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { activeSchool, loading: schoolsLoading } = useSchools();
  const {
    data: workspace,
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

  const [classFilter, setClassFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [activeSession, setActiveSession] = useState<AttendanceSessionDoc | null>(null);
  const [sessionRecords, setSessionRecords] = useState<AttendanceRecordDoc[]>([]);
  const [editing, setEditing] = useState(false);
  const [draftStatuses, setDraftStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [editReason, setEditReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const schoolId = activeSchool?.schoolId ?? null;
  const activeSessionId = activeSession?.id ?? null;

  useEffect(() => {
    if (!schoolId || !activeSessionId) {
      setSessionRecords([]);
      return;
    }
    return subscribeAttendanceRecords(
      schoolId,
      activeSessionId,
      (records) => {
        setSessionRecords(records);
      },
      (err) => {
        setErrorMsg(err.message);
      }
    );
  }, [schoolId, activeSessionId]);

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

  const filteredSessions = useMemo(() => {
    return ops.attendanceSessions.filter((s) => {
      if (classFilter && s.classId !== classFilter) return false;
      if (dateFilter && s.date !== dateFilter) return false;
      return true;
    });
  }, [ops.attendanceSessions, classFilter, dateFilter]);

  const registerStudents = useMemo(() => {
    if (!activeSession) return [];
    return workspace.students
      .filter((s) => s.classId === activeSession.classId && s.status === 'active')
      .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`));
  }, [activeSession, workspace.students]);

  const recordsByStudent = useMemo(
    () => new Map(sessionRecords.map((r) => [r.studentId, r.status])),
    [sessionRecords]
  );

  const startEditing = () => {
    const initial: Record<string, AttendanceStatus> = {};
    for (const st of registerStudents) {
      initial[st.id] = recordsByStudent.get(st.id) ?? 'present';
    }
    setDraftStatuses(initial);
    setEditReason('');
    setErrorMsg(null);
    setNotice(null);
    setEditing(true);
  };

  const handleSaveEdits = async () => {
    if (!activeSchool || !actor || !activeSession) return;
    if (!editReason.trim()) {
      setErrorMsg(strings.attendance.reasonRequiredError);
      return;
    }

    const edits = registerStudents
      .map((st) => {
        const prev = recordsByStudent.get(st.id) ?? 'present';
        const next = draftStatuses[st.id] ?? prev;
        return { studentId: st.id, previousStatus: prev, nextStatus: next };
      })
      .filter((e) => e.previousStatus !== e.nextStatus);

    if (edits.length === 0) {
      setEditing(false);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      await saveAttendanceEdits({
        schoolId: activeSchool.schoolId,
        session: activeSession,
        edits,
        reason: editReason,
        actor,
      });
      setEditing(false);
      setEditReason('');
      setNotice(strings.attendance.savedNotice);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = async () => {
    if (!activeSchool) return;
    setErrorMsg(null);
    try {
      const { sessions, recordsBySessionId } = await loadAttendanceForExport(
        activeSchool.schoolId,
        classFilter || undefined
      );
      const filtered = dateFilter ? sessions.filter((s) => s.date === dateFilter) : sessions;
      const csv = exportAttendanceCsv({
        sessions: filtered,
        recordsBySessionId,
        classes: workspace.classes,
        subjects: workspace.subjects,
        students: workspace.students,
      });
      downloadCsvFile('attendance_export.csv', csv);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : strings.common.genericError);
    }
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

  const summaryCounts = { present: 0, absent: 0, late: 0, excused: 0 };
  if (activeSession) {
    for (const st of registerStudents) {
      const status = editing
        ? (draftStatuses[st.id] ?? recordsByStudent.get(st.id) ?? 'present')
        : (recordsByStudent.get(st.id) ?? 'present');
      summaryCounts[status] += 1;
    }
  }

  return (
    <div className="flex flex-col gap-space-lg">
      <PageHeader
        icon={ClipboardCheck}
        title={strings.attendance.title}
        subtitle={strings.attendance.subtitle}
        actions={
          <button
            type="button"
            disabled={filteredSessions.length === 0}
            onClick={() => void handleExportCsv()}
            className="w-full sm:w-auto min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft disabled:text-text-muted inline-flex items-center justify-center gap-space-xs text-label-lg"
          >
            <Download className="w-space-md h-space-md shrink-0" aria-hidden="true" />
            <span>{strings.attendance.exportCsvButton}</span>
          </button>
        }
      />

      <FlowSteps
        ariaLabel={strings.flows.attendanceAria}
        steps={[
          {
            number: 1,
            title: strings.flows.attendance[0].title,
            description: strings.flows.attendance[0].description,
            status: 'current',
          },
          {
            number: 2,
            title: strings.flows.attendance[1].title,
            description: strings.flows.attendance[1].description,
            status: activeSession ? 'done' : 'upcoming',
          },
          {
            number: 3,
            title: strings.flows.attendance[2].title,
            description: strings.flows.attendance[2].description,
            status: editing ? 'current' : 'upcoming',
          },
        ]}
      />

      {/* Filters */}
      <div className="bg-surface border border-border rounded-card p-space-md shadow-sm grid grid-cols-1 sm:flex sm:flex-wrap sm:items-end gap-space-sm sm:gap-space-md">
        <div className="flex flex-col gap-space-xs">
          <label htmlFor="att-class-filter" className="text-label-md text-text-muted">
            {strings.attendance.classFilterLabel}
          </label>
          <select
            id="att-class-filter"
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
          <label htmlFor="att-date-filter" className="text-label-md text-text-muted">
            {strings.attendance.dateFilterLabel}
          </label>
          <div className="flex items-center gap-space-xs">
            <input
              id="att-date-filter"
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="flex-1 sm:flex-none w-full sm:w-auto min-h-touch px-space-md py-space-xs rounded-control bg-background border border-border text-body-md text-text tabular-nums"
            />
            {dateFilter ? (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="min-h-touch px-space-sm py-space-xs rounded-control bg-surface border border-border text-label-md text-primary hover:bg-primary-soft shrink-0"
              >
                {strings.attendance.allDatesButton}
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {filteredSessions.length === 0 ? (
        <EmptyState
          title={strings.attendance.emptyTitle}
          description={strings.attendance.emptyDescription}
        />
      ) : (
        <div className="bg-surface border border-border rounded-card overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-background border-b border-border">
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.attendance.sessionsColumns.date}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.attendance.sessionsColumns.className}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.attendance.sessionsColumns.subject}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.attendance.sessionsColumns.topic}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.attendance.sessionsColumns.status}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.attendance.sessionsColumns.action}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredSessions.map((session) => (
                <tr key={session.id}>
                  <td className="px-space-md py-space-md text-body-md text-text tabular-nums whitespace-nowrap">
                    {session.date}
                  </td>
                  <td className="px-space-md py-space-md text-body-medium text-text whitespace-nowrap">
                    {classesById.get(session.classId)?.name ?? session.classId}
                  </td>
                  <td className="px-space-md py-space-md text-body-md text-text whitespace-nowrap">
                    {session.subjectId
                      ? subjectsById.get(session.subjectId)?.name ?? session.subjectId
                      : strings.attendance.dailyRollCall}
                  </td>
                  <td className="px-space-md py-space-md text-body-md text-text-muted">
                    {session.topic ?? strings.common.dash}
                  </td>
                  <td className="px-space-md py-space-md whitespace-nowrap">
                    <StatusChip
                      label={strings.attendance.sessionStatuses[session.status]}
                      tone={session.status === 'submitted' ? 'primary' : 'warning'}
                    />
                  </td>
                  <td className="px-space-md py-space-md whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSession(session);
                        setEditing(false);
                        setNotice(null);
                        setErrorMsg(null);
                      }}
                      className="text-label-lg text-primary hover:underline"
                    >
                      {strings.attendance.openRegister}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* REGISTER DRAWER WITH AUDITED EDIT */}
      {activeSession ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={strings.attendance.registerTitle}
          className="fixed inset-0 z-50 flex justify-end bg-text/30"
          onClick={() => setActiveSession(null)}
        >
          <div
            className="w-full sm:max-w-lg h-full bg-surface border-l border-border p-space-md sm:p-space-lg overflow-y-auto flex flex-col gap-space-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-space-md">
              <div className="flex flex-col gap-space-xs">
                <h2 className="font-heading text-heading-md text-text">
                  {strings.attendance.registerTitle}
                </h2>
                <p className="text-label-md text-text-muted tabular-nums">
                  {classesById.get(activeSession.classId)?.name} · {activeSession.date}
                  {activeSession.subjectId
                    ? ` · ${subjectsById.get(activeSession.subjectId)?.name ?? ''}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSession(null)}
                className="min-h-touch px-space-sm text-label-lg text-primary hover:underline inline-flex items-center gap-space-xs"
              >
                <X className="w-space-md h-space-md" aria-hidden="true" />
                <span>{strings.common.close}</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-space-xs">
              {ATTENDANCE_STATUSES.map((st) => (
                <StatusChip
                  key={st}
                  label={`${strings.attendance.recordStatuses[st]} ${summaryCounts[st]}`}
                  tone={recordTone(st)}
                />
              ))}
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

            {!editing && canWrite ? (
              <div>
                <button
                  type="button"
                  onClick={startEditing}
                  className="min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft inline-flex items-center gap-space-xs text-label-lg"
                >
                  <Edit3 className="w-space-md h-space-md" aria-hidden="true" />
                  <span>{strings.attendance.editRegisterButton}</span>
                </button>
              </div>
            ) : null}

            {editing ? (
              <div className="flex flex-col gap-space-xs bg-background border border-border rounded-control p-space-md">
                <label htmlFor="att-edit-reason" className="text-label-lg text-text">
                  {strings.attendance.editReasonLabel}
                </label>
                <input
                  id="att-edit-reason"
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder={strings.attendance.editReasonPlaceholder}
                  className="min-h-touch px-space-sm py-space-xs rounded-control bg-surface border border-border text-body-md text-text"
                />
              </div>
            ) : null}

            <div className="divide-y divide-border border-t border-b border-border">
              {registerStudents.map((st) => {
                const currentStatus = editing
                  ? (draftStatuses[st.id] ?? recordsByStudent.get(st.id) ?? 'present')
                  : (recordsByStudent.get(st.id) ?? 'present');

                return (
                  <div
                    key={st.id}
                    className="py-space-sm flex flex-wrap items-center justify-between gap-space-sm"
                  >
                    <span className="text-body-medium text-text">
                      {st.firstName} {st.lastName}
                    </span>

                    {editing ? (
                      <select
                        aria-label={`${st.firstName} ${st.lastName} status`}
                        value={currentStatus}
                        onChange={(e) =>
                          setDraftStatuses((prev) => ({
                            ...prev,
                            [st.id]: e.target.value as AttendanceStatus,
                          }))
                        }
                        className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                      >
                        {ATTENDANCE_STATUSES.map((opt) => (
                          <option key={opt} value={opt}>
                            {strings.attendance.recordStatuses[opt]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <StatusChip
                        label={strings.attendance.recordStatuses[currentStatus]}
                        tone={recordTone(currentStatus)}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {editing ? (
              <div className="flex flex-wrap items-center justify-end gap-space-sm">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-lg"
                >
                  {strings.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveEdits()}
                  className="min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled text-label-lg"
                >
                  {saving ? strings.common.saving : strings.attendance.saveChangesButton}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
