import React, { useEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button, Card, Field, Input } from '../../components/UIComponents';
import { Logo } from '../../components/Logo';
import { Owl, OwlPose } from '../../components/Owl';
import { Turnstile } from '../../components/Turnstile';
import { AccountForm, AccountView, useAccountForm } from './useAccountForm';

const COPY: Record<AccountView, { title: string; submit: string; pose: OwlPose }> = {
  login: { title: 'Log in', submit: 'Log in', pose: 'pointing' },
  signup: { title: 'Create your account', submit: 'Create account', pose: 'hello' },
  reset: { title: 'Reset your password', submit: 'Send reset link', pose: 'pointing' },
  sent: { title: 'Check your email', submit: '', pose: 'talking' },
  password: { title: 'Choose a new password', submit: 'Save password', pose: 'pointing' },
};

const GoogleMark = () => (
  <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09zM12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23zM5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l3.66-2.85zM12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.85c.87-2.6 3.3-4.53 6.13-4.53z" />
  </svg>
);

/** Log in, sign up, reset and new password: one form, with the owl beside it. */
export const AccountScreen: React.FC<{ start: AccountView; expired?: boolean; onClose: () => void; onDone: () => void }> = ({ start, expired = false, onClose, onDone }) => {
  const form = useAccountForm(start, expired, onDone);
  const { view, busy, message } = form;
  const page = useRef<HTMLElement>(null);

  // A mouse-and-keyboard student can type straight away. On a touch screen that would throw the
  // on-screen keyboard over the form, so the heading takes focus instead.
  useEffect(() => {
    const field = [...(page.current?.querySelectorAll('input') ?? [])].find(input => !input.value);
    if (field && matchMedia('(pointer: fine)').matches) field.focus();
    else page.current?.querySelector('h1')?.focus();
  }, [view]);

  const pose = busy ? 'thinking' : message?.kind === 'error' ? 'oops' : COPY[view].pose;
  return (
    <div className="ip-page flex min-h-dvh flex-col bg-ground px-5 pb-10 lg:px-12">
      <header className="flex h-20 shrink-0 items-center justify-between gap-4 lg:h-[104px]">
        <Logo />
        <Button variant="ghost" icon={ArrowLeft} className="-mr-4" aria-label="Back to home" onClick={onClose}>Home</Button>
      </header>
      <main ref={page} className="mx-auto grid w-full max-w-[520px] flex-1 grid-cols-[minmax(0,1fr)_auto] content-start gap-x-4 lg:max-w-[1040px] lg:grid-cols-[480px_minmax(0,1fr)] lg:content-center lg:gap-x-16 lg:pb-16">
        <h1 tabIndex={-1} className="self-end pb-6 text-[34px] outline-none lg:text-[46px]">{COPY[view].title}</h1>
        <Owl pose={pose} className="h-[104px] self-end lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:h-[340px] lg:justify-self-center" />
        <Card className="col-span-2 px-6 py-7 lg:col-span-1 lg:row-start-2 lg:p-9">
          {view === 'sent' ? <Sent form={form} /> : <Form form={form} />}
        </Card>
      </main>
    </div>
  );
};

const Message: React.FC<{ form: AccountForm }> = ({ form: { message } }) => message && (
  <p role={message.kind === 'error' ? 'alert' : 'status'} className={message.kind === 'error' ? 'text-danger' : 'text-ink'}>{message.text}</p>
);

const Form: React.FC<{ form: AccountForm }> = ({ form }) => {
  const { view, show, busy } = form;
  const newPassword = view === 'signup' || view === 'password';
  return (
    <form onSubmit={form.submit} className="grid gap-5">
      {view === 'signup' && (
        <Field label="Your full name"><Input type="text" autoComplete="name" value={form.name} onChange={e => form.setName(e.target.value)} required /></Field>
      )}
      {view !== 'password' && (
        <Field label="Email"><Input type="email" autoComplete="email" value={form.email} onChange={e => form.setEmail(e.target.value)} required /></Field>
      )}
      {view !== 'reset' && (
        <div>
          <Field label={view === 'password' ? 'New password' : 'Password'} hint={newPassword ? 'At least 8 characters' : undefined}>
            <Input type="password" autoComplete={newPassword ? 'new-password' : 'current-password'} minLength={newPassword ? 8 : undefined} value={form.password} onChange={e => form.setPassword(e.target.value)} required />
          </Field>
          {view === 'login' && <Button variant="ghost" size="sm" className="-mb-2 ml-1 mt-1" disabled={busy} onClick={() => show('reset')}>Forgot password?</Button>}
        </div>
      )}
      {form.needsCheck && <Turnstile key={`${form.checkRound}-${view}`} onToken={form.setCaptcha} className="flex justify-center empty:hidden" />}
      <Message form={form} />
      <Button type="submit" size="lg" className="w-full" isLoading={busy}>{COPY[view].submit}</Button>
      {(view === 'login' || view === 'signup') && (
        <Button variant="secondary" size="lg" className="-mt-2 w-full" disabled={busy} onClick={form.google}><GoogleMark />Continue with Google</Button>
      )}
      {view !== 'password' && (
        <div className="-mb-2 flex flex-wrap items-center justify-center gap-x-1 text-muted">
          {view === 'login' && 'New here?'}{view === 'signup' && 'Already registered?'}
          <Button variant="ghost" size="sm" className="px-3 text-ink" disabled={busy} onClick={() => show(view === 'login' ? 'signup' : 'login')}>
            {view === 'login' ? 'Create an account' : view === 'signup' ? 'Log in' : 'Back to log in'}
          </Button>
        </div>
      )}
    </form>
  );
};

const Sent: React.FC<{ form: AccountForm }> = ({ form: { sentFor, email, show } }) => {
  const address = <strong className="[overflow-wrap:anywhere]">{email.trim()}</strong>;
  return (
    <>
      <p role="status" className="text-[19px]">
        {sentFor === 'signup' ? <>We sent a confirmation link to {address}. Open it, then log in.</> : <>A reset link is on its way to {address}, if that address has an account.</>}
      </p>
      <p className="mt-3 text-muted">Nothing after a few minutes? Look in your spam folder.</p>
      <div className="mt-7 flex flex-wrap gap-2">
        <Button onClick={() => show('login')}>Log in</Button>
        <Button variant="secondary" onClick={() => show(sentFor)}>Use another email</Button>
      </div>
    </>
  );
};
