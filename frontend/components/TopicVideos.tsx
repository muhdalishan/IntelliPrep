import React, { useEffect, useState } from 'react';
import { ExternalLink, Loader2, PlaySquare, X } from 'lucide-react';
import { apiFetch } from '../services/apiClient';
import { cn } from './UIComponents';

// A few short YouTube videos on a topic, opened on request (each search uses YouTube quota).
// Videos play inside the app with YouTube's no-cookie player; hidden when the server has no key.

interface Video {
  id: string;
  title: string;
  channel: string;
  thumbnail: string;
  url: string;
}

let enabledCheck: Promise<boolean> | null = null;
const videosEnabled = () => {
  enabledCheck ??= apiFetch<{ enabled: boolean }>('/videos/status').then(r => r.enabled).catch(() => false);
  return enabledCheck;
};

export const TopicVideos: React.FC<{ topic: string; className?: string }> = ({ topic, className }) => {
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<Video | null>(null);

  useEffect(() => { videosEnabled().then(setEnabled); }, []);

  useEffect(() => {
    if (!open || videos || error) return;
    apiFetch<Video[]>(`/videos?topic=${encodeURIComponent(topic.slice(0, 120))}`)
      .then(setVideos)
      .catch(e => setError(e instanceof Error ? e.message : "Couldn't find videos."));
  }, [open, topic, videos, error]);

  useEffect(() => {
    if (!playing) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPlaying(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playing]);

  if (!enabled || topic.trim().length < 2) return null;

  return (
    <div className={className}>
      <button
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-white/[.06] dark:hover:text-white"
      >
        <PlaySquare className="h-3.5 w-3.5 text-red-500" /> {open ? 'Hide videos' : 'Watch videos'}
      </button>

      {open && (
        <div className="mt-2">
          {error ? (
            <p className="text-xs text-gray-500">{error}</p>
          ) : !videos ? (
            <p className="flex items-center gap-2 text-xs text-gray-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Finding short videos…</p>
          ) : videos.length === 0 ? (
            <p className="text-xs text-gray-500">No videos found for this topic.</p>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {videos.map(v => (
                <li key={v.id}>
                  <button onClick={() => setPlaying(v)} className="group flex w-full gap-3 rounded-xl p-1.5 text-left hover:bg-gray-50 dark:hover:bg-white/[.04]">
                    <span className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-lg bg-gray-200 dark:bg-white/[.06]">
                      {v.thumbnail && <img src={v.thumbnail} alt="" loading="lazy" className="h-full w-full object-cover" />}
                      <span className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/25">
                        <PlaySquare className="h-6 w-6 text-white opacity-0 drop-shadow transition-opacity group-hover:opacity-100" />
                      </span>
                    </span>
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-[13px] font-medium text-gray-900 dark:text-gray-100">{v.title}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-gray-500">{v.channel}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {playing && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4" role="dialog" aria-label={playing.title} onClick={() => setPlaying(null)}>
          <div className="w-full max-w-4xl" onClick={e => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between gap-3 text-white">
              <p className="truncate text-sm font-medium">{playing.title}</p>
              <div className="flex shrink-0 items-center gap-1">
                <a href={playing.url} target="_blank" rel="noopener noreferrer" className="flex h-8 items-center gap-1.5 rounded-md px-2 text-xs text-white/70 hover:bg-white/10 hover:text-white">
                  <ExternalLink className="h-3.5 w-3.5" /> YouTube
                </a>
                <button onClick={() => setPlaying(null)} aria-label="Close video" className="flex h-8 w-8 items-center justify-center rounded-md text-white/70 hover:bg-white/10 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className={cn('aspect-video w-full overflow-hidden rounded-xl bg-black')}>
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(playing.id)}?autoplay=1&rel=0`}
                title={playing.title}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                className="h-full w-full"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
