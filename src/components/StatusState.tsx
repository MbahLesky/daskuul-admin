import { AlertCircle, Inbox, Loader2, WifiOff } from 'lucide-react';
import { strings } from '../strings/en';

export function LoadingState({ message = strings.common.loading }: { message?: string }) {
  return (
    <div
      role="status"
      className="bg-surface border border-border rounded-card p-space-lg sm:p-space-xl flex flex-col items-center justify-center gap-space-md text-center"
    >
      <Loader2 className="w-space-lg h-space-lg text-primary animate-spin" aria-hidden="true" />
      <p className="text-body-md text-text-muted">{message}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-surface border border-border rounded-card p-space-lg sm:p-space-xl flex flex-col items-center justify-center gap-space-md text-center">
      <div className="w-space-xxl h-space-xxl rounded-pill bg-muted-surface text-text-muted flex items-center justify-center">
        <Inbox className="w-space-lg h-space-lg" aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-space-xs max-w-md">
        <h2 className="text-heading-md text-text">{title}</h2>
        <p className="text-body-md text-text-muted">{description}</p>
      </div>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="min-h-touch px-space-lg py-space-sm rounded-control bg-primary text-on-primary text-label-lg hover:bg-primary-hover active:bg-primary-pressed transition-colors duration-state-change"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export function ErrorState({
  title = strings.common.genericError,
  message,
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="bg-surface border border-border rounded-card p-space-lg sm:p-space-xl flex flex-col items-center justify-center gap-space-md text-center"
    >
      <div className="w-space-xxl h-space-xxl rounded-pill bg-error-soft text-error flex items-center justify-center">
        <AlertCircle className="w-space-lg h-space-lg" aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-space-xs max-w-md">
        <h2 className="text-heading-md text-text">{title}</h2>
        {message ? <p className="text-body-md text-text-muted">{message}</p> : null}
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-touch px-space-lg py-space-sm rounded-control bg-surface border border-border text-primary text-label-lg hover:bg-primary-soft transition-colors duration-state-change"
        >
          {strings.common.retry}
        </button>
      ) : null}
    </div>
  );
}

export function OfflineBanner() {
  return (
    <div
      role="status"
      className="bg-warning-soft text-on-warning-soft border border-border rounded-control px-space-md py-space-sm flex items-center gap-space-sm"
    >
      <WifiOff className="w-space-md h-space-md shrink-0" aria-hidden="true" />
      <p className="text-label-md">{strings.common.offlineBanner}</p>
    </div>
  );
}
