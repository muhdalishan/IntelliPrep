import React from 'react';
import { MicOff, MonitorUp } from 'lucide-react';
import { Avatar } from '../parts';
import { VideoView } from './media';

interface TileProps {
  name: string;
  you?: boolean;
  track: MediaStreamTrack | null;
  screen: boolean;
  mic: boolean;
  hand: boolean;
  speaking: boolean;
  weak?: boolean;
  reaction?: string;
  large?: boolean;
}

/** One person in the meeting: their video or initials. The ring is around whoever is speaking. */
export const Tile: React.FC<TileProps> = ({ name, you, track, screen, mic, hand, speaking, weak, reaction, large }) => (
  <div className="relative grid min-h-0 place-items-center overflow-hidden rounded-panel bg-panel">
    {track ? <VideoView track={track} mirrored={you && !screen} contain={screen} /> : <Avatar name={name} className={large ? 'h-20 w-20 text-[26px]' : 'h-14 w-14 text-[19px]'} />}
    {speaking && mic && <span aria-hidden="true" className="absolute inset-0 rounded-panel shadow-[inset_0_0_0_2px_rgb(var(--here))]" />}
    <div className="absolute inset-x-3 top-3 flex flex-wrap gap-1.5 text-[15px]">
      {hand && <span className="flex h-7 items-center rounded-full bg-here px-2.5 text-on">Hand raised</span>}
      {weak && <span className="flex h-7 items-center rounded-full bg-tube px-2.5" title="Their connection is weak; video may freeze">Weak connection</span>}
    </div>
    <div className="absolute bottom-3 left-3 flex h-7 max-w-[calc(100%-24px)] items-center gap-2 rounded-full bg-tube px-2.5 text-[14px]">
      {!mic && <MicOff className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-label="Muted" />}
      {screen && <MonitorUp className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-label="Sharing screen" />}
      <span className="truncate">{you && name !== 'You' ? `${name} (you)` : name}</span>
    </div>
    {reaction && <span key={reaction} className="ip-float-up pointer-events-none absolute bottom-12 right-5 text-[40px]">{reaction.split(':')[0]}</span>}
  </div>
);
