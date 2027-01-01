import React, { useEffect, useRef, useState } from 'react';
import { MessageSquarePlus, NotebookPen, Settings2, X } from 'lucide-react';
import { useNova } from '../hooks/useNova';
import { Composer } from './nova/Composer';
import { Messages } from './nova/Messages';
import { NovaSettings } from './nova/NovaSettings';
import { OwlDoor } from './nova/OwlDoor';
import { useFace } from './nova/useFace';
import { Owl } from './Owl';
import { cn, IconButton } from './UIComponents';

// The owl is Nova. Closed, it waits behind a door at the right edge (OwlDoor). Open, it is a panel
// that slides in from the right and pushes the page left; it never floats over the page on a
// computer. The owner chose this and it is finished: fix faults here, don't redesign it.

const SLIDE = 380;

export const NovaAssistant: React.FC = () => {
  const nova = useNova();
  const { name, isOpen, setIsOpen, showSettings, setShowSettings, messages, thinking, listening, subjectName } = nova;
  const [wide, setWide] = useState(() => localStorage.getItem('nova_wide') === 'true');
  useEffect(() => { localStorage.setItem('nova_wide', String(wide)); }, [wide]);

  // The panel's contents stay until it has finished sliding away.
  const [present, setPresent] = useState(isOpen);
  const opened = useRef(false);
  useEffect(() => {
    if (isOpen) { opened.current = true; setPresent(true); return; }
    const timer = window.setTimeout(() => setPresent(false), SLIDE);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  // Narrower computers have no room for the sidebar, the page and Nova: the push moves the sidebar out.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-nova', isOpen);
    return () => document.documentElement.removeAttribute('data-nova');
  }, [isOpen]);

  const pose = useFace(nova);
  // The New chat button goes with the chat; focus stays in the panel, so Escape still closes it.
  const panel = useRef<HTMLElement>(null);
  const startOver = () => { nova.newChat(); panel.current?.focus({ preventScroll: true }); };
  const status = thinking ? 'Thinking' : listening ? 'Listening' : subjectName ? `Helping with ${subjectName}` : 'Your tutor';

  return (
    <>
      {!isOpen && !present && <OwlDoor name={name} hint={`Ask ${name}`} pose={pose} focusOnShow={opened.current} onOpen={() => setIsOpen(true)} />}
      <aside
        ref={panel} tabIndex={-1}
        aria-label={`${name}, your study assistant`} inert={!isOpen}
        onKeyDown={e => { if (e.key === 'Escape') setIsOpen(false); }}
        className={cn('ip-nova overflow-hidden outline-none bg-panel max-lg:fixed max-lg:inset-0 max-lg:z-50 lg:sticky lg:top-0 lg:h-dvh lg:shrink-0', isOpen ? (wide ? 'lg:w-[min(620px,42vw)] xl:w-[620px]' : 'lg:w-[min(440px,42vw)] xl:w-[440px]') : 'max-lg:translate-x-full lg:w-0', !isOpen && !present && 'invisible')}
      >
        {(isOpen || present) && (
          <div className={cn('flex h-full w-full flex-col', wide ? 'lg:w-[min(620px,42vw)] xl:w-[620px]' : 'lg:w-[min(440px,42vw)] xl:w-[440px]')}>
            <header className="flex h-[92px] shrink-0 items-center gap-3 pl-5 pr-4">
              <Owl pose={pose ?? 'idle'} className="h-14" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[20px] font-medium leading-tight">{name}</p>
                <p className="truncate text-[15px] text-muted" aria-live="polite">{status}</p>
              </div>
              <div className="flex shrink-0">
                {messages.length > 1 && !showSettings && <IconButton size="sm" label="Save this chat as notes" icon={NotebookPen} onClick={nova.saveChatAsNote} disabled={thinking} />}
                {messages.length > 0 && !showSettings && <IconButton size="sm" label="New chat" icon={MessageSquarePlus} onClick={startOver} />}
                <IconButton size="sm" label="Assistant settings" icon={Settings2} aria-pressed={showSettings} className={cn(showSettings && 'bg-field text-ink')} onClick={() => setShowSettings(!showSettings)} />
                <IconButton size="sm" label={`Close ${name}`} icon={X} onClick={() => setIsOpen(false)} />
              </div>
            </header>
            {showSettings ? <NovaSettings nova={nova} wide={wide} setWide={setWide} /> : <><Messages nova={nova} /><Composer nova={nova} /></>}
          </div>
        )}
      </aside>
    </>
  );
};
