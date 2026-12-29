import React, { useState } from 'react';
import { Hand, LucideIcon, Mic, MicOff, MonitorUp, MonitorX, SmilePlus, Users, Video, VideoOff } from 'lucide-react';
import { Button, cn } from '../../UIComponents';

const REACTIONS = ['👍', '👏', '😂', '❤️', '🎉', '🤔'];

const LOOK = {
  on: 'bg-done text-on hover:bg-white',
  off: 'text-white shadow-[inset_0_0_0_3px_rgb(var(--hollow))] hover:bg-white/10',
  now: 'bg-here text-on',
  plain: 'text-white hover:bg-white/10',
};

/** A circle in the tube. Pale: on. Hollow: off. Orange: the group is waiting on it. */
const Circle: React.FC<{ look: keyof typeof LOOK; label: string; icon: LucideIcon; onClick: () => void; pressed?: boolean; className?: string }> = ({ look, label, icon: Icon, onClick, pressed, className }) => (
  <button type="button" title={label} aria-label={label} aria-pressed={pressed} onClick={onClick} className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-full transition-colors duration-150 focus-visible:outline-white sm:h-14 sm:w-14', LOOK[look], className)}>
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
  return (
    <div className="relative flex shrink-0 items-center justify-center gap-2 px-2 pb-[max(12px,env(safe-area-inset-bottom))] sm:gap-3 sm:pb-6">
      {reacting && (
        <div role="group" aria-label="Reactions" className="animate-in absolute bottom-full mb-2 flex rounded-full bg-tube p-1.5 shadow-[0_0_0_4px_rgb(var(--ground))]">
          {REACTIONS.map(emoji => (
            <button key={emoji} type="button" aria-label={`React ${emoji}`} onClick={() => { setReacting(false); onReact(emoji); }} className="grid h-12 w-12 place-items-center rounded-full text-[25px] hover:bg-white/10 focus-visible:outline-white">{emoji}</button>
          ))}
        </div>
      )}
      <div className="flex gap-1 rounded-full bg-tube p-1.5 sm:gap-1.5 sm:p-2">
        <DeviceCircles {...devices} />
        <Circle look={screen ? 'on' : 'plain'} label={screen ? 'Stop sharing' : 'Share screen'} icon={screen ? MonitorX : MonitorUp} pressed={screen} onClick={onScreen} className="hidden sm:grid" />
        <Circle look={hand ? 'now' : 'plain'} label={hand ? 'Lower hand' : 'Raise hand'} icon={Hand} pressed={hand} onClick={onHand} />
        <Circle look={reacting ? 'on' : 'plain'} label="Send a reaction" icon={SmilePlus} pressed={reacting} onClick={() => setReacting(!reacting)} />
        <Circle look={people ? 'on' : 'plain'} label="People" icon={Users} pressed={people} onClick={onPeople} />
      </div>
      <Button aria-label="Leave meeting" className="h-[60px] px-5 sm:h-[72px] sm:px-8 sm:text-[19px]" onClick={onLeave}>Leave</Button>
    </div>
  );
};
