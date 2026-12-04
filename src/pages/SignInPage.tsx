import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  School,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { GoogleMark } from '../components/GoogleMark';
import { MobileAppDownloadCard } from '../components/MobileAppDownloadCard';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { useAuth } from '../context/AuthContext';
import { mapAuthError } from '../firebase/auth';
import { useEmulators } from '../firebase/config';
import { getWebDemoAccounts, type DemoAccount } from '../firebase/demoAccounts';
import { strings } from '../strings/en';

type AuthMode = 'signIn' | 'signUp' | 'reset';

export function SignInPage() {
  const {
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    sendPasswordReset,
    redirectError,
    clearRedirectError,
  } = useAuth();
  const demoAccounts = getWebDemoAccounts();
  const [mode, setMode] = useState<AuthMode>('signIn');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submittingAction, setSubmittingAction] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const submitting = submittingAction !== null;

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

  const displayedError = errorMessage ?? redirectError;

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMessage(null);
    setInfoMessage(null);
    clearRedirectError();
  };

  const handleEmailSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);
    clearRedirectError();

    if (mode === 'reset') {
      if (!email.trim()) {
        setErrorMessage(strings.auth.missingEmailForReset);
        return;
      }
      setSubmittingAction('email');
      try {
        await sendPasswordReset(email);
        setInfoMessage(strings.auth.resetSent);
      } catch (err) {
        setErrorMessage(mapAuthError(err));
      } finally {
        setSubmittingAction(null);
      }
      return;
    }

    if (mode === 'signUp') {
      if (!fullName.trim() || !email.trim() || password.length < 6) {
        setErrorMessage(strings.auth.missingSignUpFields);
        return;
      }
      setSubmittingAction('email');
      try {
        await signUpWithEmail(email, password, fullName);
      } catch (err) {
        setErrorMessage(mapAuthError(err));
      } finally {
        setSubmittingAction(null);
      }
      return;
    }

    if (!email.trim() || !password) {
      setErrorMessage(strings.auth.missingCredentials);
      return;
    }

    setSubmittingAction('email');
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setErrorMessage(mapAuthError(err));
    } finally {
      setSubmittingAction(null);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    clearRedirectError();
    setSubmittingAction('google');
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMessage(mapAuthError(err));
    } finally {
      setSubmittingAction(null);
    }
  };

  const handleDemoSignIn = async (account: DemoAccount) => {
    setErrorMessage(null);
    setInfoMessage(null);
    clearRedirectError();
    setSubmittingAction(`demo-${account.id}`);
    try {
      await signInWithEmail(account.email, account.password);
    } catch (err) {
      setErrorMessage(mapAuthError(err));
    } finally {
      setSubmittingAction(null);
    }
  };

  const cardTitle =
    mode === 'reset'
      ? strings.auth.resetTitle
      : mode === 'signUp'
        ? strings.auth.signUpTitle
        : strings.auth.title;

  const cardSubtitle =
    mode === 'reset'
      ? strings.auth.resetSubtitle
      : mode === 'signUp'
        ? strings.auth.signUpSubtitle
        : strings.auth.subtitle;

  const submitLabel =
    mode === 'reset'
      ? strings.auth.resetButton
      : mode === 'signUp'
        ? submittingAction === 'email'
          ? strings.auth.creatingAccount
          : strings.auth.signUpButton
        : submittingAction === 'email'
          ? strings.auth.signingIn
          : strings.auth.signInButton;

  return (
    <div className="min-h-screen bg-background text-text flex flex-col justify-between p-space-md sm:p-space-lg">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-space-sm">
        <div className="flex items-center gap-space-sm min-w-0">
          <BrandMark size="sm" subtitle={strings.brand.adminPortal} />
          {useEmulators ? (
            <span className="hidden sm:inline-flex px-space-sm py-space-xs rounded-pill bg-muted-surface text-text-muted text-label-md">
              {strings.common.emulatorMode}
            </span>
          ) : null}
        </div>
        <ThemeSwitcher compact />
      </header>

      <main className="flex-1 flex items-center justify-center py-space-md sm:py-space-xl">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-space-lg lg:gap-space-xl items-start">
          {/* Left Hero Column + Prominent Quick Demo Sign-In (below Sign-In card on phones) */}
          <section className="order-2 lg:order-1 lg:col-span-6 flex flex-col gap-space-md sm:gap-space-lg">
            <div className="flex flex-col gap-space-sm">
              <div>
                <span className="inline-flex items-center px-space-sm py-space-xs rounded-pill bg-primary-soft text-primary text-label-md">
                  {strings.signInHero.badge}
                </span>
              </div>
              <h2 className="font-heading text-heading-lg sm:text-heading-xl text-text">
                {strings.signInHero.heading}
              </h2>
              <p className="text-body-md sm:text-body-lg text-text-muted">
                {strings.signInHero.subtitle}
              </p>
            </div>

            {demoAccounts.length > 0 ? (
              <div className="bg-surface border border-primary/25 rounded-card p-space-md sm:p-space-lg shadow-sm flex flex-col gap-space-md">
                <div className="flex items-start gap-space-sm">
                  <div
                    className="w-space-xl h-space-xl rounded-control bg-primary-soft text-primary flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    <Sparkles className="w-space-md h-space-md" />
                  </div>
                  <div className="flex flex-col gap-space-xs">
                    <h2 className="font-heading text-heading-sm text-text">
                      {strings.auth.demoModeTitle}
                    </h2>
                    <p className="text-label-md text-text-muted">{strings.auth.demoModeSubtitle}</p>
                  </div>
                </div>
                <div className="flex flex-col gap-space-sm">
                  {demoAccounts.map((acc) => {
                    const Icon = acc.id === 'platformAdmin' ? ShieldCheck : School;
                    const isThisBusy = submittingAction === `demo-${acc.id}`;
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
                          {isThisBusy ? (
                            <Loader2 className="w-space-md h-space-md animate-spin" />
                          ) : (
                            <Icon className="w-space-md h-space-md" />
                          )}
                        </div>
                        <div className="flex flex-col flex-1 min-w-0">
                          <span className="text-label-lg text-text">
                            {strings.auth[acc.labelKey]}
                          </span>
                          <span className="text-label-md text-text-muted truncate">
                            {strings.auth[acc.subtitleKey]}
                          </span>
                          <span className="text-label-md text-primary truncate">{acc.email}</span>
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

            <MobileAppDownloadCard compact />
          </section>

          {/* Right Auth Card (first on phones so users sign in immediately) */}
          <section
            aria-labelledby="sign-in-heading"
            className="order-1 lg:order-2 lg:col-span-6 w-full max-w-md lg:max-w-none mx-auto bg-surface border border-border rounded-card p-space-md sm:p-space-xl shadow-sm flex flex-col gap-space-md sm:gap-space-lg"
          >
            <div className="flex flex-col gap-space-xs">
              <h1 id="sign-in-heading" className="font-heading text-heading-lg text-text">
                {cardTitle}
              </h1>
              <p className="text-body-md text-text-muted">{cardSubtitle}</p>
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

            {displayedError ? (
              <div
                role="alert"
                className="rounded-control bg-error-soft text-on-error-soft px-space-md py-space-sm text-label-md"
              >
                {displayedError}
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

            {mode !== 'reset' ? (
              <>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleGoogleSignIn()}
                  className="w-full min-h-touch px-space-lg py-space-sm rounded-control bg-background border border-border text-text text-label-lg hover:bg-primary-soft/50 hover:border-primary/40 disabled:opacity-60 transition-colors duration-state-change flex items-center justify-center gap-space-sm shadow-sm"
                >
                  {submittingAction === 'google' ? (
                    <Loader2
                      className="w-space-md h-space-md text-primary animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <GoogleMark className="w-space-md h-space-md text-primary" />
                  )}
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
              {mode === 'signUp' ? (
                <div className="flex flex-col gap-space-xs">
                  <label htmlFor="admin-full-name" className="text-label-md text-text">
                    {strings.auth.fullNameLabel}
                  </label>
                  <input
                    id="admin-full-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder={strings.auth.fullNamePlaceholder}
                    className="w-full min-h-touch px-space-md py-space-sm rounded-control bg-background border border-border text-body-md text-text placeholder:text-text-muted focus:outline-none focus:border-primary"
                  />
                </div>
              ) : null}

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

              {mode !== 'reset' ? (
                <div className="flex flex-col gap-space-xs">
                  <label htmlFor="admin-password" className="text-label-md text-text">
                    {strings.auth.passwordLabel}
                  </label>
                  <div className="relative">
                    <input
                      id="admin-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder={
                        mode === 'signUp'
                          ? strings.auth.passwordCreatePlaceholder
                          : strings.auth.passwordPlaceholder
                      }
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
                {submittingAction === 'email' ? (
                  <Loader2 className="w-space-md h-space-md animate-spin" aria-hidden="true" />
                ) : null}
                <span>{submitLabel}</span>
              </button>

              <div className="flex flex-wrap items-center justify-between gap-space-sm pt-space-xs">
                {mode === 'signIn' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="min-h-touch px-space-xs text-label-md text-primary hover:underline"
                    >
                      {strings.auth.forgotPassword}
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('signUp')}
                      className="min-h-touch px-space-xs text-label-md text-primary hover:underline"
                    >
                      {strings.auth.createAccountToggle}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => switchMode('signIn')}
                    className="min-h-touch px-space-xs text-label-md text-primary hover:underline mx-auto"
                  >
                    {strings.auth.backToSignIn}
                  </button>
                )}
              </div>
            </form>
          </section>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-label-md text-text-muted">
        {strings.brand.tagline}
      </footer>
    </div>
  );
}
