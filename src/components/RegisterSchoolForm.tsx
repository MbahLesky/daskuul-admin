import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, School } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSchools } from '../context/SchoolContext';
import { registerSchool } from '../firebase/schoolData';
import { strings } from '../strings/en';
import type { SchoolSection, SectionType, TeachingModel } from '../types/models';

const ALL_SECTION_TYPES: readonly SectionType[] = [
  'nursery',
  'primary',
  'secondary',
  'highSchool',
];

function defaultModelFor(section: SectionType): TeachingModel {
  return section === 'nursery' || section === 'primary' ? 'classTeacher' : 'subjectTeacher';
}

export function RegisterSchoolForm({ onRegistered }: { onRegistered?: (schoolId: string) => void }) {
  const { user, profile } = useAuth();
  const { selectSchool, retry } = useSchools();

  const [name, setName] = useState('');
  const [sections, setSections] = useState<SchoolSection[]>([
    { type: 'secondary', teachingModel: 'subjectTeacher' },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const toggleSection = (type: SectionType) => {
    setSections((prev) => {
      const exists = prev.some((s) => s.type === type);
      if (exists) {
        return prev.filter((s) => s.type !== type);
      }
      return [...prev, { type, teachingModel: defaultModelFor(type) }];
    });
  };

  const setTeachingModel = (type: SectionType, teachingModel: TeachingModel) => {
    setSections((prev) =>
      prev.map((s) => (s.type === type ? { ...s, teachingModel } : s))
    );
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setError(null);
    setSuccessMessage(null);

    if (name.trim().length === 0) {
      setError(strings.setup.schoolStep.errorNameRequired);
      return;
    }
    if (sections.length === 0) {
      setError(strings.setup.schoolStep.errorSectionRequired);
      return;
    }

    setSubmitting(true);
    try {
      const isPlatformAdmin = profile?.platformAdmin === true;
      const schoolId = await registerSchool({
        name,
        sections,
        uid: user.uid,
        isPlatformAdmin,
      });
      setName('');
      setSuccessMessage(
        isPlatformAdmin
          ? strings.shell.registerActiveSuccess
          : strings.shell.registerPendingSuccess
      );
      selectSchool(schoolId);
      retry();
      onRegistered?.(schoolId);
    } catch (err) {
      setError(err instanceof Error ? err.message : strings.common.genericError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg flex flex-col gap-space-lg"
    >
      <div className="flex items-start gap-space-sm">
        <div className="w-space-xl h-space-xl rounded-control bg-primary-soft text-primary flex items-center justify-center shrink-0">
          <School className="w-space-md h-space-md" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-space-xs">
          <h2 className="font-heading text-heading-md text-text">
            {strings.shell.registerFormTitle}
          </h2>
          <p className="text-body-md text-text-muted">{strings.shell.registerFormSubtitle}</p>
        </div>
      </div>

      <div className="flex flex-col gap-space-xs">
        <label htmlFor="register-school-name" className="text-label-lg text-text">
          {strings.setup.schoolStep.schoolNameLabel}
        </label>
        <input
          id="register-school-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={strings.setup.schoolStep.schoolNamePlaceholder}
          className="min-h-touch px-space-md py-space-sm rounded-control bg-background border border-border text-body-md text-text focus:border-primary focus:outline-none"
        />
      </div>

      <div className="flex flex-col gap-space-sm">
        <div>
          <p className="text-label-lg text-text">{strings.setup.schoolStep.sectionsHeading}</p>
          <p className="text-label-md text-text-muted">{strings.setup.schoolStep.sectionsHelp}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-space-sm">
          {ALL_SECTION_TYPES.map((type) => {
            const active = sections.find((s) => s.type === type);
            return (
              <div
                key={type}
                className={`rounded-control border p-space-md flex flex-col gap-space-sm transition-colors duration-state-change ${
                  active ? 'bg-primary-soft border-primary' : 'bg-background border-border'
                }`}
              >
                <label className="flex items-center gap-space-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(active)}
                    onChange={() => toggleSection(type)}
                    className="w-space-md h-space-md rounded-sm border-border text-primary"
                  />
                  <span className="text-label-lg text-text">{strings.sections[type]}</span>
                </label>

                {active ? (
                  <div className="flex flex-col gap-space-xs">
                    <label
                      htmlFor={`register-model-${type}`}
                      className="text-label-md text-text-muted"
                    >
                      {strings.setup.schoolStep.teachingModelLabel}
                    </label>
                    <select
                      id={`register-model-${type}`}
                      value={active.teachingModel}
                      onChange={(e) =>
                        setTeachingModel(type, e.target.value as TeachingModel)
                      }
                      className="min-h-touch px-space-sm py-space-xs rounded-control bg-surface border border-border text-body-md text-text"
                    >
                      <option value="classTeacher">{strings.teachingModels.classTeacher}</option>
                      <option value="subjectTeacher">
                        {strings.teachingModels.subjectTeacher}
                      </option>
                    </select>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="bg-error-soft text-on-error-soft rounded-control p-space-md flex items-center gap-space-sm"
        >
          <AlertCircle className="w-space-md h-space-md shrink-0" aria-hidden="true" />
          <p className="text-body-md">{error}</p>
        </div>
      ) : null}

      {successMessage ? (
        <div
          role="status"
          className="bg-success-soft text-on-success-soft rounded-control p-space-md flex items-center gap-space-sm"
        >
          <CheckCircle2 className="w-space-md h-space-md shrink-0" aria-hidden="true" />
          <p className="text-body-md">{successMessage}</p>
        </div>
      ) : null}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={submitting}
          className="w-full sm:w-auto min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:bg-primary-disabled text-label-lg transition-colors duration-state-change"
        >
          {submitting ? strings.shell.registering : strings.shell.registerSubmitButton}
        </button>
      </div>
    </form>
  );
}
