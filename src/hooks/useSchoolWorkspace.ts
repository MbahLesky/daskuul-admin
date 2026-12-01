import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EMPTY_SCHOOL_WORKSPACE,
  subscribeSchoolWorkspace,
  type SchoolWorkspaceData,
} from '../firebase/schoolData';
import type { AcademicYearDoc } from '../types/models';

export interface UseSchoolWorkspaceResult {
  readonly data: SchoolWorkspaceData;
  readonly activeYear: AcademicYearDoc | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly retry: () => void;
}

export function useSchoolWorkspace(schoolId: string | null): UseSchoolWorkspaceResult {
  const [data, setData] = useState<SchoolWorkspaceData>(EMPTY_SCHOOL_WORKSPACE);
  const [loading, setLoading] = useState<boolean>(Boolean(schoolId));
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!schoolId) {
      setData(EMPTY_SCHOOL_WORKSPACE);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const unsub = subscribeSchoolWorkspace(
      schoolId,
      (nextData) => {
        setData(nextData);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setLoading(false);
        setError(err.message);
      }
    );

    return () => unsub();
  }, [schoolId, retryCount]);

  const retry = useCallback(() => {
    setRetryCount((n) => n + 1);
  }, []);

  const activeYear = useMemo(
    () => data.years.find((y) => y.status === 'active') ?? data.years[0] ?? null,
    [data.years]
  );

  return { data, activeYear, loading, error, retry };
}
