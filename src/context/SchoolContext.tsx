import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { subscribeSchoolMemberships, type SchoolMembership } from '../firebase/memberships';
import { useAuth } from './AuthContext';

const ACTIVE_SCHOOL_PREFIX = 'daskuul-active-school-';

interface SchoolContextValue {
  memberships: SchoolMembership[];
  activeSchool: SchoolMembership | null;
  loading: boolean;
  error: string | null;
  isOffline: boolean;
  selectSchool: (schoolId: string) => void;
  retry: () => void;
}

const SchoolContext = createContext<SchoolContextValue | null>(null);

function readStoredSchoolId(uid: string): string | null {
  try {
    return window.localStorage.getItem(`${ACTIVE_SCHOOL_PREFIX}${uid}`);
  } catch {
    return null;
  }
}

export function SchoolProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [memberships, setMemberships] = useState<SchoolMembership[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setMemberships([]);
      setSelectedSchoolId(null);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    const stored = readStoredSchoolId(user.uid);
    if (stored) {
      setSelectedSchoolId(stored);
    }

    const unsubscribe = subscribeSchoolMemberships(
      user.uid,
      (nextMemberships) => {
        setMemberships(nextMemberships);
        setLoading(false);
        setError(null);
        setSelectedSchoolId((current) => {
          if (current && nextMemberships.some((m) => m.schoolId === current)) {
            return current;
          }
          return nextMemberships[0]?.schoolId ?? null;
        });
      },
      (err) => {
        setLoading(false);
        setError(err.message);
      }
    );

    return () => unsubscribe();
  }, [user, retryToken]);

  const selectSchool = useCallback(
    (schoolId: string) => {
      setSelectedSchoolId(schoolId);
      if (user) {
        try {
          window.localStorage.setItem(`${ACTIVE_SCHOOL_PREFIX}${user.uid}`, schoolId);
        } catch {
          // Ignore storage errors.
        }
      }
    },
    [user]
  );

  const retry = useCallback(() => {
    setRetryToken((count) => count + 1);
  }, []);

  const activeSchool = useMemo(
    () => memberships.find((m) => m.schoolId === selectedSchoolId) ?? memberships[0] ?? null,
    [memberships, selectedSchoolId]
  );

  const value = useMemo<SchoolContextValue>(
    () => ({
      memberships,
      activeSchool,
      loading,
      error,
      isOffline,
      selectSchool,
      retry,
    }),
    [memberships, activeSchool, loading, error, isOffline, selectSchool, retry]
  );

  return <SchoolContext.Provider value={value}>{children}</SchoolContext.Provider>;
}

export function useSchools(): SchoolContextValue {
  const ctx = useContext(SchoolContext);
  if (!ctx) {
    throw new Error('useSchools must be used within SchoolProvider');
  }
  return ctx;
}
