import { useEffect, useState } from 'react';

export const NOTICE_TIMEOUT_MS = 5000;

/** A success notice that clears itself after `timeoutMs`; a new notice restarts the timer. */
export function useAutoDismissNotice(timeoutMs = NOTICE_TIMEOUT_MS) {
  const [notice, setNotice] = useState<string>();
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), timeoutMs);
    return () => window.clearTimeout(timer);
  }, [notice, timeoutMs]);
  return [notice, setNotice] as const;
}
