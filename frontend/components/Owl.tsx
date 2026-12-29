import React from 'react';
import { cn } from './UIComponents';

export type OwlPose = 'idle' | 'hello' | 'thinking' | 'listening' | 'talking' | 'celebrating' | 'asleep' | 'reading' | 'pointing' | 'oops';

// Every pose shares one canvas and one skeleton, so they swap in place. Drawn by mascot/tools/draw.mjs.
// The body takes the text colour, so it works on any background; only the eyes are orange.
const files = import.meta.glob('../assets/owl/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const POSES = Object.fromEntries(Object.entries(files).map(([path, svg]) => [path.split('/').pop()!.replace('.svg', ''), svg]));

/** The mascot. Set the size with a height class; it keeps its shape. Decorative unless given a label. */
export const Owl: React.FC<{ pose?: OwlPose; className?: string; label?: string }> = ({ pose = 'idle', className, label }) => (
  <span
    className={cn('owl inline-block aspect-[360/312] h-40 shrink-0', className)}
    data-pose={pose}
    role={label ? 'img' : undefined}
    aria-label={label}
    aria-hidden={label ? undefined : true}
    dangerouslySetInnerHTML={{ __html: POSES[pose] ?? POSES.idle ?? '' }}
  />
);
