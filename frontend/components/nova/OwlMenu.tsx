import React, { useEffect, useRef } from 'react';
import { AudioLines, LucideIcon, MessageCircle, PhoneOff } from 'lucide-react';

interface OwlMenuProps {
  name: string;
  /** A press on the owl closes the menu by itself. */
  owl: React.RefObject<HTMLButtonElement | null>;
  onCall: boolean;
  onChat: () => void;
  onLive: () => void;
  onEndLive: () => void;
  onClose: (refocus: boolean) => void;
}

const Item: React.FC<{ icon: LucideIcon; title: string; note: string; onClick: () => void }> = ({ icon: Icon, title, note, onClick }) => (
  <button type="button" role="menuitem" tabIndex={-1} onClick={onClick}
    className="flex w-full items-start gap-3 rounded-[16px] px-3.5 py-2.5 text-left transition-colors hover:bg-field focus-visible:bg-field focus-visible:outline-offset-[-3px]">
    <Icon className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
    <span className="min-w-0"><span className="block font-medium">{title}</span><span className="block text-[15px] leading-snug text-muted">{note}</span></span>
  </button>
);

/** What to do with Ollie: write or talk. */
export const OwlMenu: React.FC<OwlMenuProps> = ({ name, owl, onCall, onChat, onLive, onEndLive, onClose }) => {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => {
      const at = e.target as Node;
      if (!box.current?.contains(at) && !owl.current?.contains(at)) onClose(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [owl, onClose]);

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); onClose(true); return; }
    const items = [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    items[(next + items.length) % items.length].focus();
  };

  return (
    <div ref={box} role="menu" aria-label={name} data-nova-ui onKeyDown={keys}
      className="animate-in fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom)+var(--dock,0px))] right-[104px] z-[115] w-[248px] rounded-[22px] bg-panel p-1.5 text-ink shadow-[0_8px_28px_rgba(0,0,0,.22)] motion-reduce:animate-none dark:shadow-[0_0_0_1px_rgb(var(--line)),0_8px_28px_rgba(0,0,0,.4)] lg:bottom-[calc(1.5rem+var(--dock,0px))] lg:right-[164px]">
      <Item icon={MessageCircle} title="Chat" note="Type a question" onClick={onChat} />
      {onCall
        ? <Item icon={PhoneOff} title="End live" note="Turn the microphone off" onClick={onEndLive} />
        : <Item icon={AudioLines} title="Ask live" note="Talk, and point at anything" onClick={onLive} />}
    </div>
  );
};
