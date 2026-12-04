import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemeMode } from '../context/ThemeContext';
import { strings } from '../strings/en';

const OPTIONS: Array<{ value: ThemeMode; label: string; Icon: typeof Sun }> = [
  { value: 'light', label: strings.theme.light, Icon: Sun },
  { value: 'dark', label: strings.theme.dark, Icon: Moon },
  { value: 'system', label: strings.theme.system, Icon: Monitor },
];

export function ThemeSwitcher({ compact = false }: { compact?: boolean }) {
  const { mode, setMode } = useTheme();

  return (
    <div
      role="radiogroup"
      aria-label={strings.theme.label}
      className="inline-flex items-center rounded-control bg-background border border-border p-space-xs gap-space-xs max-w-full"
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const selected = mode === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={selected}
            title={label}
            onClick={() => setMode(value)}
            className={`inline-flex items-center justify-center gap-space-xs rounded-sm transition-colors duration-state-change min-h-touch ${
              compact ? 'px-space-sm py-space-xs' : 'px-space-sm sm:px-space-md py-space-sm'
            } ${
              selected
                ? 'bg-primary-soft text-primary text-label-sm'
                : 'text-text-muted hover:text-text text-label-md'
            }`}
          >
            <Icon className="w-space-md h-space-md shrink-0" aria-hidden="true" />
            <span className={compact ? 'sr-only sm:not-sr-only' : undefined}>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
