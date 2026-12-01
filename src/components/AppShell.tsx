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
  Users,
  WifiOff,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSchools } from '../context/SchoolContext';
import { useEmulators } from '../firebase/config';
import { strings } from '../strings/en';
import { SchoolSwitcher } from './SchoolSwitcher';
import { OfflineBanner } from './StatusState';
import { ThemeSwitcher } from './ThemeSwitcher';

export function AppShell() {
  const { profile, signOut } = useAuth();
  const { isOffline } = useSchools();

  const navItems = [
    { to: '/', label: strings.nav.dashboard, Icon: LayoutDashboard, end: true },
    { to: '/users', label: strings.nav.users, Icon: Users, end: false },
    { to: '/setup', label: strings.nav.setup, Icon: ListChecks, end: false },
    { to: '/marks', label: strings.nav.marks, Icon: Edit3, end: false },
    { to: '/report-cards', label: strings.nav.reportCards, Icon: FileText, end: false },
    { to: '/attendance', label: strings.nav.attendance, Icon: ClipboardCheck, end: false },
    { to: '/csv', label: strings.nav.csv, Icon: FileSpreadsheet, end: false },
    { to: '/settings', label: strings.nav.settings, Icon: Settings, end: false },
    { to: '/audit-log', label: strings.nav.auditLog, Icon: History, end: false },
    ...(profile?.platformAdmin
      ? [
          {
            to: '/platform/schools',
            label: strings.nav.platformSchools,
            Icon: Building2,
            end: false,
          },
        ]
      : []),
  ];

  return (
    <div className="min-h-screen flex bg-background text-text">
      <aside className="w-sidebar shrink-0 bg-surface border-r border-border p-space-md flex flex-col justify-between gap-space-lg">
        <div className="flex flex-col gap-space-lg">
          <div className="flex flex-col gap-space-md">
            <div className="px-space-sm pt-space-xs flex items-center justify-between gap-space-sm">
              <span className="font-heading text-heading-md text-text">{strings.brand.name}</span>
              {profile?.platformAdmin ? (
                <span className="px-space-sm py-space-xs rounded-pill bg-primary-soft text-primary text-label-md">
                  {strings.nav.platformAdminBadge}
                </span>
              ) : null}
            </div>
            <SchoolSwitcher />
          </div>

          <nav aria-label={strings.brand.adminPortal} className="flex flex-col gap-space-xs">
            {navItems.map(({ to, label, Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `min-h-touch px-space-sm py-space-sm rounded-control flex items-center gap-space-sm transition-colors duration-state-change ${
                    isActive
                      ? 'bg-primary-soft text-primary text-label-lg'
                      : 'text-text-muted hover:bg-background hover:text-text text-body-medium'
                  }`
                }
              >
                <Icon className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="pt-space-md border-t border-border flex flex-col gap-space-sm">
          <div className="px-space-sm">
            <p className="text-label-md text-text truncate">{profile?.displayName ?? ''}</p>
            <p className="text-label-md text-text-muted truncate">{profile?.email ?? ''}</p>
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
          <div className="flex items-center gap-space-sm">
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
