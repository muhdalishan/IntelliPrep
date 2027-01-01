import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ASSISTANT } from '../services/assistantName';
import { AudioLines, MessageSquarePlus, NotebookPen, X } from 'lucide-react';
import { useLive } from '../hooks/useLive';
import { useNova } from '../hooks/useNova';
import { Composer } from './nova/Composer';
import { LiveBar, PointRing } from './nova/LiveBar';
import { Messages } from './nova/Messages';
import { OwlDoor } from './nova/OwlDoor';
import { OwlMenu } from './nova/OwlMenu';
import { useFace } from './nova/useFace';
import { Owl } from './Owl';
import { cn, IconButton } from './UIComponents';

// The owl is Ollie. Closed, it waits behind a door at the right edge (OwlDoor). Pressed, it offers a
// chat or a live talk. Chat is a panel that slides in from the right and pushes the page left; it
// never floats over the page on a computer. Live is a small bar beside the owl, so the page stays
// free to point at. The owner chose the door and the panel: fix faults there, don't redesign them.

const SLIDE = 380;

export const NovaAssistant: React.FC = () => {
  const nova = useNova();
  const { name, isOpen, setIsOpen, messages, thinking, listening, subjectName } = nova;

  // The panel's contents stay until it has finished sliding away.
  const [present, setPresent] = useState(isOpen);
  const opened = useRef(false);
  useEffect(() => {
    if (isOpen) { opened.current = true; setPresent(true); return; }
    const timer = window.setTimeout(() => setPresent(false), SLIDE);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  // Narrower computers have no room for the sidebar, the page and Ollie: the push moves the sidebar out.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-nova', isOpen);
    return () => document.documentElement.removeAttribute('data-nova');
  }, [isOpen]);

  const live = useLive({ assistantName: name.trim() || ASSISTANT, subjectId: nova.currentSubjectId, onSpoken: nova.addSpoken });
  const onCall = live.phase === 'connecting' || live.phase === 'live';
  const [menuOpen, setMenuOpen] = useState(false);
  const owl = useRef<HTMLButtonElement>(null);
  // The panel would cover what the student wants to point at.
  const askLive = () => { setMenuOpen(false); setIsOpen(false); owl.current?.focus({ preventScroll: true }); void live.start(); };
  const closeMenu = useCallback((refocus: boolean) => { setMenuOpen(false); if (refocus) owl.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { if (isOpen) setMenuOpen(false); }, [isOpen]);

  const pose = useFace(nova, live);
  // The New chat button goes with the chat; focus stays in the panel, so Escape still closes it.
  const panel = useRef<HTMLElement>(null);
  const startOver = () => { nova.newChat(); panel.current?.focus({ preventScroll: true }); };
  const status = thinking ? 'Thinking' : listening ? 'Listening' : subjectName ? `Helping with ${subjectName}` : 'Your tutor';

  return (
    <>
      {!isOpen && !present && (
        <>
          <OwlDoor name={name} hint={`Ask ${name}`} pose={pose} focusOnShow={opened.current} button={owl}
            busy={menuOpen || live.phase !== 'off'} menuOpen={menuOpen} onOpen={() => setMenuOpen(open => !open)} />
          {menuOpen && <OwlMenu name={name} owl={owl} onCall={onCall} onChat={() => setIsOpen(true)} onLive={askLive} onEndLive={() => { live.stop(); closeMenu(true); }} onClose={closeMenu} />}
        </>
      )}
      {live.outline && <PointRing {...live.outline} />}
      {live.phase !== 'off' && !menuOpen && !isOpen && <LiveBar live={live} name={name} floating />}
      <aside
        ref={panel} tabIndex={-1} data-nova-ui
        aria-label={`${name}, your study assistant`} inert={!isOpen}
        onKeyDown={e => { if (e.key === 'Escape') setIsOpen(false); }}
        className={cn('ip-nova overflow-hidden outline-none bg-panel max-lg:fixed max-lg:inset-0 max-lg:z-50 lg:sticky lg:top-0 lg:h-dvh lg:shrink-0', isOpen ? 'lg:w-[min(440px,42vw)] xl:w-[440px]' : 'max-lg:translate-x-full lg:w-0', !isOpen && !present && 'invisible')}
      >
        {(isOpen || present) && (
          <div className="flex h-full w-full flex-col lg:w-[min(440px,42vw)] xl:w-[440px]">
            <header className="flex h-[92px] shrink-0 items-center gap-3 pl-5 pr-4">
              <Owl pose={pose ?? 'idle'} className="h-14" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[20px] font-medium leading-tight">{name}</p>
                <p className="truncate text-[15px] text-muted" aria-live="polite">{status}</p>
              </div>
              <div className="flex shrink-0">
                {!onCall && <IconButton size="sm" label="Ask live" icon={AudioLines} onClick={askLive} />}
                {messages.length > 1 && <IconButton size="sm" label="Save this chat as notes" icon={NotebookPen} onClick={nova.saveChatAsNote} disabled={thinking} />}
                {messages.length > 0 && <IconButton size="sm" label="New chat" icon={MessageSquarePlus} onClick={startOver} />}
                <IconButton size="sm" label={`Close ${name}`} icon={X} onClick={() => setIsOpen(false)} />
              </div>
            </header>
            {live.phase !== 'off' && <LiveBar live={live} name={name} />}
            <Messages nova={nova} />
            <Composer nova={nova} micInUse={onCall} />
          </div>
        )}
      </aside>
    </>
  );
};
