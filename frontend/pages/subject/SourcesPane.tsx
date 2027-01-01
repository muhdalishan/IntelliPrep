import React, { useEffect, useRef, useState } from 'react';
import { FileText, Image, Mic, Presentation, Trash2 } from 'lucide-react';
import { RowMenu } from '../../components/RowMenu';
import { Button, Card, cn, Spinner } from '../../components/UIComponents';
import { StoredDocument } from '../../services/documentService';
import { AddNotes } from './AddNotes';
import { Material, StudyFile } from './useMaterial';

/** How many notes show beside other things before asking for all of them. */
const FIRST = 5;
const KINDS = 'PDF, Word, PowerPoint, photos, audio or text, up to 25 MB';

const formatIcon = (name: string, doc?: StoredDocument) => {
  if (doc?.format === 'pptx' || /\.pptx$/i.test(name)) return Presentation;
  if (doc?.format === 'image' || /\.(jpe?g|png|webp|heic|heif)$/i.test(name)) return Image;
  if (doc?.format === 'audio' || /\.(mp3|m4a|wav|webm|ogg)$/i.test(name)) return Mic;
  return FileText;
};

/** What to know about a note at a glance: how long it is, or what is keeping it from being used. */
const statusOf = (doc?: StoredDocument, localFile?: StudyFile): { text: string; failed?: boolean } => {
  if (!doc) return { text: localFile?.date ? `Added ${localFile.date}` : 'In this browser' };
  const shared = doc.owned ? '' : ', shared with you';
  if (doc.status === 'failed') return { text: `${doc.failure_reason || "Couldn't read"}${localFile?.content ? ', your copy still opens' : ''}${shared}`, failed: true };
  if (doc.status !== 'completed') return { text: `Reading it${shared}` };
  return { text: `${doc.page_count ? `${doc.page_count} page${doc.page_count === 1 ? '' : 's'}` : 'Ready'}${shared}` };
};

export interface SourceSelection {
  name: string;
  doc?: StoredDocument;
  localFile?: StudyFile;
  /** Where to open it, for a source an answer came from. */
  page?: number;
}

interface SourcesPaneProps {
  material: Material;
  activePreviewName: string | null;
  /** The student is ticking which notes to search. */
  choosing: boolean;
  onDoneChoosing: () => void;
  /** Takes the place of the buttons that add notes, and keeps a long list short. */
  action?: React.ReactNode;
  onPreview: (source: SourceSelection) => void;
}

/** The subject's notes. Each opens when pressed; ticks appear only while choosing what to search. */
export const SourcesPane: React.FC<SourcesPaneProps> = ({ material, activePreviewName, choosing, onDoneChoosing, action, onPreview }) => {
  const { files, documents, picked } = material;
  const [all, setAll] = useState(false);
  // The choice is made in the Ask card, which can be far from this list on a phone.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => { if (choosing) list.current?.querySelector('input')?.focus(); }, [choosing]);

  const items = [
    ...files.filter(f => !documents.some(d => d.filename === f.name)).map(f => ({ key: `local:${f.name}`, name: f.name, doc: undefined, localFile: f, ready: true })),
    ...documents.map(doc => {
      const localFile = files.find(f => f.name === doc.filename);
      return { key: doc.id, name: doc.filename, doc, localFile, ready: doc.status === 'completed' || Boolean(localFile?.content) };
    }),
  ];
  const ready = items.filter(i => i.ready).map(i => i.name);
  const allTicked = ready.every(name => picked.includes(name));

  return (
    <Card role="region" aria-label="Your notes" className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center gap-x-1 gap-y-2">
        {choosing ? <>
          <h2 className="mr-auto">Tick what to search</h2>
          <Button size="sm" variant="ghost" onClick={() => material.choose({ picked: allTicked ? [] : ready, topic: material.topic })}>{allTicked ? 'Untick all' : 'Tick all'}</Button>
          <Button size="sm" onClick={onDoneChoosing}>Done</Button>
        </> : <>
          <h2 className="mr-auto">Your notes</h2>
          {action ?? <AddNotes material={material} size="sm" />}
        </>}
      </div>

      {items.length === 0 ? <p className="py-4 text-muted">{KINDS}</p> : (
        <ul ref={list}>
          {(action && !all ? items.slice(0, FIRST) : items).map(({ key, name, doc, localFile, ready: usable }) => {
            const Icon = formatIcon(name, doc);
            const status = statusOf(doc, localFile);
            const reading = doc && doc.status !== 'completed' && doc.status !== 'failed';
            const words = (
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 [overflow-wrap:anywhere]">{name}</span>
                <span className={cn('block text-[15px]', status.failed ? 'text-danger' : 'text-muted')}>{status.text}</span>
              </span>
            );
            return (
              <li key={key} className="flex items-center gap-1 border-t border-line first:border-0">
                {choosing ? (
                  <label className={cn('flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2.5', usable ? 'cursor-pointer' : 'opacity-50')}>
                    <input type="checkbox" checked={usable && picked.includes(name)} disabled={!usable} onChange={() => material.togglePicked(name)} className="h-[18px] w-[18px] shrink-0 accent-ink" />
                    {words}
                  </label>
                ) : <>
                  <button type="button" title={name} aria-current={activePreviewName === name || undefined} onClick={() => onPreview({ name, doc, localFile })}
                    className={cn('-mx-2 flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-item px-2 py-2.5 text-left transition-colors duration-150 hover:bg-wash', activePreviewName === name && 'bg-wash')}>
                    {reading ? <Spinner className="shrink-0 text-muted" /> : <Icon className="h-[18px] w-[18px] shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />}
                    {words}
                  </button>
                  {(!doc || doc.owned) && <RowMenu label={`More for ${name}`} className="-mr-2 ml-1" items={[{ label: 'Delete', icon: Trash2, danger: true, onSelect: () => { void material.removeNote(name, doc); } }]} />}
                </>}
              </li>
            );
          })}
        </ul>
      )}
      {action && items.length > FIRST && <Button variant="ghost" size="sm" className="-ml-3.5 mt-1" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${items.length}`}</Button>}

    </Card>
  );
};
