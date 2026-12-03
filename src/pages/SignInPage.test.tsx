import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../context/ThemeContext';
import { strings } from '../strings/en';

const mockSignInWithEmail = vi.fn().mockResolvedValue(undefined);
const mockSignUpWithEmail = vi.fn().mockResolvedValue(undefined);
const mockSignInWithGoogle = vi.fn().mockResolvedValue(undefined);
const mockSendPasswordReset = vi.fn().mockResolvedValue(undefined);

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: null,
    profile: null,
    loading: false,
    redirectError: null,
    clearRedirectError: vi.fn(),
    signInWithEmail: mockSignInWithEmail,
    signUpWithEmail: mockSignUpWithEmail,
    signInWithGoogle: mockSignInWithGoogle,
    sendPasswordReset: mockSendPasswordReset,
    signOut: vi.fn(),
  }),
}));

import { SignInPage } from './SignInPage';

describe('SignInPage', () => {
  it('renders Daskuul wordmark, Google sign-in, and validates empty email/password', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <SignInPage />
      </ThemeProvider>
    );

    expect(screen.getByText(strings.brand.name)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: strings.auth.continueWithGoogle })
    ).toBeInTheDocument();
    const apkLink = screen.getByRole('link', { name: strings.mobileApp.downloadButton });
    expect(apkLink).toHaveAttribute('download', 'daskuul-app.apk');

    await user.click(screen.getByRole('button', { name: strings.auth.signInButton }));
    expect(screen.getByRole('alert')).toHaveTextContent(strings.auth.missingCredentials);

    await user.type(screen.getByLabelText(strings.auth.emailLabel), 'admin@daskuul.test');
    await user.type(screen.getByLabelText(strings.auth.passwordLabel), 'secret123');
    await user.click(screen.getByRole('button', { name: strings.auth.signInButton }));
    expect(mockSignInWithEmail).toHaveBeenCalledWith('admin@daskuul.test', 'secret123');
  });

  it('switches to Create account mode, validates fields, and creates an account', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <SignInPage />
      </ThemeProvider>
    );

    await user.click(screen.getByRole('button', { name: strings.auth.createAccountToggle }));
    expect(screen.getByLabelText(strings.auth.fullNameLabel)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: strings.auth.signUpButton }));
    expect(screen.getByRole('alert')).toHaveTextContent(strings.auth.missingSignUpFields);

    await user.type(screen.getByLabelText(strings.auth.fullNameLabel), 'John Fon');
    await user.type(screen.getByLabelText(strings.auth.emailLabel), 'john@school.cm');
    await user.type(screen.getByLabelText(strings.auth.passwordLabel), 'secret123');
    await user.click(screen.getByRole('button', { name: strings.auth.signUpButton }));
    expect(mockSignUpWithEmail).toHaveBeenCalledWith('john@school.cm', 'secret123', 'John Fon');
  });
});
