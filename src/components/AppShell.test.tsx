import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../context/ThemeContext';
import { strings } from '../strings/en';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'admin-1' },
    profile: {
      uid: 'admin-1',
      displayName: 'Grace Ndi',
      email: 'admin@daskuul.test',
      platformAdmin: false,
    },
    loading: false,
    redirectError: null,
    clearRedirectError: vi.fn(),
    signInWithEmail: vi.fn(),
    signUpWithEmail: vi.fn(),
    signInWithGoogle: vi.fn(),
    sendPasswordReset: vi.fn(),
    signOut: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('../context/SchoolContext', () => ({
  useSchools: () => ({
    memberships: [
      {
        schoolId: 'school-1',
        schoolName: 'Summit High School',
        schoolStatus: 'active',
        role: 'schoolAdmin',
      },
    ],
    activeSchool: {
      schoolId: 'school-1',
      schoolName: 'Summit High School',
      schoolStatus: 'active',
      role: 'schoolAdmin',
    },
    loading: false,
    error: null,
    isOffline: false,
    selectSchool: vi.fn(),
    retry: vi.fn(),
  }),
}));

import { AppShell } from './AppShell';

function renderShell() {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<div>Dashboard Content</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  );
}

describe('AppShell responsive mobile drawer', () => {
  it('opens and closes the mobile navigation drawer via menu button, close button, and Escape', async () => {
    const user = userEvent.setup();
    renderShell();

    const menuButton = screen.getByRole('button', { name: strings.nav.openMenu });
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Open mobile drawer
    await user.click(menuButton);
    expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    const dialog = screen.getByRole('dialog', { name: strings.brand.adminPortal });
    expect(dialog).toBeInTheDocument();

    // Close via close button inside drawer
    const closeButton = screen.getByRole('button', { name: strings.nav.closeMenu });
    await user.click(closeButton);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');

    // Re-open and close via Escape key
    await user.click(menuButton);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
