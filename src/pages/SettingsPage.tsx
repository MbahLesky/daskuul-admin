import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Palette, Settings, UserCircle } from 'lucide-react';
import { MobileAppDownloadCard } from '../components/MobileAppDownloadCard';
import { PageHeader } from '../components/PageHeader';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { useAuth } from '../context/AuthContext';
import { useSchools } from '../context/SchoolContext';
import { saveSchoolSettings } from '../firebase/adminOps';
import type { AuditActor } from '../firebase/batch';
import { useEmulators } from '../firebase/config';
import { useSchoolWorkspace } from '../hooks/useSchoolWorkspace';
import { strings } from '../strings/en';
import { DEFAULT_SCHOOL_SETTINGS } from '../types/converters';
import type {
  AssessmentType,
  AttendanceMode,
  MarkVisibility,
  SchoolSettings,
} from '../types/models';

const ALL_ASSESSMENT_TYPES: readonly AssessmentType[] = ['quiz', 'test', 'exam'];

export function SettingsPage() {
  const { user, profile } = useAuth();
  const { activeSchool } = useSchools();
  const { data: workspace } = useSchoolWorkspace(activeSchool?.schoolId ?? null);

  const [settingsDraft, setSettingsDraft] = useState<SchoolSettings>(DEFAULT_SCHOOL_SETTINGS);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (workspace.school) {
      setSettingsDraft(workspace.school.settings);
    }
  }, [workspace.school]);

  const actor = useMemo<AuditActor | null>(() => {
    if (!user || !activeSchool) return null;
    return {
      uid: user.uid,
      role: profile?.platformAdmin ? 'platformAdmin' : activeSchool.role,
    };
  }, [user, activeSchool, profile]);

  const canWrite = Boolean(
    workspace.school &&
      activeSchool?.role === 'schoolAdmin' &&
      activeSchool.schoolStatus === 'active' &&
      actor
  );

  const toggleCountedType = (type: AssessmentType) => {
    setSettingsDraft((prev) => {
      const exists = prev.countedTypes.includes(type);
      const next = exists
        ? prev.countedTypes.filter((t) => t !== type)
        : [...prev.countedTypes, type];
      return { ...prev, countedTypes: next };
    });
  };

  const handleSaveSettings = async () => {
    if (!workspace.school || !actor || !canWrite) return;
    setErrorMsg(null);
    setSavedNotice(null);
    if (settingsDraft.countedTypes.length === 0) {
      setErrorMsg(strings.schoolSettings.countedTypesError);
      return;
    }
    setSaving(true);
    try {
      await saveSchoolSettings(workspace.school, settingsDraft, actor);
      setSavedNotice(strings.schoolSettings.savedNotice);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-space-lg">
      <PageHeader
        icon={Settings}
        title={strings.nav.settings}
        subtitle={strings.schoolSettings.subtitle}
      />

      {workspace.school ? (
        <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg shadow-sm flex flex-col gap-space-lg">
          <div className="flex flex-col gap-space-xs">
            <h2 className="font-heading text-heading-md text-text">
              {strings.schoolSettings.title}
            </h2>
            <p className="text-body-md text-text-muted">{workspace.school.name}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
            <div className="flex flex-col gap-space-xs">
              <label htmlFor="settings-att-mode" className="text-label-lg text-text">
                {strings.schoolSettings.attendanceModeLabel}
              </label>
              <select
                id="settings-att-mode"
                disabled={!canWrite}
                value={settingsDraft.attendanceMode}
                onChange={(e) =>
                  setSettingsDraft((p) => ({
                    ...p,
                    attendanceMode: e.target.value as AttendanceMode,
                  }))
                }
                className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
              >
                <option value="off">{strings.schoolSettings.attendanceModes.off}</option>
                <option value="optional">{strings.schoolSettings.attendanceModes.optional}</option>
                <option value="required">{strings.schoolSettings.attendanceModes.required}</option>
              </select>
            </div>

            <div className="flex flex-col gap-space-xs">
              <label htmlFor="settings-mark-vis" className="text-label-lg text-text">
                {strings.schoolSettings.markVisibilityLabel}
              </label>
              <select
                id="settings-mark-vis"
                disabled={!canWrite}
                value={settingsDraft.markVisibility}
                onChange={(e) =>
                  setSettingsDraft((p) => ({
                    ...p,
                    markVisibility: e.target.value as MarkVisibility,
                  }))
                }
                className="min-h-touch px-space-sm py-space-xs rounded-control bg-background border border-border text-body-md text-text"
              >
                <option value="onSubmit">{strings.schoolSettings.markVisibilities.onSubmit}</option>
                <option value="onPublish">
                  {strings.schoolSettings.markVisibilities.onPublish}
                </option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-space-sm cursor-pointer">
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={settingsDraft.showRank}
              onChange={(e) =>
                setSettingsDraft((p) => ({ ...p, showRank: e.target.checked }))
              }
              className="w-space-md h-space-md rounded-sm border-border text-primary"
            />
            <span className="text-body-medium text-text">
              {strings.schoolSettings.showRankLabel}
            </span>
          </label>

          <div className="flex flex-col gap-space-sm">
            <span className="text-label-lg text-text">
              {strings.schoolSettings.countedTypesLabel}
            </span>
            <div className="flex flex-wrap gap-space-md">
              {ALL_ASSESSMENT_TYPES.map((type) => (
                <label
                  key={type}
                  className="flex items-center gap-space-sm cursor-pointer px-space-md py-space-sm rounded-control bg-background border border-border"
                >
                  <input
                    type="checkbox"
                    disabled={!canWrite}
                    checked={settingsDraft.countedTypes.includes(type)}
                    onChange={() => toggleCountedType(type)}
                    className="w-space-md h-space-md rounded-sm border-border text-primary"
                  />
                  <span className="text-body-md text-text">
                    {strings.marks.assessmentTypes[type]}
                  </span>
                </label>
              ))}
            </div>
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

          {savedNotice ? (
            <div
              role="status"
              className="bg-success-soft text-on-success-soft rounded-control p-space-md flex items-center gap-space-sm"
            >
              <CheckCircle2 className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <p className="text-body-md">{savedNotice}</p>
            </div>
          ) : null}

          {canWrite ? (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveSettings()}
                className="w-full sm:w-auto min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled text-label-lg"
              >
                {saving ? strings.common.saving : strings.schoolSettings.saveButton}
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
        <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg shadow-sm flex flex-col gap-space-md">
          <div className="flex items-start gap-space-sm">
            <div
              className="w-space-xl h-space-xl rounded-control bg-primary-soft text-primary flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <Palette className="w-space-md h-space-md" />
            </div>
            <div className="flex flex-col gap-space-xs min-w-0">
              <h2 className="font-heading text-heading-md text-text">{strings.theme.label}</h2>
              <p className="text-body-md text-text-muted">{strings.theme.description}</p>
            </div>
          </div>
          <div>
            <ThemeSwitcher />
          </div>
        </section>

        <section className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg shadow-sm flex flex-col gap-space-md">
          <div className="flex items-start gap-space-sm">
            <div
              className="w-space-xl h-space-xl rounded-control bg-primary-soft text-primary flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <UserCircle className="w-space-md h-space-md" />
            </div>
            <div className="flex flex-col gap-space-xs min-w-0">
              <h2 className="font-heading text-heading-md text-text">
                {strings.shell.accountSectionTitle}
              </h2>
              <p className="text-body-medium text-text truncate">{profile?.displayName ?? ''}</p>
              <p className="text-label-md text-text-muted truncate">{profile?.email ?? ''}</p>
              {useEmulators ? (
                <p className="text-label-md text-text-muted">{strings.common.emulatorMode}</p>
              ) : null}
            </div>
          </div>
        </section>
      </div>

      <MobileAppDownloadCard />
    </div>
  );
}
