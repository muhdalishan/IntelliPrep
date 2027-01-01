import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, LucideIcon, X } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';
import { Owl, OwlPose } from './Owl';

// The shared parts every screen is built from. Controls are slim pills, content sits on plain white
// (or charcoal) panels, and steps are small dots on a thin line. Orange means "you are here" or
// "needs attention" and nothing else.

const twMerge = extendTailwindMerge({ extend: { classGroups: { rounded: [{ rounded: ['panel', 'card', 'item'] }] } } });

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/* Actions ------------------------------------------------------------------------------------- */

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary: the one main action. secondary: everything else. onTube: on a dark tube. */
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'onTube';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  isLoading?: boolean;
  icon?: LucideIcon;
}

const BUTTON = {
  primary: 'bg-btn text-btntext hover:opacity-90',
  secondary: 'bg-wash text-ink hover:bg-hollow/25',
  danger: 'bg-wash text-danger hover:bg-hollow/20',
  ghost: 'text-muted hover:bg-wash hover:text-ink',
  onTube: 'bg-done text-on hover:bg-white',
};
// --control is 40px with a mouse and 44px on phones; --control-sm is 36px and 40px.
const BUTTON_SIZE = { sm: 'h-[var(--control-sm)] px-3.5 text-[15px]', md: 'h-[var(--control)] px-4', lg: 'h-12 px-6 text-[17px]', icon: 'h-[var(--control)] w-[var(--control)]' };

export const Button: React.FC<ButtonProps> = ({ children, variant = 'primary', size = 'md', className, isLoading, icon: Icon, disabled, type = 'button', ...props }) => (
  <button
    type={type}
    className={cn('inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium transition-[background-color,color,opacity] duration-150 disabled:opacity-50', BUTTON[variant], BUTTON_SIZE[size], variant === 'primary' && disabled && !isLoading && 'bg-wash text-muted disabled:opacity-100', className)}
    disabled={disabled || isLoading}
    aria-busy={isLoading || undefined}
    {...props}
  >
    {isLoading ? <Spinner /> : Icon ? <Icon className="h-[18px] w-[18px]" strokeWidth={2} /> : null}
    {children}
  </button>
);

/** A round button with only an icon. The label is required: it is the accessible name and tooltip. */
export const IconButton: React.FC<Omit<ButtonProps, 'children' | 'size' | 'icon'> & { label: string; icon: LucideIcon; size?: 'sm' | 'md' }> = ({ label, icon: Icon, size = 'md', variant = 'ghost', className, ...props }) => (
  <Button variant={variant} size="icon" className={cn(size === 'sm' && 'h-[var(--control-sm)] w-[var(--control-sm)]', className)} aria-label={label} title={label} {...props}>
    <Icon className="h-5 w-5" strokeWidth={1.75} />
  </Button>
);

export const Spinner: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={cn('h-[18px] w-[18px] animate-spin', className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3.5" opacity=".25" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
  </svg>
);

/* Surfaces ------------------------------------------------------------------------------------ */

/** The one content surface. Don't put a panel inside a panel. */
export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, children, ...props }) => (
  <div className={cn('rounded-panel bg-panel p-5 lg:p-6', className)} {...props}>{children}</div>
);

/** A section heading with room for one action on the right. */
export const SectionHead: React.FC<{ title: React.ReactNode; note?: React.ReactNode; action?: React.ReactNode; className?: string }> = ({ title, note, action, className }) => (
  <div className={cn('mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3', className)}>
    <div className="min-w-0"><h2>{title}</h2>{note && <p className="mt-1 text-muted">{note}</p>}</div>
    {action}
  </div>
);

/** One line of a list or a setting: text on the left, its control on the right, a hairline between rows. */
export const Row: React.FC<{ title: React.ReactNode; note?: React.ReactNode; children?: React.ReactNode; className?: string }> = ({ title, note, children, className }) => (
  <div className={cn('flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-t border-line py-4 first:border-0', className)}>
    <div className="min-w-0 flex-1 basis-60"><h3>{title}</h3>{note && <p className="mt-0.5 max-w-[34em] text-muted">{note}</p>}</div>
    {children && <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>}
  </div>
);

/** Nothing here yet: the owl, one line saying what will be here, and the action that fills it. */
export const EmptyState: React.FC<{ title: string; note?: React.ReactNode; pose?: OwlPose; action?: React.ReactNode; className?: string }> = ({ title, note, pose = 'pointing', action, className }) => (
  <div className={cn('flex flex-col items-center px-4 py-10 text-center', className)}>
    <Owl pose={pose} className="mb-4 h-28" />
    <h3 className="text-[18px]">{title}</h3>
    {note && <p className="mt-1 max-w-[30em] text-muted">{note}</p>}
    {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
  </div>
);

/** The AI is working on something: the owl thinking, and what it is doing. */
export const Working: React.FC<{ title: string; note?: React.ReactNode; className?: string }> = ({ title, note, className }) => (
  <div role="status"><EmptyState pose="thinking" title={title} note={note} className={className} /></div>
);

/* Fields -------------------------------------------------------------------------------------- */

const FIELD = 'w-full min-w-0 bg-wash text-ink outline-none transition-shadow focus:shadow-[0_0_0_2px_rgb(var(--hereink))] disabled:opacity-50';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(FIELD, 'h-[var(--control)] rounded-full px-4', className)} {...props} />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(FIELD, 'min-h-28 resize-y rounded-card px-4 py-3', className)} {...props} />
));
Textarea.displayName = 'Textarea';

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({ className, children, ...props }) => (
  <span className={cn('relative inline-block min-w-0', className)}>
    <select className={cn(FIELD, 'h-[var(--control)] appearance-none truncate rounded-full pl-4 pr-10 [&>option]:bg-panel')} {...props}>{children}</select>
    <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
  </span>
);

/** A label above its control. Give it one control; the label is tied to it. */
export const Field: React.FC<{ label: string; hint?: React.ReactNode; children: React.ReactElement<{ id?: string }>; className?: string }> = ({ label, hint, children, className }) => {
  const auto = useId();
  const id = children.props.id ?? auto;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-medium">{label}</label>
      {React.cloneElement(children, { id })}
      {hint && <p className="mt-2 text-[15px] text-muted">{hint}</p>}
    </div>
  );
};

export const Switch: React.FC<{ checked: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }> = ({ checked, onChange, label, disabled }) => (
  <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
    className="grid h-11 w-11 shrink-0 place-items-center rounded-full transition-opacity disabled:opacity-50">
    <span className={cn('h-6 w-10 rounded-full p-[3px] transition-colors duration-200', checked ? 'bg-ink' : 'bg-hollow')}>
      <span className={cn('block h-[18px] w-[18px] rounded-full bg-panel transition-transform duration-200 ease-settle', checked && 'translate-x-4')} />
    </span>
  </button>
);

/* Choices and figures --------------------------------------------------------------------------------------- */

export interface TabItem<T extends string> { id: T; label: React.ReactNode; count?: number }

/** The look of a slim row of choices: a pale track and a neutral pill on the chosen one. */
export const SEGMENT = {
  bar: 'no-scrollbar relative flex w-fit max-w-full overflow-x-auto rounded-full bg-wash p-0.5 lg:p-1',
  item: 'flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 transition-colors duration-200 focus-visible:outline-offset-[-3px] lg:h-8',
  on: 'bg-panel font-medium text-ink dark:bg-hollow/35',
  off: 'text-muted hover:text-ink',
};

/** Fades the end of a sideways-scrolling row that has more past it. */
export const fadeMask = ({ left, right }: { left: boolean; right: boolean }): React.CSSProperties | undefined =>
  (left || right ? { maskImage: `linear-gradient(to right, ${left ? 'transparent, #000 32px' : '#000'}, ${right ? '#000 calc(100% - 32px), transparent' : '#000'})` } : undefined);

/** Tabs in one slim row. Scrolls sideways with fade cues when it overflows. */
export function TabBar<T extends string>({ items, value, onChange, label, size = 'md', className }: { items: TabItem<T>[]; value: T; onChange: (id: T) => void; label: string; size?: 'sm' | 'md'; className?: string }) {
  const bar = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState({ left: false, right: false });
  const updateFade = useCallback(() => {
    const el = bar.current;
    if (!el) return;
    setFade({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);
  useEffect(() => {
    const on = bar.current?.querySelector<HTMLElement>('[aria-selected=true]');
    if (on && bar.current) bar.current.scrollTo({ left: on.offsetLeft - bar.current.clientWidth / 2 + on.clientWidth / 2 });
    updateFade();
  }, [value, items.length, updateFade]);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    updateFade();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateFade) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateFade);
    return () => { ro?.disconnect(); window.removeEventListener('resize', updateFade); };
  }, [updateFade]);
  const move = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const next = (items.findIndex(i => i.id === value) + step + items.length) % items.length;
    onChange(items[next].id);
    bar.current?.querySelectorAll<HTMLElement>('[role=tab]')[next]?.focus();
  };
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 1 || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  return (
    <div ref={bar} role="tablist" aria-label={label} onKeyDown={move} onScroll={updateFade} style={fadeMask(fade)} className={cn(SEGMENT.bar, className)}>
      {items.map(item => (
        <button key={item.id} type="button" role="tab" aria-selected={item.id === value} tabIndex={item.id === value ? 0 : -1} onClick={() => onChange(item.id)}
          className={cn(SEGMENT.item, size === 'sm' && 'px-3 text-[15px]', item.id === value ? SEGMENT.on : SEGMENT.off)}>
          {item.label}{item.count ? <span className="tabular-nums text-muted">{item.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export const ProgressBar: React.FC<{ value: number; className?: string; label?: string }> = ({ value, className, label }) => {
  const percent = Math.max(0, Math.min(100, value));
  return (
    <div className={cn('h-1.5 w-full rounded-full bg-hollow/25', className)} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}>
      <div className="h-full rounded-full bg-ink transition-[width] duration-500 ease-settle" style={{ width: percent ? `max(${percent}%, 6px)` : 0 }} />
    </div>
  );
};

/** A few plain numbers, each with a quiet label under it. Two to a row on phones. */
export const Figures: React.FC<{ items: { value: React.ReactNode; label: string }[]; className?: string }> = ({ items, className }) => (
  <dl className={cn('grid grid-cols-2 gap-x-6 gap-y-5 sm:flex sm:flex-wrap sm:gap-x-14', className)}>
    {items.map(({ value, label }) => (
      <div key={label} className="flex flex-col-reverse justify-end gap-0.5">
        <dt className="text-[15px] leading-[1.35] text-muted">{label}</dt>
        <dd className="text-[28px] font-medium leading-[1.15] tracking-[-.02em] tabular-nums">{value}</dd>
      </div>
    ))}
  </dl>
);

/* Small text ---------------------------------------------------------------------------------- */

/** A quiet status word. `tone="here"` for the one that needs attention. */
export const Badge: React.FC<{ children: React.ReactNode; tone?: 'quiet' | 'here' | 'danger'; className?: string }> = ({ children, tone = 'quiet', className }) => (
  <span className={cn('inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[14px]', { quiet: 'bg-wash text-muted', here: 'bg-here/25 text-ink', danger: 'bg-wash text-danger' }[tone], className)}>{children}</span>
);

/** Marks a feature that is planned but not switched on yet. */
export const SoonBadge: React.FC<{ className?: string }> = ({ className }) => <Badge className={cn('ml-2', className)}>Soon</Badge>;

/* Dialogs ------------------------------------------------------------------------------------- */

/** A dialog. Escape and a click outside close it; focus moves in and returns when it closes. */
export const Modal: React.FC<{ title: string; note?: React.ReactNode; onClose: () => void; children?: React.ReactNode; footer?: React.ReactNode; wide?: boolean; role?: 'dialog' | 'alertdialog' }> = ({ title, note, onClose, children, footer, wide, role = 'dialog' }) => {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const heading = useId();
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const inside = () => [...(box.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select, textarea, [tabindex="0"]') ?? [])];
    if (!box.current?.contains(document.activeElement)) (box.current?.querySelector<HTMLElement>('[autofocus], input, textarea, select') ?? box.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); }
      if (e.key !== 'Tab') return;
      const all = inside();
      const edge = e.shiftKey ? all[0] : all[all.length - 1];
      if (document.activeElement === edge || !box.current?.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? all[all.length - 1] : all[0])?.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); before?.focus?.(); };
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/50 sm:items-center sm:p-6" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} role={role} aria-modal="true" aria-labelledby={heading} tabIndex={-1}
        className={cn('animate-in flex max-h-[92dvh] w-full flex-col rounded-t-panel bg-panel text-ink outline-none sm:rounded-panel', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
        <div className="flex items-start justify-between gap-4 px-5 pb-2 pt-5 sm:px-6">
          <div className="min-w-0 pt-1"><h2 id={heading}>{title}</h2>{note && <p className="mt-1 text-muted">{note}</p>}</div>
          <IconButton label="Close" icon={X} size="sm" className="-mr-2" onClick={onClose} />
        </div>
        {children && <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3 sm:px-6">{children}</div>}
        {footer && <div className="flex flex-wrap justify-end gap-2 px-5 pb-5 pt-3 sm:px-6">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
};
