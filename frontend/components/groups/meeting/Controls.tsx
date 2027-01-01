import React, { useEffect, useRef, useState } from 'react';
import { Hand, LucideIcon, Mic, MicOff, MonitorUp, MonitorX, SmilePlus, Users, Video, VideoOff } from 'lucide-react';
import { RowMenu } from '../../RowMenu';
import { Button, cn } from '../../UIComponents';

const REACTIONS = ['👍', '👏', '😂', '❤️', '🎉', '🤔'];

const LOOK = {
  on: 'bg-done text-on hover:bg-white',
  off: 'text-white shadow-[inset_0_0_0_1.5px_rgb(var(--hollow))] hover:bg-white/10',
  now: 'bg-here text-on',
  plain: 'text-white hover:bg-white/10',
};

/** A round button in the bar. Pale: on. Hollow: off. Orange: the group is waiting on it. */
const Circle: React.FC<{ look: keyof typeof LOOK; label: string; icon: LucideIcon; onClick: () => void; pressed?: boolean; className?: string }> = ({ look, label, icon: Icon, onClick, pressed, className }) => (
  <button type="button" title={label} aria-label={label} aria-pressed={pressed} onClick={onClick} className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors duration-150 focus-visible:outline-white', LOOK[look], className)}>
    <Icon className="h-5 w-5" strokeWidth={1.75} />
  </button>
);

interface Devices { mic: boolean; cam: boolean; onMic: () => void; onCam: () => void }

export const DeviceCircles: React.FC<Devices> = ({ mic, cam, onMic, onCam }) => (
  <>
    <Circle look={mic ? 'on' : 'off'} label={mic ? 'Mute' : 'Unmute'} icon={mic ? Mic : MicOff} onClick={onMic} />
    <Circle look={cam ? 'on' : 'off'} label={cam ? 'Turn camera off' : 'Turn camera on'} icon={cam ? Video : VideoOff} onClick={onCam} />
  </>
);

interface ControlsProps extends Devices {
  screen: boolean;
  hand: boolean;
  people: boolean;
  onScreen: () => void;
  onHand: () => void;
  onPeople: () => void;
  onReact: (emoji: string) => void;
  onLeave: () => void;
}

export const Controls: React.FC<ControlsProps> = ({ screen, hand, people, onScreen, onHand, onPeople, onReact, onLeave, ...devices }) => {
  const [reacting, setReacting] = useState(false);
  const bar = useRef<HTMLDivElement>(null), emojis = useRef<HTMLDivElement>(null);
  const stopReacting = () => { setReacting(false); bar.current?.querySelector<HTMLElement>('[aria-haspopup=menu]')?.focus(); };
  useEffect(() => { if (reacting) emojis.current?.querySelector('button')?.focus(); }, [reacting]);
  return (
    <div ref={bar} className="relative flex shrink-0 items-center justify-center gap-2 px-2 pb-[max(12px,env(safe-area-inset-bottom))] sm:gap-3 sm:pb-6">
      {reacting && (
        <div ref={emojis} role="group" aria-label="Reactions" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); stopReacting(); } }}
          onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setReacting(false); }} className="animate-in absolute bottom-full mb-2 flex rounded-full bg-tube p-1">
          {REACTIONS.map(emoji => (
            <button key={emoji} type="button" aria-label={`React ${emoji}`} onClick={() => { stopReacting(); onReact(emoji); }} className="grid h-11 w-11 place-items-center rounded-full text-[22px] hover:bg-white/10 focus-visible:outline-white">{emoji}</button>
          ))}
        </div>
      )}
      <div className="flex items-center gap-1 rounded-full bg-tube p-1">
        <DeviceCircles {...devices} />
        <Circle look={screen ? 'on' : 'plain'} label={screen ? 'Stop sharing' : 'Share screen'} icon={screen ? MonitorX : MonitorUp} pressed={screen} onClick={onScreen} className="hidden sm:grid" />
        <Circle look={hand ? 'now' : 'plain'} label={hand ? 'Lower hand' : 'Raise hand'} icon={Hand} pressed={hand} onClick={onHand} />
        <RowMenu label="More meeting actions" className="[&>button]:h-11 [&>button]:w-11 [&>button]:text-white" items={[
          { label: 'Send a reaction', icon: SmilePlus, onSelect: () => setReacting(true) },
          { label: people ? 'Hide people' : 'Show people', icon: Users, onSelect: onPeople },
        ]} />
      </div>
      <Button aria-label="Leave meeting" className="h-11 px-5" onClick={onLeave}>Leave</Button>
    </div>
  );
};
