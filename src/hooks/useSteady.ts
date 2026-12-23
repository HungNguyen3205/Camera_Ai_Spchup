import { useEffect, useRef, useState } from 'react';

/**
 * Shows a new value only after its key has held for `hold` ms, so a list that
 * is recomputed on every detection frame does not reshuffle under the finger.
 */
export function useSteady<T>(value: T, key: string, hold = 1200): T {
  const [shown, setShown] = useState<{ key: string; value: T }>({ key, value });
  const pending = useRef<{ key: string; since: number } | null>(null);
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => {
    if (key === shown.key) {
      pending.current = null;
      return;
    }
    const now = performance.now();
    if (pending.current?.key !== key) pending.current = { key, since: now };
    const wait = hold - (now - pending.current.since);
    if (wait <= 0) {
      pending.current = null;
      setShown({ key, value: latest.current });
      return;
    }
    const t = setTimeout(() => {
      pending.current = null;
      setShown({ key, value: latest.current });
    }, wait);
    return () => clearTimeout(t);
  }, [key, shown.key, hold]);
  return key === shown.key ? value : shown.value;
}
