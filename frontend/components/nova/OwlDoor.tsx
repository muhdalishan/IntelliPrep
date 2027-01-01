import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { OwlSays, useOwlLine } from '../../hooks/useOwlSays';
import { Owl, OwlPose } from '../Owl';
import { cn } from '../UIComponents';

// Ollie's way in. Once per page load a door slides in at the right edge, the owl walks out of it,
// and the door shuts and goes. From then on the owl leans in from the edge, out of the page's way,
// and steps out when it is pointed at or has something to say. It can be tickled, and picked up:
// it swings from the hand and glides home when let go. The owner chose this behaviour; keep it.

/** behind: off the screen. out: standing in view. peek: leaning in from the edge. */
type Place = 'behind' | 'out' | 'peek';
type Door = 'away' | 'shut' | 'open' | 'gone';
let arrived = false;
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const lineKey = (line: OwlSays) => `owl_quiet:${line.text}`;

interface OwlDoorProps {
  name: string;
  hint: string;
  pose?: OwlPose;
  focusOnShow?: boolean;
  /** Its menu or a live talk is open: it stays in view and has nothing else to say. */
  busy: boolean;
  menuOpen: boolean;
  button: React.RefObject<HTMLButtonElement | null>;
  onOpen: () => void;
}

export const OwlDoor: React.FC<OwlDoorProps> = ({ name, hint, pose, focusOnShow, busy, menuOpen, button, onOpen }) => {
  const [place, setPlace] = useState<Place>('behind');
  const [door, setDoor] = useState<Door>(arrived || calm() ? 'gone' : 'away');
  const [mood, setMood] = useState<OwlPose | null>(null);
  const [held, setHeld] = useState(false);
  const [closedLine, setClosedLine] = useState('');
  const carried = useRef<HTMLSpanElement>(null);
  const body = useRef<HTMLSpanElement>(null);
  const timers = useRef<{ home?: number; mood?: number }>({});
  const grab = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const flight = useRef({ x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, angle: 0, spin: 0, frame: 0 });
  const dropped = useRef(false);
  const tickle = useRef({ x: 0, y: 0, side: 1, busy: false });

  const line = useOwlLine();
  const saying = line && line.text !== closedLine && !sessionStorage.getItem(lineKey(line)) ? line : null;

  const feel = useCallback((next: OwlPose, ms: number) => {
    window.clearTimeout(timers.current.mood);
    setMood(next);
    timers.current.mood = window.setTimeout(() => setMood(null), ms);
  }, []);
  /** Steps out, then goes back to the doorway after a while. */
  const needed = useRef(busy);
  needed.current = busy;
  const comeOut = useCallback((ms: number) => {
    window.clearTimeout(timers.current.home);
    setPlace('out');
    if (needed.current) return;
    timers.current.home = window.setTimeout(() => setPlace('peek'), ms);
  }, []);
  const stay = () => { window.clearTimeout(timers.current.home); setPlace('out'); };

  useEffect(() => {
    if (focusOnShow) button.current?.focus({ preventScroll: true });
    const t = timers.current;
    const first = door !== 'gone';
    const steps: [number, () => void][] = first
      ? [[60, () => setDoor('shut')], [520, () => setDoor('open')], [900, () => { comeOut(6500); feel('hello', 4000); }], [2300, () => setDoor('shut')], [2850, () => setDoor('away')], [3400, () => { arrived = true; setDoor('gone'); }]]
      : [[calm() ? 0 : 120, () => comeOut(3000)]];
    const waiting = steps.map(([ms, run]) => window.setTimeout(run, ms));
    const f = flight.current;
    return () => { waiting.forEach(window.clearTimeout); window.clearTimeout(t.home); window.clearTimeout(t.mood); cancelAnimationFrame(f.frame); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the owl appears

  const words = saying?.text;
  useEffect(() => { if (words && arrived) comeOut(10_000); }, [words, comeOut]);

  const wasBusy = useRef(busy);
  useEffect(() => {
    if (wasBusy.current !== busy) comeOut(2500);
    wasBusy.current = busy;
  }, [busy, comeOut]);

  // It waddles whenever it changes place.
  const before = useRef(place);
  useEffect(() => {
    if (before.current === place) return;
    before.current = place;
    if (calm() || grab.current) return;
    body.current?.animate([0, 7, 0, -7, 0, 6, 0, -5, 0].map((r, i) => ({ transform: `translateY(${i % 2 ? -5 : 0}px) rotate(${r}deg)` })), { duration: 720, easing: 'ease-in-out' });
  }, [place]);

  const wiggle = () => {
    const t = tickle.current;
    if (t.busy || calm()) return;
    t.busy = true;
    t.side = -t.side;
    const s = t.side;
    feel('celebrating', 900);
    const play = body.current?.animate([
      { transform: 'none' }, { transform: `rotate(${9 * s}deg) scale(1.05, .94)` }, { transform: `rotate(${-8 * s}deg) translateY(-7px) scale(.96, 1.05)` },
      { transform: `rotate(${5 * s}deg) scale(1.03, .97)` }, { transform: 'none' },
    ], { duration: 420, easing: 'ease-in-out' });
    if (play) play.onfinish = () => { t.busy = false; }; else t.busy = false;
  };

  /** One spring carries the owl to the hand while it is held, and home with the speed it was let go. */
  const fly = () => {
    const f = flight.current;
    cancelAnimationFrame(f.frame);
    let last = performance.now();
    const step = (now: number) => {
      const holding = grab.current !== null;
      const [pull, drag] = holding ? [420, 34] : [36, 10];
      // Small fixed steps keep the spring steady when the browser drops frames.
      for (let left = Math.min(.05, (now - last) / 1000); left > 0; left -= .004) {
        const dt = Math.min(left, .004);
        f.vx += ((f.tx - f.x) * pull - f.vx * drag) * dt;
        f.vy += ((f.ty - f.y) * pull - f.vy * drag) * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        const lean = Math.max(-26, Math.min(26, f.vx * .022));
        f.spin += ((lean - f.angle) * 130 - f.spin * 15) * dt;
        f.angle += f.spin * dt;
      }
      last = now;
      const home = !holding && Math.hypot(f.x, f.y) < .4 && Math.hypot(f.vx, f.vy) < 6 && Math.abs(f.angle) < .3;
      if (carried.current) carried.current.style.transform = home ? '' : `translate(${f.x}px, ${f.y}px) rotate(${f.angle}deg)`;
      if (home) { Object.assign(f, { x: 0, y: 0, vx: 0, vy: 0, angle: 0, spin: 0 }); return; }
      f.frame = requestAnimationFrame(step);
    };
    f.frame = requestAnimationFrame(step);
  };

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    // Caught in the air, it carries on from where it is.
    grab.current = { x: e.clientX - flight.current.x, y: e.clientY - flight.current.y, moved: false };
    dropped.current = false;
  };
  const move = (e: React.PointerEvent) => {
    const g = grab.current;
    if (!g) {
      if (e.pointerType !== 'mouse') return;
      const t = tickle.current;
      if (Math.hypot(e.clientX - t.x, e.clientY - t.y) > 16) { t.x = e.clientX; t.y = e.clientY; wiggle(); }
      return;
    }
    const f = flight.current, x = e.clientX - g.x, y = e.clientY - g.y;
    if (!g.moved && Math.hypot(x - f.x, y - f.y) < 7) return;
    f.tx = x; f.ty = y;
    if (g.moved) { if (calm() && carried.current) carried.current.style.transform = `translate(${x}px, ${y}px)`; return; }
    g.moved = true;
    stay();
    window.clearTimeout(timers.current.mood);
    setMood('oops');
    setHeld(true);
    if (!calm()) fly();
  };
  const drop = () => {
    const g = grab.current, f = flight.current;
    grab.current = null;
    if (!g?.moved) return;
    dropped.current = true;
    setHeld(false);
    f.tx = 0; f.ty = 0;
    comeOut(3200);
    if (calm()) { setMood(null); if (carried.current) carried.current.style.transform = ''; return; }
    feel('hello', 1400);
  };

  const hush = () => { if (line) { sessionStorage.setItem(lineKey(line), '1'); setClosedLine(line.text); } };

  return (
    <div data-nova-ui className="max-lg:[[data-answering]_&]:hidden pointer-events-none fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom)+var(--dock,0px))] right-0 z-40 h-[84px] w-[150px] text-ink lg:bottom-6 lg:h-[128px] lg:w-[230px]">
      {saying && place === 'out' && !held && !busy && (
        <div
          className="animate-in pointer-events-auto absolute bottom-2 right-[130px] hidden w-[260px] rounded-[22px] bg-panel p-3.5 pl-4 text-[15px] leading-snug shadow-[0_8px_28px_rgba(0,0,0,.22)] ring-2 ring-here lg:block [@media(max-height:700px)]:w-[240px] [@media(max-height:700px)]:p-3"
          onPointerEnter={stay}
          onPointerLeave={() => comeOut(3000)}
        >
          <p className="pr-7">{saying.text}</p>
          <button type="button" onClick={hush} aria-label="Dismiss" className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-field hover:text-ink"><X className="h-[16px] w-[16px]" /></button>
          {saying.action && <button type="button" onClick={() => { hush(); saying.action?.run(); }} className="mt-2.5 h-9 rounded-full bg-btn px-3.5 text-[15px] font-medium text-btntext hover:opacity-90">{saying.action.label}</button>}
        </div>
      )}
      {/* The door, only while the owl arrives. Inside is the page colour, so the owl reads against it. */}
      {door !== 'gone' && (
        <span aria-hidden="true" className={cn('absolute bottom-0 right-0 h-full w-9 rounded-tl-[20px] border-l-[3px] border-t-[3px] border-here bg-ground transition-transform duration-500 ease-settle [perspective:420px] lg:w-[62px] lg:rounded-tl-[30px]', door === 'away' && 'translate-x-[110%]')}>
          <span className={cn('absolute inset-0 origin-left rounded-tl-[18px] bg-tube transition-transform duration-500 ease-settle lg:rounded-tl-[28px]', door === 'open' && '[transform:rotateY(-104deg)]')}>
            <span className="absolute right-2 top-1/2 h-2 w-2 rounded-full bg-here lg:right-3 lg:h-2.5 lg:w-2.5" />
          </span>
        </span>
      )}
      <span className={cn('absolute bottom-0 right-0 transition-transform duration-700 ease-in-out', { behind: 'translate-x-[115%]', out: door === 'open' || door === 'shut' ? 'translate-x-[-34px] lg:translate-x-[-58px]' : 'translate-x-[-8px] lg:translate-x-[-20px]', peek: 'translate-x-[44%] rotate-[-9deg]' }[place])}>
        <span ref={carried} className="block origin-[50%_30%] will-change-transform">
          <button
            ref={button} type="button" aria-label={`Ask ${name}`} aria-haspopup="menu" aria-expanded={menuOpen} title={held ? undefined : hint}
            className={cn('pointer-events-auto block touch-none select-none rounded-[28px]', held ? 'cursor-grabbing' : 'cursor-grab')}
            onPointerDown={down} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop}
            onPointerEnter={e => { if (e.pointerType === 'mouse') stay(); }} onPointerLeave={() => { if (!grab.current) comeOut(1500); }}
            onFocus={stay} onBlur={() => comeOut(800)}
            onClick={() => { if (dropped.current) { dropped.current = false; return; } onOpen(); }}
          >
            {/* The drawing's eyes and beak are holes; the patch behind them keeps the door from showing through. */}
            {/* Presses go to the button: a pose change replaces the drawing, and a quick tap on it would be lost. */}
            <span ref={body} className="relative block origin-bottom"><span className="absolute left-[26.7%] top-[32%] h-[33%] w-[43%] bg-ground" /><Owl pose={mood ?? pose ?? (place === 'peek' ? 'idle' : 'hello')} className="pointer-events-none relative block h-[72px] lg:h-[112px]" /></span>
          </button>
        </span>
      </span>
    </div>
  );
};
