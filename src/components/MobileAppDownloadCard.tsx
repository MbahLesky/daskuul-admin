import { useState } from 'react';
import { Check, Copy, Download, Smartphone } from 'lucide-react';
import {
  ANDROID_APK_FILENAME,
  getAndroidApkDownloadUrl,
  getAndroidApkShareUrl,
} from '../config/appDownload';
import { strings } from '../strings/en';

export function MobileAppDownloadCard({
  compact = false,
}: {
  readonly compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const downloadUrl = getAndroidApkDownloadUrl();
  const shareUrl = getAndroidApkShareUrl();

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard?.writeText(shareUrl);
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section
      aria-label={strings.mobileApp.title}
      className="bg-surface border border-border rounded-card p-space-md sm:p-space-lg shadow-sm flex flex-col gap-space-md"
    >
      <div className="flex flex-wrap items-start justify-between gap-space-sm">
        <div className="flex items-start gap-space-sm min-w-0 flex-1">
          <div
            className="w-space-xl h-space-xl rounded-control bg-primary-soft text-primary flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <Smartphone className="w-space-md h-space-md" />
          </div>
          <div className="flex flex-col gap-space-xs min-w-0">
            <h2 className="font-heading text-heading-sm text-text">{strings.mobileApp.title}</h2>
            <p className="text-label-md text-text-muted">{strings.mobileApp.subtitle}</p>
          </div>
        </div>
        <span className="inline-flex items-center px-space-sm py-space-xs rounded-pill bg-muted-surface text-text-muted text-label-md whitespace-nowrap">
          {strings.mobileApp.versionBadge}
        </span>
      </div>

      {!compact ? (
        <ol className="grid grid-cols-1 sm:grid-cols-3 gap-space-sm">
          {strings.mobileApp.installSteps.map((stepText, idx) => (
            <li
              key={stepText}
              className="rounded-control bg-background border border-border p-space-sm flex items-start gap-space-sm"
            >
              <span
                className="w-space-lg h-space-lg rounded-pill bg-primary-soft text-primary text-label-sm flex items-center justify-center shrink-0 tabular-nums"
                aria-hidden="true"
              >
                {idx + 1}
              </span>
              <span className="text-label-md text-text-muted">{stepText}</span>
            </li>
          ))}
        </ol>
      ) : null}

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-space-sm">
        <a
          href={downloadUrl}
          download={ANDROID_APK_FILENAME}
          className="sm:flex-1 min-h-touch px-space-md py-space-sm rounded-control bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed text-label-lg transition-colors duration-state-change inline-flex items-center justify-center gap-space-sm text-center"
        >
          <Download className="w-space-md h-space-md shrink-0" aria-hidden="true" />
          <span>{strings.mobileApp.downloadButton}</span>
        </a>
        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="min-h-touch px-space-md py-space-sm rounded-control bg-background border border-border text-primary hover:bg-primary-soft text-label-md transition-colors duration-state-change inline-flex items-center justify-center gap-space-xs whitespace-nowrap"
        >
          {copied ? (
            <>
              <Check className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <span>{strings.mobileApp.linkCopied}</span>
            </>
          ) : (
            <>
              <Copy className="w-space-md h-space-md shrink-0" aria-hidden="true" />
              <span>{strings.mobileApp.copyLinkButton}</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}
