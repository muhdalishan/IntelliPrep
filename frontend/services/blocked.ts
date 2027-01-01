import { useEffect, useState } from 'react';

// Set when the server answers that an admin has blocked this account. The app then shows only that.

const EVENT = 'ip-account-blocked';
let blocked: string | null = null;

/** Notices "account_blocked" in a refused answer. */
export const noticeBlock = (status: number, problem: { code?: string; reason?: string }) => {
  if (status !== 403 || problem.code !== 'account_blocked') return;
  blocked = problem.reason ?? '';
  window.dispatchEvent(new Event(EVENT));
};

/** The reason the admin gave ('' for none), or null when the account isn't blocked. */
export const useBlocked = (): string | null => {
  const [reason, setReason] = useState(blocked);
  useEffect(() => {
    const update = () => setReason(blocked);
    window.addEventListener(EVENT, update);
    update();
    return () => window.removeEventListener(EVENT, update);
  }, []);
  return reason;
};
