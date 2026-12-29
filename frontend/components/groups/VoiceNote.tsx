import React, { useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { Spinner } from '../UIComponents';
import { formatSize, useFileUrl } from '../GroupMedia';
import type { GroupAttachment } from '../../services/groupService';
import { clock } from '../../hooks/useVoiceRecorder';

/** A voice note or other sound: a tube with a play circle, and the words under it once written out. */
export const VoiceNote: React.FC<{ groupId: string; file: GroupAttachment }> = ({ groupId, file }) => {
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(0);
  const { url, failed } = useFileUrl(groupId, file, started);
  const audio = useRef<HTMLAudioElement>(null);
  const measuring = useRef(false);

  // Browser recordings don't say how long they are until something seeks to the end.
  const measure = () => {
    const el = audio.current;
    if (!el) return;
    if (Number.isFinite(el.duration)) {
      setLength(el.duration);
      if (measuring.current) { measuring.current = false; el.currentTime = 0; el.play().catch(() => setPlaying(false)); }
    } else if (!measuring.current) { measuring.current = true; el.currentTime = 1e7; }
  };

  const toggle = () => {
    const el = audio.current;
    if (!el) { setStarted(true); return; }
    if (playing) el.pause(); else el.play().catch(() => setPlaying(false));
  };

  return (
    <div className="w-[320px] max-w-full rounded-[32px] bg-tube p-2 text-white">
      <div className="flex items-center gap-3">
        <button type="button" onClick={toggle} aria-label={`${playing ? 'Pause' : 'Play'} ${file.filename}`} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-done text-on transition-colors hover:bg-white focus-visible:outline-white">
          {started && !url && !failed ? <Spinner /> : playing ? <Pause className="h-5 w-5 fill-current" strokeWidth={0} /> : <Play className="ml-0.5 h-5 w-5 fill-current" strokeWidth={0} />}
        </button>
        <div className="min-w-0 flex-1 pr-4 leading-tight">
          <p className="truncate">{file.filename.replace(/\.\w+$/, '')}</p>
          {length > 0
            ? <input type="range" aria-label="Position" min={0} max={length} step="any" value={at} onChange={e => { if (audio.current) audio.current.currentTime = Number(e.target.value); setAt(Number(e.target.value)); }} className="mt-1 block h-4 w-full accent-[rgb(var(--here))]" />
            : <p className="text-[15px] text-soft">{failed ? "Couldn't load it" : formatSize(file.size_bytes)}</p>}
        </div>
        {length > 0 && <span className="shrink-0 pr-4 text-[15px] tabular-nums text-soft">{clock(Math.floor(playing || at ? at : length))}</span>}
      </div>
      {url && (
        <audio ref={audio} src={url} autoPlay className="hidden" onLoadedMetadata={measure} onDurationChange={measure}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { if (!measuring.current) { setPlaying(false); setAt(0); } }}
          onTimeUpdate={e => { if (!measuring.current) setAt(e.currentTarget.currentTime); }} />
      )}
      {file.transcript_status === 'pending' && <p className="px-3 pb-1.5 pt-2.5 text-[15px] text-soft">Writing it out</p>}
      {file.transcript_status === 'done' && file.transcript && <p className="whitespace-pre-wrap px-3 pb-2 pt-2.5 text-[16px] leading-snug [overflow-wrap:anywhere]">{file.transcript}</p>}
    </div>
  );
};
