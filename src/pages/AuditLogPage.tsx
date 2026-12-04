import { Fragment, useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { StatusChip } from '../components/StatusChip';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusState';
import { useSchools } from '../context/SchoolContext';
import { useSchoolOps } from '../hooks/useSchoolOps';
import { strings } from '../strings/en';
import { formatAuditAction } from '../utils/formatAuditAction';

type AuditCategory = 'all' | 'marks' | 'attendance' | 'reportCards' | 'users' | 'setup';

function matchesCategory(action: string, category: AuditCategory): boolean {
  if (category === 'all') return true;
  const lower = action.toLowerCase();
  switch (category) {
    case 'marks':
      return lower.includes('mark') || lower.includes('assessment');
    case 'attendance':
      return lower.includes('attendance');
    case 'reportCards':
      return lower.includes('reportcard');
    case 'users':
      return (
        lower.includes('student') ||
        lower.includes('teacher') ||
        lower.includes('link') ||
        lower.includes('guardian') ||
        lower.includes('promotion')
      );
    case 'setup':
      return lower.includes('setup') || lower.includes('setting') || lower.includes('school.');
  }
}

export function AuditLogPage() {
  const { activeSchool, loading: schoolsLoading } = useSchools();
  const { ops, loading: opsLoading, error: opsError, retry } = useSchoolOps(
    activeSchool?.schoolId ?? null
  );

  const [category, setCategory] = useState<AuditCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ops.auditLog.filter((entry) => {
      if (!matchesCategory(entry.action, category)) return false;
      if (!q) return true;
      const formatted = formatAuditAction(entry.action);
      return (
        formatted.label.toLowerCase().includes(q) ||
        formatted.areaLabel.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.entityPath.toLowerCase().includes(q) ||
        (entry.reason ?? '').toLowerCase().includes(q)
      );
    });
  }, [ops.auditLog, category, searchQuery]);

  if (schoolsLoading || opsLoading) {
    return <LoadingState message={strings.common.loading} />;
  }

  if (opsError) {
    return <ErrorState message={opsError} onRetry={retry} />;
  }

  if (!activeSchool) {
    return (
      <EmptyState
        title={strings.shell.emptyTitle}
        description={strings.shell.emptyDescription}
      />
    );
  }

  return (
    <div className="flex flex-col gap-space-lg">
      <PageHeader
        icon={History}
        title={strings.auditLog.title}
        subtitle={strings.auditLog.subtitle}
      />

      <div className="bg-surface border border-border rounded-card p-space-md shadow-sm grid grid-cols-1 sm:flex sm:flex-wrap sm:items-end gap-space-sm sm:gap-space-md">
        <div className="flex flex-col gap-space-xs">
          <label htmlFor="audit-category" className="text-label-md text-text-muted">
            {strings.auditLog.categoryLabel}
          </label>
          <select
            id="audit-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as AuditCategory)}
            className="w-full sm:w-auto min-h-touch px-space-md py-space-xs rounded-control bg-background border border-border text-body-md text-text"
          >
            <option value="all">{strings.auditLog.categories.all}</option>
            <option value="marks">{strings.auditLog.categories.marks}</option>
            <option value="attendance">{strings.auditLog.categories.attendance}</option>
            <option value="reportCards">{strings.auditLog.categories.reportCards}</option>
            <option value="users">{strings.auditLog.categories.users}</option>
            <option value="setup">{strings.auditLog.categories.setup}</option>
          </select>
        </div>

        <div className="relative w-full sm:flex-1 min-w-0 sm:max-w-md">
          <Search
            className="w-space-md h-space-md text-text-muted absolute left-space-sm top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={strings.auditLog.searchPlaceholder}
            aria-label={strings.auditLog.searchPlaceholder}
            className="w-full min-h-touch pl-space-xl pr-space-md py-space-xs rounded-control bg-background border border-border text-body-md text-text"
          />
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <EmptyState
          title={strings.auditLog.emptyTitle}
          description={strings.auditLog.emptyDescription}
        />
      ) : (
        <div className="bg-surface border border-border rounded-card shadow-sm overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-muted-surface/60 border-b border-border">
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.auditLog.columns.time}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.auditLog.columns.actor}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.auditLog.columns.action}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.auditLog.columns.reason}
                </th>
                <th scope="col" className="px-space-md py-space-sm text-label-md text-text-muted whitespace-nowrap">
                  {strings.auditLog.columns.details}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredEntries.map((entry) => {
                const isExpanded = expandedId === entry.id;
                const hasDiff = entry.before !== null || entry.after !== null;
                const formatted = formatAuditAction(entry.action);
                return (
                  <Fragment key={entry.id}>
                    <tr className="hover:bg-primary-soft/20 transition-colors duration-state-change">
                      <td className="px-space-md py-space-md text-label-md text-text-muted whitespace-nowrap tabular-nums">
                        {entry.createdAt.toLocaleString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="px-space-md py-space-md whitespace-nowrap">
                        <StatusChip label={strings.roles[entry.actorRole]} tone="muted" />
                      </td>
                      <td className="px-space-md py-space-md">
                        <div className="flex flex-wrap items-center gap-space-sm">
                          <StatusChip label={formatted.areaLabel} tone={formatted.areaTone} />
                          <span className="text-body-medium text-text">{formatted.label}</span>
                        </div>
                      </td>
                      <td className="px-space-md py-space-md text-body-md text-text-muted">
                        {entry.reason ?? strings.common.dash}
                      </td>
                      <td className="px-space-md py-space-md whitespace-nowrap">
                        {hasDiff ? (
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                            className="text-label-md text-primary hover:underline"
                          >
                            {isExpanded ? strings.auditLog.hideDiff : strings.auditLog.showDiff}
                          </button>
                        ) : (
                          <span className="text-label-md text-text-muted">
                            {strings.common.dash}
                          </span>
                        )}
                      </td>
                    </tr>
                    {isExpanded ? (
                      <tr className="bg-background">
                        <td colSpan={5} className="px-space-md py-space-md">
                          <div className="flex flex-col gap-space-md">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                              <div className="flex flex-col gap-space-xs">
                                <span className="text-label-md text-text-muted">
                                  {strings.auditLog.beforeLabel}
                                </span>
                                <pre className="p-space-sm rounded-control bg-surface border border-border text-label-md text-text overflow-x-auto">
                                  {JSON.stringify(entry.before, null, 2)}
                                </pre>
                              </div>
                              <div className="flex flex-col gap-space-xs">
                                <span className="text-label-md text-text-muted">
                                  {strings.auditLog.afterLabel}
                                </span>
                                <pre className="p-space-sm rounded-control bg-surface border border-border text-label-md text-text overflow-x-auto">
                                  {JSON.stringify(entry.after, null, 2)}
                                </pre>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
