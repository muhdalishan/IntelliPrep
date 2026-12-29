import React, { useState } from 'react';
import { AuthResult, realAccounts, sendPasswordReset, setNewPassword, signIn, signInWithGoogle, signUp } from '../../services/authService';
import { TURNSTILE_SITE_KEY } from '../../components/Turnstile';

/** login, signup, reset: ask for a link. sent: go and check your email. password: choose a new one. */
export type AccountView = 'login' | 'signup' | 'reset' | 'sent' | 'password';

export interface AccountMessage { kind: 'error' | 'info'; text: string }

const FAILED = 'Something went wrong. Try again.';
const EXPIRED = "That reset link has expired, or was opened in a different browser. Send yourself a new one.";

/** Everything the account screen does: which form is open, what is typed, and what the service said. */
export const useAccountForm = (start: AccountView, expired: boolean, onDone: () => void) => {
  const [view, setView] = useState<AccountView>(start);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<AccountMessage | null>(expired ? { kind: 'error', text: EXPIRED } : null);
  const [sentFor, setSentFor] = useState<'signup' | 'reset'>('signup');

  // Bot check (Cloudflare Turnstile) for real accounts, when it's set up.
  const needsCheck = Boolean(TURNSTILE_SITE_KEY) && realAccounts && view !== 'password' && view !== 'sent';
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [checkRound, setCheckRound] = useState(0);
  const resetCheck = () => { setCaptcha(null); setCheckRound(n => n + 1); };

  const show = (next: AccountView) => {
    setView(next);
    setMessage(null);
    resetCheck();
  };

  const send = (): Promise<AuthResult> => {
    if (view === 'password') return setNewPassword(password);
    if (view === 'reset') return sendPasswordReset(email, captcha);
    return view === 'login' ? signIn(email, password, captcha) : signUp(name, email, password, captcha);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (needsCheck && !captcha) { setMessage({ kind: 'error', text: 'Please wait a moment for the security check, then try again.' }); return; }
    setBusy(true);
    setMessage(null);
    try {
      const result = await send();
      if (!result.ok) {
        resetCheck(); // each check token works once
        setMessage({ kind: 'error', text: result.error ?? FAILED });
        return;
      }
      if (view === 'reset' || result.needsConfirmation) {
        setSentFor(view === 'reset' ? 'reset' : 'signup');
        setPassword('');
        show('sent');
        return;
      }
      onDone();
    } catch {
      resetCheck();
      setMessage({ kind: 'error', text: FAILED });
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setMessage(null);
    const result = await signInWithGoogle();
    if (!result.ok) setMessage({ kind: 'info', text: result.error ?? 'Google sign-in failed. Try again.' });
  };

  return { view, show, name, setName, email, setEmail, password, setPassword, busy, message, sentFor, needsCheck, checkRound, setCaptcha, submit, google };
};

export type AccountForm = ReturnType<typeof useAccountForm>;
