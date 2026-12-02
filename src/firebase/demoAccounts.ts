export interface DemoAccount {
  id: 'schoolAdmin' | 'platformAdmin';
  email: string;
  password: string;
  labelKey: 'tryAsSchoolAdmin' | 'tryAsPlatformAdmin';
  subtitleKey: 'tryAsSchoolAdminDesc' | 'tryAsPlatformAdminDesc';
}

interface DemoPasswordsMap {
  schoolAdmin?: string;
  platformAdmin?: string;
}

/**
 * Reads prototype-only 'Try as' demo credentials exclusively from Vite env vars
 * (either individual VITE_DEMO_PW_* variables or VITE_DEMO_PASSWORDS_JSON).
 * Returns an empty array when not configured so production builds never hardcode passwords.
 */
export function getWebDemoAccounts(
  env: Record<string, string | boolean | undefined> = import.meta.env
): DemoAccount[] {
  if (String(env.VITE_DEMO_TRY_AS_ENABLED ?? '') !== 'true') {
    return [];
  }

  let parsed: DemoPasswordsMap = {};
  const rawJson = typeof env.VITE_DEMO_PASSWORDS_JSON === 'string' ? env.VITE_DEMO_PASSWORDS_JSON : '';
  if (rawJson.trim()) {
    try {
      parsed = JSON.parse(rawJson) as DemoPasswordsMap;
    } catch {
      parsed = {};
    }
  }

  const schoolAdminPw =
    (typeof env.VITE_DEMO_PW_SCHOOL_ADMIN === 'string' && env.VITE_DEMO_PW_SCHOOL_ADMIN.trim()) ||
    (typeof parsed.schoolAdmin === 'string' ? parsed.schoolAdmin : '');
  const platformAdminPw =
    (typeof env.VITE_DEMO_PW_PLATFORM_ADMIN === 'string' &&
      env.VITE_DEMO_PW_PLATFORM_ADMIN.trim()) ||
    (typeof parsed.platformAdmin === 'string' ? parsed.platformAdmin : '');

  const accounts: DemoAccount[] = [];
  if (schoolAdminPw.length >= 6) {
    accounts.push({
      id: 'schoolAdmin',
      email: 'admin@daskuul.demo',
      password: schoolAdminPw,
      labelKey: 'tryAsSchoolAdmin',
      subtitleKey: 'tryAsSchoolAdminDesc',
    });
  }
  if (platformAdminPw.length >= 6) {
    accounts.push({
      id: 'platformAdmin',
      email: 'platform@daskuul.demo',
      password: platformAdminPw,
      labelKey: 'tryAsPlatformAdmin',
      subtitleKey: 'tryAsPlatformAdminDesc',
    });
  }
  return accounts;
}
