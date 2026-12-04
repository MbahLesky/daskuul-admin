import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  KeyRound,
  Search,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FlowSteps } from '../components/FlowSteps';
import { PageHeader } from '../components/PageHeader';
import { StatusChip } from '../components/StatusChip';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusState';
import { useAuth } from '../context/AuthContext';
import { useSchools } from '../context/SchoolContext';
import { downloadCsvFile, exportLinkCodesCsv } from '../csv';
import {
  generateLinkCodeForStudent,
  linkAccountToStudent,
  linkAccountToTeacher,
  reviewLinkRequest,
  revokeGuardianLink,
  revokeLinkCode,
  updateStudentStatus,
} from '../firebase/adminOps';
import type { AuditActor } from '../firebase/batch';
import { useSchoolOps } from '../hooks/useSchoolOps';
import { useSchoolWorkspace } from '../hooks/useSchoolWorkspace';
import { strings } from '../strings/en';
import type { LinkCodeDoc, StudentDoc, TeacherDoc } from '../types/models';

type UsersTab = 'students' | 'teachers' | 'parents' | 'requests';

function isUsableCode(code: LinkCodeDoc, nowMs: number): boolean {
  return !code.revoked && !code.usedBy && code.expiresAt.getTime() > nowMs;
}

export function UsersPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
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

  const paramTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<UsersTab>(
    paramTab === 'teachers' || paramTab === 'parents' || paramTab === 'requests'
      ? paramTab
      : 'students'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [selectedTeacherId, setSelectedTeacherId] = useState<string | null>(null);
  const [accountUidInput, setAccountUidInput] = useState('');
  const [requestStudentSelection, setRequestStudentSelection] = useState<Record<string, string>>({});
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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
  const studentsById = useMemo(
    () => new Map(workspace.students.map((s) => [s.id, s])),
    [workspace.students]
  );

  const activeCodeByStudent = useMemo(() => {
    const nowMs = Date.now();
    const map = new Map<string, LinkCodeDoc>();
    for (const code of ops.linkCodes) {
      if (isUsableCode(code, nowMs)) {
        const prev = map.get(code.studentId);
        if (!prev || code.expiresAt.getTime() > prev.expiresAt.getTime()) {
          map.set(code.studentId, code);
        }
      }
    }
    return map;
  }, [ops.linkCodes]);

  const activeLinksByStudent = useMemo(() => {
    const map = new Map<string, typeof ops.guardianLinks>();
    for (const link of ops.guardianLinks) {
      if (link.status !== 'active') continue;
      const list = map.get(link.studentId) ?? [];
      list.push(link);
      map.set(link.studentId, list);
    }
    return map;
  }, [ops.guardianLinks]);

  const pendingRequests = useMemo(
    () => ops.linkRequests.filter((r) => r.status === 'pending'),
    [ops.linkRequests]
  );

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workspace.students.filter((s) => {
      if (classFilter && s.classId !== classFilter) return false;
      if (!q) return true;
      const fullName = `${s.firstName} ${s.lastName}`.toLowerCase();
      return (
        fullName.includes(q) || (s.matricule ?? '').toLowerCase().includes(q)
      );
    });
  }, [workspace.students, searchQuery, classFilter]);

  const filteredTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workspace.teachers.filter((t) => {
      if (!q) return true;
      const fullName = `${t.firstName} ${t.lastName}`.toLowerCase();
      return fullName.includes(q) || (t.email ?? '').toLowerCase().includes(q);
    });
  }, [workspace.teachers, searchQuery]);

  const activeGuardianLinks = useMemo(
    () => ops.guardianLinks.filter((l) => l.status === 'active'),
    [ops.guardianLinks]
  );

  const selectedStudent: StudentDoc | null = selectedStudentId
    ? studentsById.get(selectedStudentId) ?? null
    : null;
  const selectedTeacher: TeacherDoc | null = selectedTeacherId
    ? workspace.teachers.find((t) => t.id === selectedTeacherId) ?? null
    : null;

  const handleTabChange = (tab: UsersTab) => {
    setActiveTab(tab);
    setSelectedStudentId(null);
    setSelectedTeacherId(null);
    setSearchParams({ tab }, { replace: true });
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard?.writeText(code);
    } catch {
      // Clipboard may be unavailable in non-HTTPS test environments
    }
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode((cur) => (cur === code ? null : cur)), 2000);
  };

  const handleGenerateCode = async (studentId: string) => {
    if (!activeSchool || !actor || !canWrite) return;
    setBusyKey(`gen-${studentId}`);
    setActionError(null);
    try {
      await generateLinkCodeForStudent(activeSchool.schoolId, studentId, actor);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setBusyKey(null);
    }
  };

  const handleRevokeCode = async (code: string) => {
    if (!activeSchool || !actor || !canWrite) return;
    setBusyKey(`rev-code-${code}`);
    setActionError(null);
    try {
      await revokeLinkCode(activeSchool.schoolId, code, actor);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setBusyKey(null);
    }
  };

  const handleRevokeLink = async (linkId: string) => {
    if (!activeSchool || !actor || !canWrite) return;
    const link = ops.guardianLinks.find((l) => l.id === linkId);
    if (!link) return;
    setBusyKey(`rev-link-${linkId}`);
    setActionError(null);
    try {
      await revokeGuardianLink(activeSchool.schoolId, link, actor);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleArchiveStudent = async (student: StudentDoc) => {
    if (!activeSchool || !actor || !canWrite) return;
    setBusyKey(`archive-${student.id}`);
    setActionError(null);
    try {
      const nextStatus = student.status === 'active' ? 'inactive' : 'active';
      await updateStudentStatus(activeSchool.schoolId, student, nextStatus, actor);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveStudentAccount = async () => {
    if (!activeSchool || !actor || !canWrite || !selectedStudent) return;
    setBusyKey(`link-stu-${selectedStudent.id}`);
    setActionError(null);
    try {
      await linkAccountToStudent(activeSchool.schoolId, selectedStudent, accountUidInput, actor);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveTeacherAccount = async () => {
    if (!activeSchool || !actor || !canWrite || !selectedTeacher) return;
    setBusyKey(`link-tch-${selectedTeacher.id}`);
    setActionError(null);
    try {
      await linkAccountToTeacher(activeSchool.schoolId, selectedTeacher, accountUidInput, actor);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setBusyKey(null);
    }
  };

  const handleReviewRequest = async (
    requestId: string,
    decision: 'approved' | 'rejected'
  ) => {
    if (!activeSchool || !actor || !canWrite) return;
    const req = ops.linkRequests.find((r) => r.id === requestId);
    if (!req) return;
    setBusyKey(`req-${requestId}`);
    setActionError(null);
    try {
      const chosenStudentId = requestStudentSelection[requestId] ?? req.studentId ?? null;
      await reviewLinkRequest(activeSchool.schoolId, req, decision, chosenStudentId, actor);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setBusyKey(null);
    }
  };

  const handleExportLinkCodes = () => {
    const csv = exportLinkCodesCsv({
      linkCodes: ops.linkCodes,
      students: workspace.students,
      classes: workspace.classes,
    });
    downloadCsvFile('student_link_codes.csv', csv);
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

  return (
    <div className="flex flex-col gap-space-lg">
      <PageHeader
        icon={Users}
        title={strings.users.title}
        subtitle={strings.users.subtitle}
      />

      <FlowSteps
        ariaLabel={strings.flows.usersAria}
        steps={[
          {
            number: 1,
            title: strings.flows.users[0].title,
            description: strings.flows.users[0].description,
            status: activeTab === 'students' ? 'current' : 'done',
            onClick: () => handleTabChange('students'),
          },
          {
            number: 2,
            title: strings.flows.users[1].title,
            description: strings.flows.users[1].description,
            status: activeTab === 'parents' ? 'current' : 'upcoming',
            onClick: () => handleTabChange('parents'),
          },
          {
            number: 3,
            title: strings.flows.users[2].title,
            description: strings.flows.users[2].description,
            status:
              activeTab === 'requests' || pendingRequests.length > 0 ? 'current' : 'upcoming',
            onClick: () => handleTabChange('requests'),
          },
        ]}
      />

      {/* 4 Tabs matching A09 */}
      <div className="flex flex-wrap gap-space-sm">
        {(
          [
            { id: 'students', label: strings.users.tabs.students },
            { id: 'teachers', label: strings.users.tabs.teachers },
            { id: 'parents', label: strings.users.tabs.parents },
            {
              id: 'requests',
              label:
                pendingRequests.length > 0
                  ? `${strings.users.tabs.linkRequests} (${pendingRequests.length})`
                  : strings.users.tabs.linkRequests,
            },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              className={`min-h-touch px-space-md py-space-sm rounded-control border text-label-lg transition-colors duration-state-change ${
                active
                  ? 'bg-primary-soft border-primary text-primary'
                  : 'bg-surface border-border text-text-muted hover:text-text'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {actionError ? (
        <div
          role="alert"
          className="bg-error-soft text-on-error-soft rounded-control p-space-md flex items-center gap-space-sm"
        >
          <AlertCircle className="w-space-md h-space-md shrink-0" aria-hidden="true" />
          <p className="text-body-md">{actionError}</p>
        </div>
      ) : null}

      {/* STUDENTS TAB */}
      {activeTab === 'students' ? (
        <div className="flex flex-col gap-space-md">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-sm sm:gap-space-md">
            <div className="flex flex-col sm:flex-row sm:items-end gap-space-sm flex-1 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Search
                  className="w-space-md h-space-md text-text-muted absolute left-space-sm top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={strings.users.searchStudentsPlaceholder}
                  aria-label={strings.users.searchStudentsPlaceholder}
                  className="w-full min-h-touch pl-space-xl pr-space-md py-space-xs rounded-control bg-surface border border-border text-body-md text-text focus:border-primary focus:outline-none"
                />
              </div>

              <select
                aria-label={strings.users.classFilterLabel}
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="w-full sm:w-auto min-h-touch px-space-md py-space-xs rounded-control bg-surface border border-border text-body-md text-text"
              >
                <option value="">{strings.users.allClasses}</option>
                {workspace.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-space-sm w-full lg:w-auto">
              <button
                type="button"
                onClick={() => navigate('/csv?kind=students')}
                className="w-full sm:w-auto min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft inline-flex items-center justify-center gap-space-xs text-label-lg"
              >
                <Upload className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                <span>{strings.users.importCsv}</span>
              </button>
              <button
                type="button"
                onClick={handleExportLinkCodes}
                className="w-full sm:w-auto min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft inline-flex items-center justify-center gap-space-xs text-label-lg"
              >
                <Download className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                <span>{strings.users.exportLinkCodes}</span>
              </button>
            </div>
          </div>

          {filteredStudents.length === 0 ? (
            <EmptyState
              title={strings.users.emptyStudentsTitle}
              description={strings.users.emptyStudentsDescription}
              actionLabel={strings.users.importCsv}
              onAction={() => navigate('/csv?kind=students')}
            />
          ) : (
            <div className="bg-surface border border-border rounded-card overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-background border-b border-border">
                    <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                      {strings.users.columns.name}
                    </th>
                    <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                      {strings.users.columns.className}
                    </th>
                    <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                      {strings.users.columns.matricule}
                    </th>
                    <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                      {strings.users.columns.guardians}
                    </th>
                    <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                      {strings.users.columns.status}
                    </th>
                    <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                      {strings.users.columns.linkCode}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredStudents.map((student) => {
                    const cls = classesById.get(student.classId);
                    const guardiansCount = (activeLinksByStudent.get(student.id) ?? []).length;
                    const activeCode = activeCodeByStudent.get(student.id);
                    return (
                      <tr
                        key={student.id}
                        onClick={() => {
                          setSelectedStudentId(student.id);
                          setAccountUidInput(student.accountUid ?? '');
                        }}
                        className="hover:bg-background cursor-pointer transition-colors duration-state-change"
                      >
                        <td className="px-space-md py-space-md text-body-medium text-text whitespace-nowrap">
                          {student.firstName} {student.lastName}
                        </td>
                        <td className="px-space-md py-space-md text-body-md text-text whitespace-nowrap">
                          {cls?.name ?? strings.common.dash}
                        </td>
                        <td className="px-space-md py-space-md text-body-md text-text-muted tabular-nums whitespace-nowrap">
                          {student.matricule ?? strings.common.dash}
                        </td>
                        <td className="px-space-md py-space-md text-body-md text-text tabular-nums whitespace-nowrap">
                          {guardiansCount}
                        </td>
                        <td className="px-space-md py-space-md whitespace-nowrap">
                          <StatusChip
                            label={strings.users.studentStatuses[student.status]}
                            tone={student.status === 'active' ? 'success' : 'muted'}
                          />
                        </td>
                        <td
                          className="px-space-md py-space-md whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {activeCode ? (
                            <div className="inline-flex items-center gap-space-sm">
                              <code className="text-label-lg text-text tabular-nums">
                                {activeCode.code}
                              </code>
                              <button
                                type="button"
                                onClick={() => void handleCopyCode(activeCode.code)}
                                className="text-label-md text-primary hover:underline inline-flex items-center gap-space-xs"
                              >
                                {copiedCode === activeCode.code ? (
                                  <>
                                    <Check className="w-space-md h-space-md" aria-hidden="true" />
                                    <span>{strings.users.copiedCode}</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-space-md h-space-md" aria-hidden="true" />
                                    <span>{strings.users.copyCode}</span>
                                  </>
                                )}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={!canWrite || busyKey === `gen-${student.id}`}
                              onClick={() => void handleGenerateCode(student.id)}
                              className="text-label-lg text-primary hover:underline disabled:text-text-muted"
                            >
                              {strings.users.generateCode}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* TEACHERS TAB */}
      {activeTab === 'teachers' ? (
        <div className="flex flex-col gap-space-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm sm:gap-space-md">
            <div className="relative flex-1 min-w-0 sm:max-w-md">
              <Search
                className="w-space-md h-space-md text-text-muted absolute left-space-sm top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={strings.users.searchTeachersPlaceholder}
                aria-label={strings.users.searchTeachersPlaceholder}
                className="w-full min-h-touch pl-space-xl pr-space-md py-space-xs rounded-control bg-surface border border-border text-body-md text-text"
              />
            </div>

            <button
              type="button"
              onClick={() => navigate('/csv?kind=teachers')}
              className="w-full sm:w-auto min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft inline-flex items-center justify-center gap-space-xs text-label-lg"
            >
              <Upload className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <span>{strings.users.importCsv}</span>
            </button>
          </div>

          {filteredTeachers.length === 0 ? (
            <EmptyState
              title={strings.users.emptyTeachersTitle}
              description={strings.users.emptyTeachersDescription}
              actionLabel={strings.users.importCsv}
              onAction={() => navigate('/csv?kind=teachers')}
            />
          ) : (
            <div className="bg-surface border border-border rounded-card overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-background border-b border-border">
                    <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                      {strings.users.columns.name}
                    </th>
                    <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                      {strings.users.columns.email}
                    </th>
                    <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                      {strings.users.columns.phone}
                    </th>
                    <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                      {strings.users.columns.account}
                    </th>
                    <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                      {strings.users.columns.status}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredTeachers.map((teacher) => (
                    <tr
                      key={teacher.id}
                      onClick={() => {
                        setSelectedTeacherId(teacher.id);
                        setAccountUidInput(teacher.accountUid ?? '');
                      }}
                      className="hover:bg-background cursor-pointer transition-colors duration-state-change"
                    >
                      <td className="px-space-md py-space-md text-body-medium text-text whitespace-nowrap">
                        {teacher.firstName} {teacher.lastName}
                      </td>
                      <td className="px-space-md py-space-md text-body-md text-text-muted whitespace-nowrap">
                        {teacher.email ?? strings.common.dash}
                      </td>
                      <td className="px-space-md py-space-md text-body-md text-text-muted tabular-nums whitespace-nowrap">
                        {teacher.phone ?? strings.common.dash}
                      </td>
                      <td className="px-space-md py-space-md whitespace-nowrap">
                        <StatusChip
                          label={
                            teacher.accountUid
                              ? strings.users.linkedAccountBadge
                              : strings.users.unlinkedAccountBadge
                          }
                          tone={teacher.accountUid ? 'primary' : 'outline'}
                        />
                      </td>
                      <td className="px-space-md py-space-md whitespace-nowrap">
                        <StatusChip
                          label={strings.users.teacherStatuses[teacher.status]}
                          tone={teacher.status === 'active' ? 'success' : 'muted'}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* PARENTS / GUARDIAN LINKS TAB */}
      {activeTab === 'parents' ? (
        activeGuardianLinks.length === 0 ? (
          <EmptyState
            title={strings.users.emptyParentsTitle}
            description={strings.users.emptyParentsDescription}
          />
        ) : (
          <div className="bg-surface border border-border rounded-card overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-background border-b border-border">
                  <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                    {strings.users.columns.parent}
                  </th>
                  <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                    {strings.users.columns.student}
                  </th>
                  <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                    {strings.users.columns.relationship}
                  </th>
                  <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                    {strings.users.columns.actions}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {activeGuardianLinks.map((link) => {
                  const student = studentsById.get(link.studentId);
                  return (
                    <tr key={link.id}>
                      <td className="px-space-md py-space-md text-body-md text-text tabular-nums whitespace-nowrap">
                        {link.parentUid}
                      </td>
                      <td className="px-space-md py-space-md text-body-medium text-text whitespace-nowrap">
                        {student
                          ? `${student.firstName} ${student.lastName}`
                          : link.studentId}
                      </td>
                      <td className="px-space-md py-space-md text-body-md text-text-muted whitespace-nowrap">
                        {link.relationship}
                      </td>
                      <td className="px-space-md py-space-md whitespace-nowrap">
                        <button
                          type="button"
                          disabled={!canWrite || busyKey === `rev-link-${link.id}`}
                          onClick={() => void handleRevokeLink(link.id)}
                          className="min-h-touch px-space-md py-space-xs rounded-control bg-surface border border-border text-error hover:bg-error-soft text-label-md"
                        >
                          {strings.users.revokeLink}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {/* LINK REQUESTS TAB */}
      {activeTab === 'requests' ? (
        pendingRequests.length === 0 ? (
          <EmptyState
            title={strings.users.emptyRequestsTitle}
            description={strings.users.emptyRequestsDescription}
          />
        ) : (
          <div className="flex flex-col gap-space-md">
            {pendingRequests.map((req) => (
              <article
                key={req.id}
                className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-md"
              >
                <div className="flex flex-wrap items-start justify-between gap-space-md">
                  <div className="flex flex-col gap-space-xs min-w-0">
                    <h2 className="font-heading text-heading-sm text-text">
                      {req.parentName} → {req.studentName}
                    </h2>
                    <p className="text-label-md text-text-muted">
                      {req.relationship} · {req.createdAt.toLocaleDateString('en-GB')}
                    </p>
                  </div>
                  <StatusChip label={strings.schoolStatus.pending} tone="warning" />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-end gap-space-md">
                  <div className="flex flex-col gap-space-xs flex-1 min-w-0">
                    <label
                      htmlFor={`req-student-${req.id}`}
                      className="text-label-md text-text-muted"
                    >
                      {strings.users.requestMatchStudentLabel}
                    </label>
                    <select
                      id={`req-student-${req.id}`}
                      value={requestStudentSelection[req.id] ?? req.studentId ?? ''}
                      onChange={(e) =>
                        setRequestStudentSelection((prev) => ({
                          ...prev,
                          [req.id]: e.target.value,
                        }))
                      }
                      className="w-full min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                    >
                      <option value="">{strings.users.selectStudentOption}</option>
                      {workspace.students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.firstName} {s.lastName} ({classesById.get(s.classId)?.name ?? ''})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-space-sm w-full sm:w-auto">
                    <button
                      type="button"
                      disabled={!canWrite || busyKey === `req-${req.id}`}
                      onClick={() => void handleReviewRequest(req.id, 'rejected')}
                      className="flex-1 sm:flex-none min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-error hover:bg-error-soft text-label-lg"
                    >
                      {strings.users.rejectRequest}
                    </button>
                    <button
                      type="button"
                      disabled={
                        !canWrite ||
                        busyKey === `req-${req.id}` ||
                        !(requestStudentSelection[req.id] ?? req.studentId)
                      }
                      onClick={() => void handleReviewRequest(req.id, 'approved')}
                      className="flex-1 sm:flex-none min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled text-label-lg"
                    >
                      {strings.users.approveRequest}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )
      ) : null}

      {/* RIGHT-SIDE STUDENT DETAILS DRAWER matching A09 • Student details.png */}
      {selectedStudent ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={strings.users.studentDetailsTitle}
          className="fixed inset-0 z-50 flex justify-end bg-text/30"
          onClick={() => setSelectedStudentId(null)}
        >
          <div
            className="w-full sm:max-w-md h-full bg-surface border-l border-border p-space-md sm:p-space-lg overflow-y-auto flex flex-col gap-space-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-space-md">
              <h2 className="font-heading text-heading-md text-text">
                {strings.users.studentDetailsTitle}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedStudentId(null)}
                className="min-h-touch px-space-sm text-label-lg text-primary hover:underline inline-flex items-center gap-space-xs"
              >
                <X className="w-space-md h-space-md" aria-hidden="true" />
                <span>{strings.common.close}</span>
              </button>
            </div>

            <div className="flex flex-col gap-space-xs">
              <h3 className="font-heading text-heading-xl text-text">
                {selectedStudent.firstName} {selectedStudent.lastName}
              </h3>
              <p className="text-body-md text-text-muted tabular-nums">
                {classesById.get(selectedStudent.classId)?.name ?? strings.common.dash}
                {selectedStudent.matricule ? ` · ${selectedStudent.matricule}` : ''}
              </p>
            </div>

            <dl className="grid grid-cols-2 gap-space-md">
              <div>
                <dt className="text-label-md text-text-muted">{strings.users.dobLabel}</dt>
                <dd className="text-body-medium text-text tabular-nums">{selectedStudent.dob}</dd>
              </div>
              <div>
                <dt className="text-label-md text-text-muted">{strings.users.genderLabel}</dt>
                <dd className="text-body-medium text-text">{selectedStudent.gender}</dd>
              </div>
              <div className="col-span-2 flex items-center justify-between gap-space-sm">
                <div>
                  <dt className="text-label-md text-text-muted">{strings.users.columns.status}</dt>
                  <dd className="mt-space-xs">
                    <StatusChip
                      label={strings.users.studentStatuses[selectedStudent.status]}
                      tone={selectedStudent.status === 'active' ? 'success' : 'muted'}
                    />
                  </dd>
                </div>
                <button
                  type="button"
                  disabled={!canWrite || busyKey === `archive-${selectedStudent.id}`}
                  onClick={() => void handleToggleArchiveStudent(selectedStudent)}
                  className="min-h-touch px-space-md py-space-xs rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-md"
                >
                  {selectedStudent.status === 'active'
                    ? strings.users.archiveStudent
                    : strings.users.reactivateStudent}
                </button>
              </div>
            </dl>

            {/* Guardians card */}
            <section className="bg-background border border-border rounded-card p-space-md flex flex-col gap-space-md">
              <h4 className="font-heading text-heading-sm text-text">
                {strings.users.guardiansSectionTitle} (
                {(activeLinksByStudent.get(selectedStudent.id) ?? []).length})
              </h4>

              {(activeLinksByStudent.get(selectedStudent.id) ?? []).length === 0 ? (
                <p className="text-label-md text-text-muted">{strings.users.noGuardiansYet}</p>
              ) : (
                <div className="flex flex-col gap-space-md">
                  {(activeLinksByStudent.get(selectedStudent.id) ?? []).map((link) => (
                    <div key={link.id} className="flex flex-col gap-space-sm">
                      <div>
                        <p className="text-body-medium text-text">{link.parentUid}</p>
                        <p className="text-label-md text-text-muted">{link.relationship}</p>
                        <p className="text-label-md text-text-muted">
                          {strings.users.guardianAccessNote}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!canWrite || busyKey === `rev-link-${link.id}`}
                        onClick={() => void handleRevokeLink(link.id)}
                        className="min-h-touch px-space-md py-space-xs rounded-control bg-surface border border-border text-error hover:bg-error-soft text-label-md self-start"
                      >
                        {strings.users.revokeLink}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Link code section */}
            <section className="flex flex-col gap-space-sm">
              <span className="text-label-md text-text-muted">
                {strings.users.currentLinkCodeLabel}
              </span>
              {activeCodeByStudent.get(selectedStudent.id) ? (
                <>
                  <code className="font-heading text-heading-lg text-text tabular-nums">
                    {activeCodeByStudent.get(selectedStudent.id)!.code}
                  </code>
                  <p className="text-label-md text-text-muted">{strings.users.shareCodeNote}</p>
                  <div className="flex flex-wrap gap-space-sm">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyCode(activeCodeByStudent.get(selectedStudent.id)!.code)
                      }
                      className="min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-primary hover:bg-primary-soft inline-flex items-center gap-space-xs text-label-md"
                    >
                      <Copy className="w-space-md h-space-md" aria-hidden="true" />
                      <span>{strings.users.copyLinkCodeButton}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() =>
                        void handleRevokeCode(activeCodeByStudent.get(selectedStudent.id)!.code)
                      }
                      className="min-h-touch px-space-md py-space-sm rounded-control bg-surface border border-border text-error hover:bg-error-soft text-label-md"
                    >
                      {strings.users.revokeCode}
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  disabled={!canWrite || busyKey === `gen-${selectedStudent.id}`}
                  onClick={() => void handleGenerateCode(selectedStudent.id)}
                  className="min-h-touch px-space-md py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover inline-flex items-center justify-center gap-space-xs text-label-lg"
                >
                  <KeyRound className="w-space-md h-space-md" aria-hidden="true" />
                  <span>{strings.users.generateNewCode}</span>
                </button>
              )}
            </section>

            {/* Link/merge student account */}
            <section className="pt-space-md border-t border-border flex flex-col gap-space-sm">
              <label htmlFor="student-account-uid" className="text-label-md text-text-muted">
                {strings.users.linkAccountLabel}
              </label>
              <div className="flex flex-col sm:flex-row gap-space-sm">
                <input
                  id="student-account-uid"
                  type="text"
                  disabled={!canWrite}
                  value={accountUidInput}
                  onChange={(e) => setAccountUidInput(e.target.value)}
                  placeholder={strings.users.linkAccountPlaceholder}
                  className="flex-1 min-w-0 min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                />
                <button
                  type="button"
                  disabled={!canWrite || busyKey === `link-stu-${selectedStudent.id}`}
                  onClick={() => void handleSaveStudentAccount()}
                  className="w-full sm:w-auto min-h-touch px-space-md py-space-xs rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-md"
                >
                  {strings.users.saveAccountLink}
                </button>
              </div>
            </section>
          </div>
        </div>
      ) : null}

      {/* RIGHT-SIDE TEACHER DETAILS DRAWER */}
      {selectedTeacher ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={strings.users.teacherDetailsTitle}
          className="fixed inset-0 z-50 flex justify-end bg-text/30"
          onClick={() => setSelectedTeacherId(null)}
        >
          <div
            className="w-full sm:max-w-md h-full bg-surface border-l border-border p-space-md sm:p-space-lg overflow-y-auto flex flex-col gap-space-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-space-md">
              <h2 className="font-heading text-heading-md text-text">
                {strings.users.teacherDetailsTitle}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedTeacherId(null)}
                className="min-h-touch px-space-sm text-label-lg text-primary hover:underline inline-flex items-center gap-space-xs"
              >
                <X className="w-space-md h-space-md" aria-hidden="true" />
                <span>{strings.common.close}</span>
              </button>
            </div>

            <div className="flex flex-col gap-space-xs">
              <h3 className="font-heading text-heading-xl text-text">
                {selectedTeacher.firstName} {selectedTeacher.lastName}
              </h3>
              <p className="text-body-md text-text-muted">
                {selectedTeacher.email ?? strings.common.dash}
              </p>
              <p className="text-body-md text-text-muted tabular-nums">
                {selectedTeacher.phone ?? strings.common.dash}
              </p>
            </div>

            <section className="pt-space-md border-t border-border flex flex-col gap-space-sm">
              <label htmlFor="teacher-account-uid" className="text-label-md text-text-muted">
                {strings.users.linkAccountLabel}
              </label>
              <div className="flex flex-col sm:flex-row gap-space-sm">
                <input
                  id="teacher-account-uid"
                  type="text"
                  disabled={!canWrite}
                  value={accountUidInput}
                  onChange={(e) => setAccountUidInput(e.target.value)}
                  placeholder={strings.users.linkAccountPlaceholder}
                  className="flex-1 min-w-0 min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
                />
                <button
                  type="button"
                  disabled={!canWrite || busyKey === `link-tch-${selectedTeacher.id}`}
                  onClick={() => void handleSaveTeacherAccount()}
                  className="w-full sm:w-auto min-h-touch px-space-md py-space-xs rounded-control bg-primary text-on-primary hover:bg-primary-hover text-label-md"
                >
                  {strings.users.saveAccountLink}
                </button>
              </div>
            </section>
          </div>
        </div>
      ) : null}
    </div>
  );
}
