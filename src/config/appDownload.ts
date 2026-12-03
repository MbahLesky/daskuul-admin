export const ANDROID_APK_FILENAME = 'daskuul-app.apk';
export const ANDROID_APK_VERSION = 'v1.0.0';
export const ANDROID_APK_HOSTED_URL =
  'https://github.com/MbahLesky/daskuul-admin/releases/latest/download/daskuul-app.apk';

/**
 * Resolves the Android APK download URL.
 * - Uses VITE_APK_DOWNLOAD_URL when explicitly provided.
 * - Defaults to the evergreen GitHub Release asset URL so downloads work reliably
 *   from Firebase Hosting (Spark plan forbids .apk hosting), Vercel, and localhost.
 */
export function getAndroidApkDownloadUrl(
  env: Record<string, string | boolean | undefined> = import.meta.env
): string {
  const customUrl =
    typeof env.VITE_APK_DOWNLOAD_URL === 'string' ? env.VITE_APK_DOWNLOAD_URL.trim() : '';
  if (customUrl) {
    return customUrl;
  }
  return ANDROID_APK_HOSTED_URL;
}

/** Always returns an absolute shareable HTTPS URL for copying/sending to phones. */
export function getAndroidApkShareUrl(
  env: Record<string, string | boolean | undefined> = import.meta.env
): string {
  return getAndroidApkDownloadUrl(env);
}
