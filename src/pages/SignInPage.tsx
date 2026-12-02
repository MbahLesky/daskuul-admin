import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  School,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { useAuth } from '../context/AuthContext';
import { mapAuthError } from '../firebase/auth';
import { useEmulators } from '../firebase/config';
import { getWebDemoAccounts, type DemoAccount } from '../firebase/demoAccounts';
import { strings } from '../strings/en';

export function SignInPage() {
  const { signInWithEmail, signInWithGoogle, sendPasswordReset } = useAuth();
  const demoAccounts = getWebDemoAccounts();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleEmailSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    if (resetMode) {
      if (!email.trim()) {
        setErrorMessage(strings.auth.missingEmailForReset);
        return;
      }
      setSubmitting(true);
      try {
        await sendPasswordReset(email);
        setInfoMessage(strings.auth.resetSent);
      } catch (err) {
        setErrorMessage(mapAuthError(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setErrorMessage(strings.auth.missingCredentials);
      return;
    }

    setSubmitting(true);
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setErrorMessage(mapAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMessage(mapAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoSignIn = async (account: DemoAccount) => {
    setErrorMessage(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      await signInWithEmail(account.email, account.password);
    } catch (err) {
      setErrorMessage(mapAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-text flex flex-col justify-between p-space-lg">
      <header className="max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-space-md">
        <div className="flex items-center gap-space-sm">
          <BrandMark size="sm" subtitle={strings.brand.adminPortal} />
          {useEmulators ? (
            <span className="px-space-sm py-space-xs rounded-pill bg-muted-surface text-text-muted text-label-md">
              {strings.common.emulatorMode}
            </span>
          ) : null}
        </div>
        <ThemeSwitcher compact />
      </header>

      <main className="flex-1 flex items-center justify-center py-space-xl">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-space-xl items-center">
          {/* Left Hero Column (simple 3-step explanation) */}
          <section className="lg:col-span-6 flex flex-col gap-space-lg">
            <div className="flex flex-col gap-space-sm">
              <div>
                <span className="inline-flex items-center px-space-sm py-space-xs rounded-pill bg-primary-soft text-primary text-label-md">
                  {strings.signInHero.badge}
                </span>
              </div>
              <h2 className="font-heading text-heading-xl text-text">
                {strings.signInHero.heading}
              </h2>
              <p className="text-body-lg text-text-muted">{strings.signInHero.subtitle}</p>
            </div>

            <ol className="flex flex-col gap-space-sm">
              {strings.signInHero.steps.map((step, index) => (
                <li
                  key={step.title}
                  className="bg-surface border border-border rounded-card p-space-md shadow-sm flex items-start gap-space-md"
                >
                  <span
                    className="w-space-xl h-space-xl rounded-control bg-primary-soft text-primary font-heading text-heading-sm flex items-center justify-center shrink-0 tabular-nums"
                    aria-hidden="true"
                  >
                    {index + 1}
                  </span>
                  <div className="flex flex-col gap-space-xs">
                    <span className="text-label-lg text-text">{step.title}</span>
                    <span className="text-body-md text-text-muted">{step.description}</span>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {/* Right Sign-In Card */}
          <section
            aria-labelledby="sign-in-heading"
            className="lg:col-span-6 w-full max-w-md lg:max-w-none mx-auto bg-surface border border-border rounded-card p-space-xl shadow-sm flex flex-col gap-space-lg"
          >
            <div className="flex flex-col gap-space-xs">
              <h1 id="sign-in-heading" className="font-heading text-heading-lg text-text">
                {resetMode ? strings.auth.resetTitle : strings.auth.title}
              </h1>
              <p className="text-body-md text-text-muted">
                {resetMode ? strings.auth.resetSubtitle : strings.auth.subtitle}
              </p>
            </div>

            {isOffline ? (
              <div
                role="status"
                className="rounded-control bg-warning-soft text-on-warning-soft px-space-md py-space-sm flex items-center gap-space-sm"
              >
                <WifiOff className="w-space-md h-space-md shrink-0" aria-hidden="true" />
                <span className="text-label-md">{strings.common.offlineBanner}</span>
              </div>
            ) : null}

            {errorMessage ? (
              <div
                role="alert"
                className="rounded-control bg-error-soft text-on-error-soft px-space-md py-space-sm text-label-md"
              >
                {errorMessage}
              </div>
            ) : null}

            {infoMessage ? (
              <div
                role="status"
                className="rounded-control bg-success-soft text-on-success-soft px-space-md py-space-sm text-label-md"
              >
                {infoMessage}
              </div>
            ) : null}

            {!resetMode ? (
              <>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleGoogleSignIn()}
                  className="w-full min-h-touch px-space-lg py-space-sm rounded-control bg-surface border border-border text-primary text-label-lg hover:bg-primary-soft hover:border-primary/40 disabled:opacity-60 transition-colors duration-state-change flex items-center justify-center gap-space-sm"
                >
                  <span>{strings.auth.continueWithGoogle}</span>
                </button>

                <div className="flex items-center gap-space-sm" role="separator">
                  <div className="flex-1 h-px bg-border" />
                  <span className="text-label-md text-text-muted">{strings.auth.orDivider}</span>
                  <div className="flex-1 h-px bg-border" />
                </div>
              </>
            ) : null}

            <form
              onSubmit={(event) => void handleEmailSubmit(event)}
              className="flex flex-col gap-space-md"
            >
              <div className="flex flex-col gap-space-xs">
                <label htmlFor="admin-email" className="text-label-md text-text">
                  {strings.auth.emailLabel}
                </label>
                <input
                  id="admin-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={strings.auth.emailPlaceholder}
                  className="w-full min-h-touch px-space-md py-space-sm rounded-control bg-background border border-border text-body-md text-text placeholder:text-text-muted focus:outline-none focus:border-primary"
                />
              </div>

              {!resetMode ? (
                <div className="flex flex-col gap-space-xs">
                  <label htmlFor="admin-password" className="text-label-md text-text">
                    {strings.auth.passwordLabel}
                  </label>
                  <div className="relative">
                    <input
                      id="admin-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder={strings.auth.passwordPlaceholder}
                      className="w-full min-h-touch pl-space-md pr-space-xxl py-space-sm rounded-control bg-background border border-border text-body-md text-text placeholder:text-text-muted focus:outline-none focus:border-primary"
                    />
                    <button
                      type="button"
                      aria-label={
                        showPassword ? strings.auth.hidePassword : strings.auth.showPassword
                      }
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-0 top-0 min-w-touch min-h-touch flex items-center justify-center text-text-muted hover:text-text"
                    >
                      {showPassword ? (
                        <EyeOff className="w-space-md h-space-md" aria-hidden="true" />
                      ) : (
                        <Eye className="w-space-md h-space-md" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary text-label-lg hover:bg-primary-hover active:bg-primary-pressed disabled:bg-primary-disabled transition-colors duration-state-change flex items-center justify-center gap-space-sm"
              >
                {submitting ? (
                  <Loader2 className="w-space-md h-space-md animate-spin" aria-hidden="true" />
                ) : null}
                <span>
                  {submitting
                    ? strings.auth.signingIn
                    : resetMode
                      ? strings.auth.resetButton
                      : strings.auth.signInButton}
                </span>
              </button>

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setResetMode((prev) => !prev);
                    setErrorMessage(null);
                    setInfoMessage(null);
                  }}
                  className="min-h-touch px-space-sm text-label-lg text-primary hover:underline"
                >
                  {resetMode ? strings.auth.backToSignIn : strings.auth.forgotPassword}
                </button>
              </div>
            </form>

            {!resetMode && demoAccounts.length > 0 ? (
              <div className="pt-space-md border-t border-border flex flex-col gap-space-sm">
                <div className="flex flex-col gap-space-xs">
                  <h2 className="font-heading text-heading-sm text-text">
                    {strings.auth.demoModeTitle}
                  </h2>
                  <p className="text-body-md text-text-muted">{strings.auth.demoModeSubtitle}</p>
                </div>
                <div className="flex flex-col gap-space-sm">
                  {demoAccounts.map((acc) => {
                    const Icon = acc.id === 'platformAdmin' ? ShieldCheck : School;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleDemoSignIn(acc)}
                        className="w-full min-h-touch p-space-md rounded-control bg-background border border-border text-left hover:bg-primary-soft/50 hover:border-primary/40 disabled:opacity-60 transition-colors duration-state-change flex items-center gap-space-md"
                      >
                        <div
                          className="w-space-xl h-space-xl rounded-control bg-primary-soft text-primary flex items-center justify-center shrink-0"
                          aria-hidden="true"
                        >
                          <Icon className="w-space-md h-space-md" />
                        </div>
                        <div className="flex flex-col flex-1 min-w-0">
                          <span className="text-label-lg text-text">
                            {strings.auth[acc.labelKey]}
                          </span>
                          <span className="text-label-md text-text-muted truncate">
                            {strings.auth[acc.subtitleKey]}
                          </span>
                        </div>
                        <ArrowRight
                          className="w-space-md h-space-md text-primary shrink-0"
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </section>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-label-md text-text-muted">
        {strings.brand.tagline}
      </footer>
    </div>
  );
}
