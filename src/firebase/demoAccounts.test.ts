import { describe, expect, it } from 'vitest';
import { getWebDemoAccounts } from './demoAccounts';

describe('getWebDemoAccounts', () => {
  it('returns empty list when demo mode is not enabled', () => {
    expect(getWebDemoAccounts({})).toEqual([]);
    expect(
      getWebDemoAccounts({
        VITE_DEMO_TRY_AS_ENABLED: 'false',
        VITE_DEMO_PASSWORDS_JSON: JSON.stringify({ schoolAdmin: 'fixture-val' }),
      })
    ).toEqual([]);
  });

  it('returns empty list on invalid JSON or short values', () => {
    expect(
      getWebDemoAccounts({
        VITE_DEMO_TRY_AS_ENABLED: 'true',
        VITE_DEMO_PASSWORDS_JSON: '{bad-json',
      })
    ).toEqual([]);
    expect(
      getWebDemoAccounts({
        VITE_DEMO_TRY_AS_ENABLED: 'true',
        VITE_DEMO_PASSWORDS_JSON: JSON.stringify({ schoolAdmin: '123' }),
      })
    ).toEqual([]);
  });

  it('returns School Admin and Platform Admin accounts when configured', () => {
    const accounts = getWebDemoAccounts({
      VITE_DEMO_TRY_AS_ENABLED: 'true',
      VITE_DEMO_PASSWORDS_JSON: JSON.stringify({
        schoolAdmin: 'fixture-school-admin',
        platformAdmin: 'fixture-platform-admin',
      }),
    });
    expect(accounts).toHaveLength(2);
    expect(accounts[0]?.id).toBe('schoolAdmin');
    expect(accounts[0]?.email).toBe('admin@daskuul.demo');
    expect(accounts[1]?.id).toBe('platformAdmin');
    expect(accounts[1]?.email).toBe('platform@daskuul.demo');
  });

  it('supports individual VITE_DEMO_PW_* env variables for easy Vercel config', () => {
    const accounts = getWebDemoAccounts({
      VITE_DEMO_TRY_AS_ENABLED: 'true',
      VITE_DEMO_PW_SCHOOL_ADMIN: 'fixture-school-admin',
      VITE_DEMO_PW_PLATFORM_ADMIN: 'fixture-platform-admin',
    });
    expect(accounts).toHaveLength(2);
    expect(accounts[0]?.email).toBe('admin@daskuul.demo');
    expect(accounts[1]?.email).toBe('platform@daskuul.demo');
  });
});
