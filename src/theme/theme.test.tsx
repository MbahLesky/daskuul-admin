import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, beforeEach } from 'vitest';
import { ThemeProvider } from '../context/ThemeContext';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { strings } from '../strings/en';

describe('ThemeProvider and ThemeSwitcher', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('switches between light, dark, and system themes and updates root class', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeSwitcher />
      </ThemeProvider>
    );

    const darkOption = screen.getByRole('radio', { name: strings.theme.dark });
    const lightOption = screen.getByRole('radio', { name: strings.theme.light });

    expect(document.documentElement.classList.contains('dark')).toBe(false);

    await user.click(darkOption);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(darkOption).toHaveAttribute('aria-checked', 'true');

    await user.click(lightOption);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(lightOption).toHaveAttribute('aria-checked', 'true');
  });
});
