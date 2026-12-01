import { useCallback, useEffect, useState } from 'react';
import {
  EMPTY_SCHOOL_OPS,
  subscribeSchoolOps,
  type SchoolOpsData,
} from '../firebase/adminOps';

export interface UseSchoolOpsResult {
  readonly ops: SchoolOpsData;
  readonly loading: boolean;
  readonly error: string | null;
  readonly retry: () => void;
}

export function useSchoolOps(schoolId: string | null): UseSchoolOpsResult {
  const [ops, setOps] = useState<SchoolOpsData>(EMPTY_SCHOOL_OPS);
  const [loading, setLoading] = useState<boolean>(Boolean(schoolId));
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!schoolId) {
      setOps(EMPTY_SCHOOL_OPS);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const unsub = subscribeSchoolOps(
      schoolId,
      (nextOps) => {
        setOps(nextOps);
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

  return { ops, loading, error, retry };
}
