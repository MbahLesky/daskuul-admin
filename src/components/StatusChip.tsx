export type ChipTone = 'primary' | 'success' | 'warning' | 'error' | 'muted' | 'outline';

const TONE_CLASSES: Record<ChipTone, string> = {
  primary: 'bg-primary-soft text-primary',
  success: 'bg-success-soft text-on-success-soft',
  warning: 'bg-warning-soft text-on-warning-soft',
  error: 'bg-error-soft text-on-error-soft',
  muted: 'bg-muted-surface text-text-muted',
  outline: 'bg-surface border border-border text-text-muted',
};

export function StatusChip({
  label,
  tone,
}: {
  readonly label: string;
  readonly tone: ChipTone;
}) {
  return (
    <span
      className={`inline-flex items-center px-space-sm py-space-xs rounded-control text-label-md whitespace-nowrap ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  );
}
