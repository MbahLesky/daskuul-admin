import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export function PageHeader({
  icon: Icon,
  title,
  subtitle,
  actions,
}: {
  readonly icon?: LucideIcon;
  readonly title: string;
  readonly subtitle?: string;
  readonly actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-start justify-between gap-space-md pb-space-md border-b border-border">
      <div className="flex items-start gap-space-sm sm:gap-space-md min-w-0">
        {Icon ? (
          <div
            className="w-space-xl h-space-xl sm:w-space-xxl sm:h-space-xxl rounded-card bg-primary-soft text-primary border border-primary/15 flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <Icon className="w-space-md h-space-md sm:w-space-lg sm:h-space-lg" />
          </div>
        ) : null}
        <div className="flex flex-col gap-space-xs min-w-0">
          <h1 className="font-heading text-heading-lg sm:text-heading-xl text-text break-words">
            {title}
          </h1>
          {subtitle ? <p className="text-body-md text-text-muted">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-space-sm w-full sm:w-auto sm:shrink-0">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
