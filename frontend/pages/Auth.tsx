import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { arrivedFromEmail, needsNewPassword, realAccounts, useAuth } from '../services/authService';
import { AccountScreen } from './auth/AccountScreen';
import { Landing } from './auth/Landing';
import type { AccountView } from './auth/useAccountForm';

interface AccountState {
  account?: AccountView;
  /** The student opened a reset link that no longer works. */
  expired?: boolean;
  /** Opened from the landing page, so closing it is the same as pressing back. */
  pushed?: boolean;
}

/** The public front page. Logging in is a history entry on top of it, so the back button closes it. */
export const Auth: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { account, expired, pushed } = (location.state ?? {}) as AccountState;
  const { ready, signedIn } = useAuth();
  // The URL is checked too: it loses ?recovery once the new password is saved.
  const [recovering, setRecovering] = useState(() => needsNewPassword() && new URLSearchParams(window.location.search).has('recovery'));

  useEffect(() => {
    const show = (state: AccountState) => navigate({ search: window.location.search }, { replace: true, state });
    if (recovering && signedIn) show({ account: 'password' });
    else if (recovering && ready && realAccounts) { setRecovering(false); show({ account: 'reset', expired: true }); }
    else if (signedIn && arrivedFromEmail()) navigate('/dashboard');
  }, [ready, signedIn, recovering, navigate]);

  // The landing page stays mounted behind the form, so it comes back where the student left it.
  const left = useRef<{ scroll: number; focus: HTMLElement | null }>({ scroll: 0, focus: null });
  const open = (view: 'login' | 'signup') => {
    if (signedIn && !recovering) { navigate('/dashboard'); return; }
    left.current = { scroll: window.scrollY, focus: document.activeElement as HTMLElement | null };
    navigate({ search: window.location.search }, { state: { account: recovering && signedIn ? 'password' : view, pushed: true } satisfies AccountState });
  };
  const close = () => (pushed ? navigate(-1) : navigate({ search: window.location.search }, { replace: true, state: null }));
  useLayoutEffect(() => {
    window.scrollTo(0, account ? 0 : left.current.scroll);
    if (!account) left.current.focus?.focus({ preventScroll: true });
  }, [account]);

  return (
    <>
      <div hidden={Boolean(account)}><Landing signedIn={signedIn && !recovering} onAccount={open} /></div>
      {account && (
        <AccountScreen
          key={account}
          start={account}
          expired={expired}
          onClose={close}
          onDone={() => { setRecovering(false); navigate('/dashboard', { replace: true }); }}
        />
      )}
    </>
  );
};
