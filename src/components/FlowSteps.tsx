import { Check } from 'lucide-react';

export interface FlowStepItem {
  readonly number: number;
  readonly title: string;
  readonly description: string;
  readonly status?: 'done' | 'current' | 'upcoming';
  readonly onClick?: () => void;
}

export function FlowSteps({
  steps,
  ariaLabel,
}: {
  readonly steps: readonly FlowStepItem[];
  readonly ariaLabel: string;
}) {
  return (
    <nav
      aria-label={ariaLabel}
      className="grid grid-cols-1 md:grid-cols-3 gap-space-sm"
    >
      {steps.map((step) => {
        const status = step.status ?? 'upcoming';
        const isCurrent = status === 'current';
        const isDone = status === 'done';

        const cardClasses = isCurrent
          ? 'bg-primary-soft/50 border-primary/30'
          : isDone
            ? 'bg-surface border-border'
            : 'bg-surface border-border';

        const badgeClasses = isDone
          ? 'bg-success-soft text-success border border-success/20'
          : isCurrent
            ? 'bg-primary text-on-primary'
            : 'bg-muted-surface text-text-muted';

        const inner = (
          <div className="flex items-start gap-space-sm text-left">
            <span
              className={`w-space-lg h-space-lg rounded-pill text-label-sm flex items-center justify-center shrink-0 tabular-nums ${badgeClasses}`}
              aria-hidden="true"
            >
              {isDone ? <Check className="w-space-md h-space-md" /> : step.number}
            </span>
            <div className="flex flex-col gap-space-xs min-w-0">
              <span className="text-label-lg text-text leading-snug">{step.title}</span>
              <span className="text-label-md text-text-muted leading-snug">
                {step.description}
              </span>
            </div>
          </div>
        );

        if (step.onClick) {
          return (
            <button
              key={step.number}
              type="button"
              onClick={step.onClick}
              className={`rounded-card border p-space-md transition-colors duration-state-change hover:border-primary/40 hover:bg-primary-soft/30 ${cardClasses}`}
            >
              {inner}
            </button>
          );
        }

        return (
          <div
            key={step.number}
            className={`rounded-card border p-space-md ${cardClasses}`}
          >
            {inner}
          </div>
        );
      })}
    </nav>
  );
}
