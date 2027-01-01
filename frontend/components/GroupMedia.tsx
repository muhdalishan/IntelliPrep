import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, File as FileIcon, FileArchive, FileAudio, FileImage, FileSpreadsheet, FileText, FileVideo, LucideIcon, Maximize2, Play, Presentation, X } from 'lucide-react';
import { Button, cn, IconButton, Spinner } from './UIComponents';
import { fileBlob, GroupAttachment } from '../services/groupService';
import { VoiceNote } from './groups/VoiceNote';

// Files in the group chat, shown by what they are: photos inline, video and audio players,
// PDFs previewed in a viewer, and everything else as a card to download.

export type MediaKind = 'image' | 'video' | 'audio' | 'pdf' | 'doc' | 'sheet' | 'slides' | 'text' | 'archive' | 'file';

export const mediaKind = (type: string, name = ''): MediaKind => {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (/word/.test(type) || ['doc', 'docx'].includes(ext)) return 'doc';
  if (/sheet|excel/.test(type) || ['xls', 'xlsx', 'csv'].includes(ext)) return 'sheet';
  if (/presentation|powerpoint/.test(type) || ['ppt', 'pptx'].includes(ext)) return 'slides';
  if (/zip/.test(type) || ext === 'zip') return 'archive';
  if (type.startsWith('text/')) return 'text';
  return 'file';
};

export const KIND: Record<MediaKind, { icon: LucideIcon; label: string }> = {
  image: { icon: FileImage, label: 'Image' },
  video: { icon: FileVideo, label: 'Video' },
  audio: { icon: FileAudio, label: 'Audio' },
  pdf: { icon: FileText, label: 'PDF' },
  doc: { icon: FileText, label: 'Word' },
  sheet: { icon: FileSpreadsheet, label: 'Spreadsheet' },
  slides: { icon: Presentation, label: 'Slides' },
  text: { icon: FileText, label: 'Text' },
  archive: { icon: FileArchive, label: 'Zip' },
  file: { icon: FileIcon, label: 'File' },
};

export const formatSize = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

// One download per file for the whole session; previews reuse the same object URL.
const urls = new Map<string, Promise<string>>();
const fileUrl = (groupId: string, file: GroupAttachment) => {
  if (!urls.has(file.id)) {
    const loading = fileBlob(groupId, file.id).then(blob => URL.createObjectURL(blob));
    loading.catch(() => urls.delete(file.id));
    urls.set(file.id, loading);
  }
  return urls.get(file.id)!;
};

/** Uses a file that is already here instead of downloading it: one being sent, or the id it was shown under before. */
export const keepFileUrl = (id: string, from: Blob | string) => {
  const url = typeof from === 'string' ? urls.get(from) : Promise.resolve(URL.createObjectURL(from));
  if (url) urls.set(id, url);
};
export const dropFileUrl = (id: string) => {
  void urls.get(id)?.then(url => URL.revokeObjectURL(url));
  urls.delete(id);
};

export const useFileUrl = (groupId: string, file: GroupAttachment, enabled: boolean) => {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fileUrl(groupId, file).then(u => live && setUrl(u)).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [groupId, file.id, enabled]); // eslint-disable-line react-hooks/exhaustive-deps -- the same file can arrive as a new object
  return { url, failed };
};

export const downloadFile = async (groupId: string, file: GroupAttachment) => {
  const a = document.createElement('a');
  a.href = await fileUrl(groupId, file);
  a.download = file.filename;
  a.click();
};

/** Full-screen viewer for photos, PDFs and video. Always dark, so the file stands out. */
export const MediaViewer: React.FC<{ groupId: string; file: GroupAttachment; onClose: () => void }> = ({ groupId, file, onClose }) => {
  const kind = mediaKind(file.content_type, file.filename);
  const { url, failed } = useFileUrl(groupId, file, true);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); before?.focus?.(); };
  }, []);

  return createPortal(
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={file.filename} onClick={onClose} className="dark animate-in fixed inset-0 z-[115] flex flex-col bg-ground text-ink outline-none">
      <div className="flex shrink-0 items-center gap-2 px-4 py-3 lg:px-8" onClick={e => e.stopPropagation()}>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{file.filename}</p>
          <p className="text-[15px] text-muted">{KIND[kind].label}, {formatSize(file.size_bytes)}</p>
        </div>
        <Button variant="secondary" onClick={() => downloadFile(groupId, file)}>Download</Button>
        <IconButton icon={X} label="Close viewer" onClick={onClose} />
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-4 pt-0 lg:px-8 lg:pb-8">
        {failed ? <p className="text-muted">Couldn't open this file</p>
          : !url ? <Spinner className="h-7 w-7" />
          : kind === 'image' ? <img src={url} alt={file.filename} onClick={e => e.stopPropagation()} className="max-h-full max-w-full rounded-card object-contain" />
          : kind === 'video' ? <video src={url} controls autoPlay onClick={e => e.stopPropagation()} className="max-h-full max-w-full rounded-card" />
          : kind === 'pdf' ? <iframe src={url} title={file.filename} className="h-full w-full max-w-5xl rounded-card bg-panel" />
          : <p className="text-muted">There's no preview for this type of file. Download it to open it</p>}
      </div>
    </div>,
    document.body,
  );
};

export const Thumb: React.FC<{ groupId: string; file: GroupAttachment; onOpen: () => void; className?: string }> = ({ groupId, file, onOpen, className }) => {
  const { url, failed } = useFileUrl(groupId, file, true);
  return (
    <button type="button" onClick={onOpen} aria-label={`Open ${file.filename}`} className={cn('grid place-items-center overflow-hidden rounded-panel bg-wash text-muted', className)}>
      {url ? <img src={url} alt={file.filename} className="h-full w-full object-cover transition-opacity duration-150 hover:opacity-90" />
        : failed ? <FileImage className="h-6 w-6" strokeWidth={1.75} /> : <Spinner />}
    </button>
  );
};

const VideoTile: React.FC<{ groupId: string; file: GroupAttachment }> = ({ groupId, file }) => {
  const [play, setPlay] = useState(false);
  const { url, failed } = useFileUrl(groupId, file, play);
  if (play && url) return <video src={url} controls autoPlay className="w-[360px] max-w-full rounded-panel bg-tube" />;
  return (
    <button type="button" onClick={() => setPlay(true)} aria-label={`Play ${file.filename}`} className="relative grid aspect-video w-[360px] max-w-full place-items-center overflow-hidden rounded-panel bg-tube text-white">
      <span className="grid h-12 w-12 place-items-center rounded-full bg-done text-on">{play && !failed ? <Spinner /> : <Play className="ml-0.5 h-5 w-5 fill-current" strokeWidth={0} />}</span>
      <span className="absolute inset-x-5 bottom-3.5 truncate text-left text-[15px] text-soft">{failed ? "Couldn't load this video" : `${file.filename}, ${formatSize(file.size_bytes)}`}</span>
    </button>
  );
};

export const FileCard: React.FC<{ groupId: string; file: GroupAttachment; onPreview?: () => void; className?: string }> = ({ groupId, file, onPreview, className }) => {
  const { icon: Icon, label } = KIND[mediaKind(file.content_type, file.filename)];
  return (
    <div className={cn('flex w-full items-center gap-3 rounded-panel bg-wash py-2 pl-3.5 pr-1.5', className)}>
      <Icon className="h-5 w-5 shrink-0 text-muted" strokeWidth={1.75} />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="line-clamp-2 [overflow-wrap:anywhere]" title={file.filename}>{file.filename}</p>
        <p className="mt-0.5 text-[15px] text-muted">{label}, {formatSize(file.size_bytes)}</p>
      </div>
      <div className="flex shrink-0">
        {onPreview && <IconButton size="sm" className="hover:bg-hollow/25" icon={Maximize2} label={`Preview ${file.filename}`} onClick={onPreview} />}
        <IconButton size="sm" className="hover:bg-hollow/25" icon={Download} label={`Download ${file.filename}`} onClick={() => downloadFile(groupId, file)} />
      </div>
    </div>
  );
};

/** All of a message's files, laid out by type. */
export const MessageMedia: React.FC<{ groupId: string; files: GroupAttachment[]; onOpen: (file: GroupAttachment) => void }> = ({ groupId, files, onOpen }) => {
  const images = files.filter(f => mediaKind(f.content_type, f.filename) === 'image');
  const rest = files.filter(f => mediaKind(f.content_type, f.filename) !== 'image');
  const single = images.length === 1;
  return (
    <>
      {images.length > 0 && (
        <div className={cn('grid w-[360px] max-w-full gap-1.5', !single && 'grid-cols-2')}>
          {images.map((file, i) => <Thumb key={i} groupId={groupId} file={file} onOpen={() => onOpen(file)} className={single ? 'aspect-[4/3]' : images.length === 3 && i === 0 ? 'col-span-2 aspect-[2/1]' : 'aspect-square'} />)}
        </div>
      )}
      {rest.map((file, i) => {
        const kind = mediaKind(file.content_type, file.filename);
        if (kind === 'video') return <VideoTile key={i} groupId={groupId} file={file} />;
        if (kind === 'audio') return <VoiceNote key={i} groupId={groupId} file={file} />;
        return <FileCard key={i} groupId={groupId} file={file} onPreview={kind === 'pdf' ? () => onOpen(file) : undefined} className="w-[340px] max-w-full" />;
      })}
    </>
  );
};
