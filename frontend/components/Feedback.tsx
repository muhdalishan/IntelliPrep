import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { Button, cn, Modal } from './UIComponents';

type Tone = 'info' | 'success' | 'error';

interface Toast { id: number; message: string; tone: Tone }

interface ConfirmRequest {
  title: string;
  message?: string;
  confirmLabel?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

const TOAST_EVENT = 'ip-toast';
const CONFIRM_EVENT = 'ip-confirm';

/** Shows a short message in the corner. Works from components and plain service files. */
export const notify = (message: string, tone: Tone = 'info') => {
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: { message, tone } }));
};

/** Asks the student to confirm an action in an in-app dialog. Resolves true if they confirm. */
export const confirmAction = (options: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> =>
  new Promise(resolve => {
    window.dispatchEvent(new CustomEvent(CONFIRM_EVENT, { detail: { ...options, resolve } }));
  });

const TONE_STYLES: Record<Tone, { icon: React.ElementType; className: string }> = {
  info: { icon: Info, className: 'text-ink' },
  success: { icon: CheckCircle2, className: 'text-ink' },
  error: { icon: AlertTriangle, className: 'text-danger' },
};

/** Mounted once in App: renders toasts and the confirm dialog. */
export const FeedbackHost: React.FC = () => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [request, setRequest] = useState<ConfirmRequest | null>(null);

  useEffect(() => {
    let nextId = 0;
    const onToast = (e: Event) => {
      const { message, tone } = (e as CustomEvent).detail;
      const id = ++nextId;
      setToasts(prev => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), tone === 'error' ? 6000 : 3500);
    };
    const onConfirm = (e: Event) => setRequest((e as CustomEvent).detail);
    window.addEventListener(TOAST_EVENT, onToast);
    window.addEventListener(CONFIRM_EVENT, onConfirm);
    return () => {
      window.removeEventListener(TOAST_EVENT, onToast);
      window.removeEventListener(CONFIRM_EVENT, onConfirm);
    };
  }, []);

  const answer = (ok: boolean) => {
    request?.resolve(ok);
    setRequest(null);
  };

  return (
    <>
      <div className="pointer-events-none fixed inset-x-4 top-4 z-[120] flex flex-col items-center gap-2 max-lg:top-auto max-lg:bottom-[calc(4.75rem+env(safe-area-inset-bottom))]" aria-live="polite">
        {toasts.map(toast => {
          const { icon: Icon, className } = TONE_STYLES[toast.tone];
          return (
            <div key={toast.id} role={toast.tone === 'error' ? 'alert' : 'status'}
              className="animate-in pointer-events-auto flex max-w-md items-start gap-3 rounded-[26px] bg-panel py-3 pl-5 pr-3 text-ink shadow-[0_8px_32px_rgba(0,0,0,.28)]">
              <Icon className={cn('mt-[3px] h-5 w-5 shrink-0', className)} strokeWidth={1.75} />
              <p className="flex-1">{toast.message}</p>
              <button type="button" onClick={() => setToasts(prev => prev.filter(t => t.id !== toast.id))} aria-label="Dismiss" className="grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-field hover:text-ink">
                <X className="h-[18px] w-[18px]" />
              </button>
            </div>
          );
        })}
      </div>

      {request && (
        <Modal role="alertdialog" title={request.title} note={request.message} onClose={() => answer(false)} footer={<>
          <Button variant="secondary" onClick={() => answer(false)}>Cancel</Button>
          <Button autoFocus variant={request.danger ? 'danger' : 'primary'} onClick={() => answer(true)}>{request.confirmLabel || 'Confirm'}</Button>
        </>} />
      )}
    </>
  );
};
