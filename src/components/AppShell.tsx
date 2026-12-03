import {
  Building2,
  ClipboardCheck,
  Edit3,
  FileSpreadsheet,
  FileText,
  History,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Radio,
  Settings,
  Smartphone,
  Users,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { ANDROID_APK_FILENAME, getAndroidApkDownloadUrl } from '../config/appDownload';
import { useAuth } from '../context/AuthContext';
import { useSchools } from '../context/SchoolContext';
import { useEmulators } from '../firebase/config';
import { strings } from '../strings/en';
import { BrandMark } from './BrandMark';
import { SchoolSwitcher } from './SchoolSwitcher';
import { StatusChip } from './StatusChip';
import { OfflineBanner } from './StatusState';
import { ThemeSwitcher } from './ThemeSwitcher';

interface NavGroup {
  readonly label: string;
  readonly items: readonly {
    readonly to: string;
    readonly label: string;
    readonly Icon: LucideIcon;
    readonly end: boolean;
  }[];
}

export function AppShell() {
  const { profile, signOut } = useAuth();
  const { activeSchool, isOffline } = useSchools();

  const navGroups: NavGroup[] = [
    {
      label: strings.nav.sections.overview,
      items: [{ to: '/', label: strings.nav.dashboard, Icon: LayoutDashboard, end: true }],
    },
    {
      label: strings.nav.sections.dailyWork,
      items: [
        { to: '/attendance', label: strings.nav.attendance, Icon: ClipboardCheck, end: false },
        { to: '/marks', label: strings.nav.marks, Icon: Edit3, end: false },
        { to: '/report-cards', label: strings.nav.reportCards, Icon: FileText, end: false },
        { to: '/users', label: strings.nav.users, Icon: Users, end: false },
      ],
    },
    {
      label: strings.nav.sections.setupAndRecords,
      items: [
        { to: '/setup', label: strings.nav.setup, Icon: ListChecks, end: false },
        { to: '/csv', label: strings.nav.csv, Icon: FileSpreadsheet, end: false },
        { to: '/audit-log', label: strings.nav.auditLog, Icon: History, end: false },
        { to: '/settings', label: strings.nav.settings, Icon: Settings, end: false },
      ],
    },
    ...(profile?.platformAdmin
      ? [
          {
            label: strings.nav.sections.platform,
            items: [
              {
                to: '/platform/schools',
                label: strings.nav.platformSchools,
                Icon: Building2,
                end: false,
              },
            ],
          },
        ]
      : []),
  ];

  const userInitials = (profile?.displayName || profile?.email || 'A')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="min-h-screen flex bg-background text-text">
      <aside className="w-sidebar shrink-0 bg-surface border-r border-border p-space-md flex flex-col justify-between gap-space-lg">
        <div className="flex flex-col gap-space-lg">
          <div className="flex flex-col gap-space-md">
            <div className="px-space-xs pt-space-xs flex items-center justify-between gap-space-sm">
              <BrandMark size="sm" subtitle={strings.brand.adminPortal} />
            </div>
            {profile?.platformAdmin ? (
              <div className="px-space-xs">
                <StatusChip label={strings.nav.platformAdminBadge} tone="primary" />
              </div>
            ) : null}
            <SchoolSwitcher />
          </div>

          <nav aria-label={strings.brand.adminPortal} className="flex flex-col gap-space-md">
            {navGroups.map((group) => (
              <div key={group.label} className="flex flex-col gap-space-xs">
                <span className="px-space-sm text-label-sm text-text-muted uppercase tracking-wide">
                  {group.label}
                </span>
                {group.items.map(({ to, label, Icon, end }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      `min-h-touch px-space-sm py-space-sm rounded-control flex items-center gap-space-sm transition-colors duration-state-change border ${
                        isActive
                          ? 'bg-primary-soft border-primary/20 text-primary text-label-lg'
                          : 'border-surface text-text-muted hover:bg-background hover:text-text text-body-medium'
                      }`
                    }
                  >
                    <Icon className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                    <span className="truncate">{label}</span>
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
        </div>

        <div className="pt-space-md border-t border-border flex flex-col gap-space-sm">
          <a
            href={getAndroidApkDownloadUrl()}
            download={ANDROID_APK_FILENAME}
            className="w-full min-h-touch px-space-sm py-space-sm rounded-control border border-primary/25 bg-primary-soft/50 text-primary hover:bg-primary-soft flex items-center justify-center gap-space-sm text-label-md transition-colors duration-state-change"
          >
            <Smartphone className="w-space-md h-space-md shrink-0" aria-hidden="true" />
            <span>{strings.mobileApp.sidebarButton}</span>
          </a>
          <div className="px-space-xs flex items-center gap-space-sm">
            <div
              className="w-space-xl h-space-xl rounded-pill bg-primary-soft text-primary text-label-md flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              {userInitials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-label-md text-text truncate">{profile?.displayName ?? ''}</p>
              <p className="text-label-md text-text-muted truncate">{profile?.email ?? ''}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="w-full min-h-touch px-space-sm py-space-sm rounded-control border border-border bg-surface text-text-muted hover:text-text hover:bg-background flex items-center justify-center gap-space-sm text-label-md transition-colors duration-state-change"
          >
            <LogOut className="w-space-md h-space-md shrink-0" aria-hidden="true" />
            <span>{strings.common.signOut}</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-surface border-b border-border px-space-xl py-space-md flex flex-wrap items-center justify-between gap-space-md">
          <div className="flex flex-wrap items-center gap-space-sm min-w-0">
            {activeSchool ? (
              <div className="flex items-center gap-space-sm min-w-0">
                <span className="font-heading text-heading-sm text-text truncate">
                  {activeSchool.schoolName}
                </span>
                <StatusChip
                  label={strings.schoolStatus[activeSchool.schoolStatus]}
                  tone={
                    activeSchool.schoolStatus === 'active'
                      ? 'success'
                      : activeSchool.schoolStatus === 'pending'
                        ? 'warning'
                        : 'error'
                  }
                />
              </div>
            ) : null}

            {isOffline ? (
              <span className="inline-flex items-center gap-space-xs px-space-sm py-space-xs rounded-pill bg-warning-soft text-on-warning-soft text-label-md">
                <WifiOff className="w-space-md h-space-md" aria-hidden="true" />
                <span>{strings.common.offlineStatus}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-space-xs px-space-sm py-space-xs rounded-pill bg-success-soft text-on-success-soft text-label-md">
                <Radio className="w-space-md h-space-md" aria-hidden="true" />
                <span>{strings.common.liveStatus}</span>
              </span>
            )}

            {useEmulators ? (
              <span className="inline-flex items-center px-space-sm py-space-xs rounded-pill bg-muted-surface text-text-muted text-label-md">
                {strings.common.emulatorMode}
              </span>
            ) : null}
          </div>

          <ThemeSwitcher compact />
        </header>

        <main className="flex-1 p-space-xl flex flex-col gap-space-lg max-w-6xl w-full">
          {isOffline ? <OfflineBanner /> : null}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
