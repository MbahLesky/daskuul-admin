import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { LoadingState } from './components/StatusState';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SchoolProvider } from './context/SchoolContext';
import { ThemeProvider } from './context/ThemeContext';
import { AttendancePage } from './pages/AttendancePage';
import { AuditLogPage } from './pages/AuditLogPage';
import { CsvHubPage } from './pages/CsvHubPage';
import { DashboardPage } from './pages/DashboardPage';
import { MarksPage } from './pages/MarksPage';
import { PlatformSchoolsPage } from './pages/PlatformSchoolsPage';
import { ReportCardsPage } from './pages/ReportCardsPage';
import { SettingsPage } from './pages/SettingsPage';
import { SetupWizardPage } from './pages/SetupWizardPage';
import { SignInPage } from './pages/SignInPage';
import { UsersPage } from './pages/UsersPage';

function AppRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-space-lg">
        <LoadingState />
      </div>
    );
  }

  return (
    <Routes>
      <Route
        path="/sign-in"
        element={user ? <Navigate to="/" replace /> : <SignInPage />}
      />
      <Route
        path="/"
        element={user ? <AppShell /> : <Navigate to="/sign-in" replace />}
      >
        <Route index element={<DashboardPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="setup" element={<SetupWizardPage />} />
        <Route path="marks" element={<MarksPage />} />
        <Route path="report-cards" element={<ReportCardsPage />} />
        <Route path="attendance" element={<AttendancePage />} />
        <Route path="csv" element={<CsvHubPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="audit-log" element={<AuditLogPage />} />
        <Route path="platform/schools" element={<PlatformSchoolsPage />} />
      </Route>
      <Route path="*" element={<Navigate to={user ? '/' : '/sign-in'} replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SchoolProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </SchoolProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
