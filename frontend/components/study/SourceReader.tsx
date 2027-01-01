import React, { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowLeft, Download, FileText, Maximize2, Minimize2, Minus, Plus } from 'lucide-react';
import { Button, Card, cn, IconButton, Spinner } from '../UIComponents';
import { RowMenu } from '../RowMenu';
import { documentFile, documentText, StoredDocument } from '../../services/documentService';
import type { PreviewKind } from './DocumentPreview';

const Preview = lazy(() => import('./DocumentPreview'));
const Markdown = lazy(() => import('../NovaMarkdown'));

const STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
const kindOf = (type: string): PreviewKind | null =>
  type.includes('pdf') ? 'pdf' : type.includes('wordprocessingml') ? 'word' : type.includes('presentationml') ? 'slides' : type.startsWith('image/') ? 'picture' : type.startsWith('audio/') ? 'audio' : null;

const Loading: React.FC<{ children: string }> = ({ children }) => <p role="status" className="flex items-center gap-2.5 py-8 text-muted"><Spinner />{children}</p>;

/** What was read from the note: the words the AI works from. */
const NoteText: React.FC<{ doc?: StoredDocument; name: string; local?: string }> = ({ doc, name, local }) => {
  const [text, setText] = useState<string | null>(local || null);
  const [error, setError] = useState<string | null>(null);
  const readable = doc?.status === 'completed';
  useEffect(() => {
    setError(null);
    setText(local || null);
    if (local || !doc || !readable) return;
    let live = true;
    documentText(doc.id)
      .then(content => { if (live) setText(content); })
      .catch(e => { if (live) setError(e instanceof Error ? e.message : "Couldn't load this note."); });
    return () => { live = false; };
  }, [doc?.id, readable, local]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <p className="break-words py-4 text-danger">{error}</p>;
  if (text && /\.md$/i.test(name)) return <div className="max-w-[46em] leading-[1.65]"><Suspense fallback={<Loading>Opening the note</Loading>}><Markdown text={text} /></Suspense></div>;
  if (text) return <article className="max-w-[46em] whitespace-pre-wrap leading-[1.65] [overflow-wrap:anywhere]">{text}</article>;
  if (doc?.status === 'failed') return <p className="break-words py-4 text-muted">{doc.failure_reason || "Couldn't read this file"}</p>;
  if (doc && !readable) return <p className="py-4 text-muted">This note is still being read. Its text shows here once it is ready</p>;
  return doc ? <Loading>Opening the note</Loading> : <p className="py-4 text-muted">No text could be found in this note</p>;
};

/** A note, opened: the file as it looks, or the text read from it. */
export const SourceReader: React.FC<{ name: string; doc?: StoredDocument; local?: string; page?: number; onBack: () => void }> = ({ name, doc, local, page, onBack }) => {
  // Originals are kept private to whoever added them, so a classmate's shared note opens as text.
  const original = Boolean(doc?.owned) && !/\.(txt|md|csv)$/i.test(name);
  const [file, setFile] = useState<Blob | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<'file' | 'text'>('file');
  const [zoom, setZoom] = useState(1);
  const [full, setFull] = useState(false);
  const [sound, setSound] = useState<string | null>(null);

  useEffect(() => {
    if (!original || !doc) return;
    let live = true;
    documentFile(doc.id).then(blob => { if (live) setFile(blob); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [doc?.id, original]); // eslint-disable-line react-hooks/exhaustive-deps

  const kind = file ? kindOf(file.type) : null;
  useEffect(() => {
    if (!file || kind !== 'audio') return;
    const url = URL.createObjectURL(file);
    setSound(url);
    return () => { setSound(null); URL.revokeObjectURL(url); };
  }, [file, kind]);

  useEffect(() => {
    if (!full) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [full]);

  const canPreview = original && !failed && !(file && !kind);
  const pages = canPreview && kind !== 'audio';
  const showFile = pages && view === 'file';
  const step = (by: number) => setZoom(z => STEPS[Math.min(STEPS.length - 1, Math.max(0, STEPS.indexOf(z) + by))]);
  const download = () => {
    const url = URL.createObjectURL(file!);
    const link = Object.assign(document.createElement('a'), { href: url, download: name });
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const more = [
    ...(pages ? [
      { label: view === 'file' ? 'Show text only' : 'Show the original', icon: FileText, onSelect: () => setView(view === 'file' ? 'text' : 'file') },
      ...(full ? [] : [{ label: 'Full screen', icon: Maximize2, onSelect: () => setFull(true) }]),
    ] : []),
    ...(file ? [{ label: 'Download', icon: Download, onSelect: download }] : []),
  ];

  return (
    <Card role="region" aria-label={name} className={cn('min-w-0', full && 'fixed inset-0 z-[80] flex flex-col overflow-hidden rounded-none')}>
      <div className="mb-2 flex items-center gap-1">
        <Button size="sm" variant="ghost" icon={ArrowLeft} className="-ml-3.5 mr-auto" onClick={onBack}>Back</Button>
        {showFile && <>
          <IconButton size="sm" icon={Minus} label="Zoom out" disabled={zoom === STEPS[0]} onClick={() => step(-1)} />
          <button type="button" title="Fit to width" onClick={() => setZoom(1)} className="min-w-12 rounded-full py-2 text-center text-[15px] tabular-nums text-muted hover:text-ink">{Math.round(zoom * 100)}%</button>
          <IconButton size="sm" icon={Plus} label="Zoom in" disabled={zoom === STEPS[STEPS.length - 1]} onClick={() => step(1)} />
        </>}
        {full && <IconButton size="sm" icon={Minimize2} label="Leave full screen" onClick={() => setFull(false)} />}
        {more.length > 0 && <RowMenu label={`More for ${name}`} items={more} className="-mr-2" />}
      </div>
      <h2 className="mb-4 text-[18px] [overflow-wrap:anywhere]">{name}</h2>
      {original && !canPreview && <p className="mb-4 text-[15px] text-muted">The original couldn't be shown, so this is the text from it</p>}

      {showFile ? (
        <div className={cn(full ? 'min-h-0 flex-1' : 'h-[72dvh] min-h-[360px]')}>
          {file && kind
            ? <Suspense fallback={<Loading>Opening the file</Loading>}><Preview file={file} kind={kind} zoom={zoom} page={page} onFail={() => setFailed(true)} /></Suspense>
            : <Loading>Opening the file</Loading>}
        </div>
      ) : (
        <>
          {sound && <audio controls src={sound} className="mb-5 w-full" aria-label={`Play ${name}`} />}
          <div className={cn('overflow-y-auto pr-1', full ? 'min-h-0 flex-1' : 'max-h-[72dvh]')}><NoteText doc={doc} name={name} local={local} /></div>
        </>
      )}
    </Card>
  );
};
