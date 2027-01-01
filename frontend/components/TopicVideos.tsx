import React, { useEffect, useState } from 'react';
import { ExternalLink, Play } from 'lucide-react';
import { apiFetch } from '../services/apiClient';
import { Button, Modal } from './UIComponents';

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

const VideoLink: React.FC<{ video: Video; onPlay: () => void }> = ({ video, onPlay }) => (
  <li>
    <button type="button" onClick={onPlay} className="group flex w-full items-center gap-4 rounded-card text-left">
      <span className="relative aspect-video w-36 shrink-0 overflow-hidden rounded-card bg-tube">
        {video.thumbnail && <img src={video.thumbnail} alt="" loading="lazy" className="h-full w-full object-cover" />}
        <span className="absolute inset-0 m-auto grid h-9 w-9 place-items-center rounded-full bg-black/60 text-white">
          <Play className="h-4 w-4 translate-x-px" fill="currentColor" strokeWidth={0} />
        </span>
      </span>
      <span className="min-w-0">
        <span className="line-clamp-2 font-medium leading-snug">{video.title}</span>
        <span className="mt-0.5 block truncate text-[15px] text-muted">{video.channel}</span>
      </span>
    </button>
  </li>
);

export const TopicVideos: React.FC<{ topic: string; /** Shows the videos straight away, where finding them is the whole point. */ alwaysOpen?: boolean; className?: string }> = ({ topic, alwaysOpen = false, className }) => {
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(alwaysOpen);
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

  if (!enabled || topic.trim().length < 2) return null;

  return (
    <div className={className}>
      {!alwaysOpen && <Button variant="ghost" size="sm" className="-ml-3.5" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Hide videos' : 'Watch videos'}</Button>}

      {open && (
        <div className="mt-4" role="status">
          {error ? <p className="text-muted">{error}</p>
            : !videos ? <p className="text-muted">Finding short videos</p>
            : videos.length === 0 ? <p className="text-muted">No videos found for this topic</p>
            : (
              <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr))]">
                {videos.map(video => <VideoLink key={video.id} video={video} onPlay={() => setPlaying(video)} />)}
              </ul>
            )}
        </div>
      )}

      {playing && (
        <Modal wide title={playing.title} note={playing.channel} onClose={() => setPlaying(null)} footer={(
          <a href={playing.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-[var(--control)] items-center gap-2 rounded-full bg-wash px-4 font-medium transition-colors hover:bg-hollow/25">
            Open on YouTube<ExternalLink className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </a>
        )}>
          <div className="aspect-video w-full overflow-hidden rounded-card bg-tube">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(playing.id)}?autoplay=1&rel=0`}
              title={playing.title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              className="h-full w-full"
            />
          </div>
        </Modal>
      )}
    </div>
  );
};
