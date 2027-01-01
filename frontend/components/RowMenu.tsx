import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, LucideIcon, MoreHorizontal } from 'lucide-react';
import { Button, cn, IconButton } from './UIComponents';

export interface RowMenuItem {
  label: string;
  onSelect: () => void;
  icon?: LucideIcon;
  /** A quiet word after the label, such as a count. */
  note?: React.ReactNode;
  /** Set on a list of choices: marks the one in use. */
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
}

/** The actions a row or page needs only now and then, behind one quiet button. */
export const RowMenu: React.FC<{
  /** What a screen reader says for the button, such as "More for Deadlocks". */
  label: string;
  items: RowMenuItem[];
  /** Words on the button. Left out, it is three dots. */
  text?: React.ReactNode;
  /** An orange button, for the words one. */
  orange?: boolean;
  /** Which edge of the button the menu lines up with. */
  align?: 'left' | 'right';
  className?: string;
}> = ({ label, items, text, orange, align = 'right', className }) => {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const rows = () => [...(menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
  const close = (focus: boolean) => {
    setOpen(false);
    if (focus) box.current?.querySelector('button')?.focus();
  };

  useLayoutEffect(() => {
    if (!open || !menu.current || !box.current) return;
    // Near the bottom of the page the menu opens upwards, clear of a subject's section bar.
    const button = box.current.getBoundingClientRect();
    setUp(button.bottom + menu.current.offsetHeight > window.innerHeight - 88 && button.top > menu.current.offsetHeight);
    (menu.current.querySelector<HTMLElement>('[aria-checked=true]') ?? rows()[0])?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(true); return; }
    if (e.key === 'Tab') { setOpen(false); return; }
    const all = rows(), at = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    all[(next + all.length) % all.length]?.focus();
  };

  const button = { 'aria-haspopup': 'menu' as const, 'aria-expanded': open, 'aria-controls': open ? id : undefined, onClick: () => setOpen(!open) };
  return (
    <div ref={box} className={cn('relative shrink-0', className)}>
      {text !== undefined
        ? <Button variant="ghost" size="sm" className={orange ? 'bg-here text-on hover:bg-here hover:text-on hover:opacity-90' : undefined} aria-label={label} {...button}>{text}<ChevronDown className="h-4 w-4" strokeWidth={2} aria-hidden="true" /></Button>
        : <IconButton size="sm" icon={MoreHorizontal} label={label} {...button} />}
      {open && (
        <div ref={menu} id={id} role="menu" aria-label={label} onKeyDown={onKeyDown}
          className={cn('animate-in absolute z-40 w-max min-w-44 max-w-[min(20rem,calc(100vw-2rem))] rounded-card bg-panel p-1 text-ink shadow-[0_4px_16px_rgba(0,0,0,.18)] dark:bg-field', align === 'right' ? 'right-0' : 'left-0', up ? 'bottom-full mb-1' : 'top-full mt-1')}>
          {items.map(({ label: name, onSelect, icon: Icon, note, checked, danger, disabled }) => (
            <button key={name} type="button" role={checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={checked} tabIndex={-1} disabled={disabled}
              onClick={() => { close(true); onSelect(); }}
              className={cn('flex min-h-[var(--control)] w-full items-center gap-2.5 rounded-item px-3 py-2 text-left text-[15px] leading-snug hover:bg-wash focus-visible:outline-offset-[-2px] disabled:opacity-50', danger && 'text-danger')}>
              {Icon && <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />}
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{name}</span>
              {note !== undefined && <span className="tabular-nums text-muted">{note}</span>}
              {checked !== undefined && <Check className={cn('h-4 w-4 shrink-0', !checked && 'invisible')} strokeWidth={2} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
