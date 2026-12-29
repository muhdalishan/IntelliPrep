import React, { useEffect, useRef, useState } from 'react';
import { cn } from '../../components/UIComponents';
import { SECTIONS, SectionId } from './SettingsSection';

// Every group is on one page; this tube jumps to one and follows the scroll.

const element = (id: SectionId) => document.getElementById(`settings-${id}`);

export const useSectionJump = () => {
  const [current, setCurrent] = useState<SectionId>('profile');
  // While a jump is still scrolling, the sections it passes are not "where you are".
  const jumpingUntil = useRef(0);

  useEffect(() => {
    const page = document.getElementById('page');
    if (!page) return;
    const follow = () => {
      if (Date.now() < jumpingUntil.current) return;
      const top = page.getBoundingClientRect().top;
      const atEnd = page.scrollTop > 0 && page.scrollTop + page.clientHeight >= page.scrollHeight - 4;
      const passed = SECTIONS.filter(({ id }) => (element(id)?.getBoundingClientRect().top ?? Infinity) - top < 180);
      setCurrent(atEnd ? 'account' : passed[passed.length - 1]?.id ?? 'profile');
    };
    page.addEventListener('scroll', follow, { passive: true });
    return () => page.removeEventListener('scroll', follow);
  }, []);

  const jump = (id: SectionId) => {
    jumpingUntil.current = Date.now() + 900;
    setCurrent(id);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element(id)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  };
  return { current, jump };
};

export const SettingsNav: React.FC<{ current: SectionId; onJump: (id: SectionId) => void }> = ({ current, onJump }) => {
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const on = bar.current?.querySelector<HTMLElement>('[aria-current]');
    if (on && bar.current) bar.current.scrollTo({ left: on.offsetLeft - bar.current.clientWidth / 2 + on.clientWidth / 2, behavior: 'smooth' });
  }, [current]);
  return (
    <nav ref={bar} aria-label="Settings" className="no-scrollbar sticky top-2 z-20 -mx-2 flex overflow-x-auto rounded-full bg-tube p-2 lg:top-4 lg:mx-0 lg:justify-between">
      {SECTIONS.map(({ id, label }) => (
        <button key={id} type="button" onClick={() => onJump(id)} aria-current={id === current ? 'location' : undefined}
          className={cn('h-11 shrink-0 whitespace-nowrap rounded-full px-4 transition-colors duration-200 focus-visible:outline-offset-[-3px] focus-visible:outline-white lg:h-12 xl:px-5', id === current ? 'bg-here font-medium text-on' : 'text-soft hover:text-white')}>
          {label}
        </button>
      ))}
    </nav>
  );
};
