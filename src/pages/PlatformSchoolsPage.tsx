import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Building2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { StatusChip } from '../components/StatusChip';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusState';
import { useAuth } from '../context/AuthContext';
import {
  subscribeAllSchoolsForPlatformAdmin,
  updateSchoolStatusAsPlatformAdmin,
} from '../firebase/adminOps';
import { strings } from '../strings/en';
import type { SchoolDoc, SchoolStatus } from '../types/models';

export function PlatformSchoolsPage() {
  const { user, profile } = useAuth();
  const [schools, setSchools] = useState<SchoolDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | SchoolStatus>('all');
  const [reasonNote, setReasonNote] = useState('');
  const [busySchoolId, setBusySchoolId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isPlatformAdmin = profile?.platformAdmin === true;

  useEffect(() => {
    if (!isPlatformAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    return subscribeAllSchoolsForPlatformAdmin(
      (list) => {
        setSchools(list);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setLoading(false);
        setError(err.message);
      }
    );
  }, [isPlatformAdmin]);

  const counts = useMemo(() => {
    let active = 0;
    let pending = 0;
    let suspended = 0;
    for (const s of schools) {
      if (s.status === 'active') active += 1;
      else if (s.status === 'pending') pending += 1;
      else suspended += 1;
    }
    return { total: schools.length, active, pending, suspended };
  }, [schools]);

  const filtered = useMemo(
    () =>
      statusFilter === 'all'
        ? schools
        : schools.filter((s) => s.status === statusFilter),
    [schools, statusFilter]
  );

  const handleStatusChange = async (school: SchoolDoc, nextStatus: SchoolStatus) => {
    if (!user || !isPlatformAdmin) return;
    setBusySchoolId(school.id);
    setActionError(null);
    try {
      await updateSchoolStatusAsPlatformAdmin(
        school,
        nextStatus,
        user.uid,
        reasonNote.trim() || undefined
      );
      setReasonNote('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setBusySchoolId(null);
    }
  };

  if (!isPlatformAdmin) {
    return (
      <EmptyState
        title={strings.platformAdmin.notAuthorizedTitle}
        description={strings.platformAdmin.notAuthorizedDescription}
      />
    );
  }

  if (loading) {
    return <LoadingState message={strings.common.loading} />;
  }

  if (error) {
    return <ErrorState message={error} />;
  }

  return (
    <div className="flex flex-col gap-space-lg">
      <PageHeader
        icon={Building2}
        title={strings.platformAdmin.title}
        subtitle={strings.platformAdmin.subtitle}
      />

      {/* Counts KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-space-sm sm:gap-space-md">
        <article className="bg-surface border border-border rounded-card p-space-md flex flex-col gap-space-xs">
          <span className="text-label-md text-text-muted">
            {strings.platformAdmin.totalSchools}
          </span>
          <span className="font-heading text-heading-lg sm:text-heading-xl text-text tabular-nums">
            {counts.total}
          </span>
        </article>
        <article className="bg-surface border border-border rounded-card p-space-md flex flex-col gap-space-xs">
          <span className="text-label-md text-text-muted">
            {strings.platformAdmin.activeSchools}
          </span>
          <span className="font-heading text-heading-lg sm:text-heading-xl text-success tabular-nums">
            {counts.active}
          </span>
        </article>
        <article className="bg-surface border border-border rounded-card p-space-md flex flex-col gap-space-xs">
          <span className="text-label-md text-text-muted">
            {strings.platformAdmin.pendingSchools}
          </span>
          <span className="font-heading text-heading-lg sm:text-heading-xl text-warning tabular-nums">
            {counts.pending}
          </span>
        </article>
        <article className="bg-surface border border-border rounded-card p-space-md flex flex-col gap-space-xs">
          <span className="text-label-md text-text-muted">
            {strings.platformAdmin.suspendedSchools}
          </span>
          <span className="font-heading text-heading-lg sm:text-heading-xl text-error tabular-nums">
            {counts.suspended}
          </span>
        </article>
      </section>

      <div className="grid grid-cols-1 sm:flex sm:flex-wrap sm:items-end gap-space-sm sm:gap-space-md">
        <div className="flex flex-col gap-space-xs">
          <label htmlFor="plat-status-filter" className="text-label-md text-text-muted">
            {strings.platformAdmin.statusFilterLabel}
          </label>
          <select
            id="plat-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | SchoolStatus)}
            className="w-full sm:w-auto min-h-touch px-space-md py-space-xs rounded-control bg-surface border border-border text-body-md text-text"
          >
            <option value="all">{strings.common.all}</option>
            <option value="pending">{strings.schoolStatus.pending}</option>
            <option value="active">{strings.schoolStatus.active}</option>
            <option value="suspended">{strings.schoolStatus.suspended}</option>
          </select>
        </div>

        <input
          type="text"
          value={reasonNote}
          onChange={(e) => setReasonNote(e.target.value)}
          placeholder={strings.platformAdmin.reasonPromptPlaceholder}
          aria-label={strings.platformAdmin.reasonPromptPlaceholder}
          className="w-full sm:flex-1 min-w-0 sm:max-w-md min-h-touch px-space-md py-space-xs rounded-control bg-surface border border-border text-body-md text-text"
        />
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

      {filtered.length === 0 ? (
        <EmptyState
          title={strings.platformAdmin.emptyTitle}
          description={strings.platformAdmin.emptyDescription}
        />
      ) : (
        <div className="bg-surface border border-border rounded-card overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-background border-b border-border">
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.platformAdmin.columns.school}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.platformAdmin.columns.status}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.platformAdmin.columns.sections}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.platformAdmin.columns.created}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.platformAdmin.columns.actions}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((school) => (
                <tr key={school.id}>
                  <td className="px-space-md py-space-md text-body-medium text-text whitespace-nowrap">
                    {school.name}
                  </td>
                  <td className="px-space-md py-space-md whitespace-nowrap">
                    <StatusChip
                      label={strings.schoolStatus[school.status]}
                      tone={
                        school.status === 'active'
                          ? 'success'
                          : school.status === 'pending'
                            ? 'warning'
                            : 'error'
                      }
                    />
                  </td>
                  <td className="px-space-md py-space-md text-body-md text-text-muted">
                    {school.sections.map((s) => strings.sections[s.type]).join(', ') ||
                      strings.common.dash}
                  </td>
                  <td className="px-space-md py-space-md text-label-md text-text-muted tabular-nums whitespace-nowrap">
                    {school.createdAt.toLocaleDateString('en-GB')}
                  </td>
                  <td className="px-space-md py-space-md whitespace-nowrap">
                    <div className="flex flex-wrap items-center gap-space-sm">
                      {school.status === 'pending' ? (
                        <button
                          type="button"
                          disabled={busySchoolId === school.id}
                          onClick={() => void handleStatusChange(school, 'active')}
                          className="min-h-touch px-space-md py-space-xs rounded-control bg-primary text-on-primary hover:bg-primary-hover text-label-md"
                        >
                          {strings.platformAdmin.approveAction}
                        </button>
                      ) : null}

                      {school.status === 'active' ? (
                        <button
                          type="button"
                          disabled={busySchoolId === school.id}
                          onClick={() => void handleStatusChange(school, 'suspended')}
                          className="min-h-touch px-space-md py-space-xs rounded-control bg-surface border border-border text-error hover:bg-error-soft text-label-md"
                        >
                          {strings.platformAdmin.suspendAction}
                        </button>
                      ) : null}

                      {school.status === 'suspended' ? (
                        <button
                          type="button"
                          disabled={busySchoolId === school.id}
                          onClick={() => void handleStatusChange(school, 'active')}
                          className="min-h-touch px-space-md py-space-xs rounded-control bg-surface border border-border text-primary hover:bg-primary-soft text-label-md"
                        >
                          {strings.platformAdmin.reactivateAction}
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
    </div>
  );
}
