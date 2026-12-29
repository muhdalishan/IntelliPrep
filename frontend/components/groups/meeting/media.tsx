import React, { useEffect, useRef } from 'react';
import type { DailyTrackState } from '@daily-co/daily-js';
import { cn } from '../../UIComponents';

/** A track that's on and can be shown or heard. */
export const playable = (t?: DailyTrackState) => (t && t.state === 'playable' ? t.persistentTrack ?? t.track ?? null : null);
/** Whether the person has this turned on (it may still be loading). */
export const isOn = (t?: DailyTrackState) => Boolean(t && t.state !== 'off' && t.state !== 'blocked');

export const VideoView: React.FC<{ track: MediaStreamTrack; mirrored?: boolean; contain?: boolean }> = ({ track, mirrored, contain }) => {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = new MediaStream([track]);
    el.play().catch(() => { /* starts as soon as the browser allows */ });
  }, [track]);
  return <video ref={ref} autoPlay playsInline muted className={cn('h-full w-full', contain ? 'object-contain' : 'object-cover', mirrored && '-scale-x-100')} />;
};

/** Plays one person's voice. Daily hands tracks to the app; the app plays them. */
export const AudioOut: React.FC<{ track: MediaStreamTrack }> = ({ track }) => {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = new MediaStream([track]);
    el.play().catch(() => { /* the Join click allows sound; this only fails if the tab never had one */ });
  }, [track]);
  return <audio ref={ref} autoPlay />;
};
