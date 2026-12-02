import { GraduationCap } from 'lucide-react';
import { strings } from '../strings/en';

export function BrandMark({
  subtitle,
  size = 'md',
}: {
  readonly subtitle?: string;
  readonly size?: 'sm' | 'md';
}) {
  const boxClass = size === 'sm' ? 'w-space-xl h-space-xl' : 'w-space-xxl h-space-xxl';
  const iconClass = size === 'sm' ? 'w-space-md h-space-md' : 'w-space-lg h-space-lg';
  const titleClass = size === 'sm' ? 'text-heading-md' : 'text-heading-lg';

  return (
    <div className="inline-flex items-center gap-space-sm">
      <div
        className={`${boxClass} rounded-card bg-primary text-on-primary flex items-center justify-center shrink-0 shadow-sm`}
        aria-hidden="true"
      >
        <GraduationCap className={iconClass} />
      </div>
      <div className="flex flex-col">
        <span className={`font-heading ${titleClass} text-text leading-tight`}>
          {strings.brand.name}
        </span>
        {subtitle ? (
          <span className="text-label-md text-text-muted leading-tight">{subtitle}</span>
        ) : null}
      </div>
    </div>
  );
}
