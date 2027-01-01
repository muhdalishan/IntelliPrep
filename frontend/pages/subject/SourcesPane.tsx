import React, { useState } from 'react';
import {
  Check,
  FileText,
  Mic,
  PenLine,
  Presentation,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button, cn, IconButton, Input, Modal, Spinner, Textarea } from '../../components/UIComponents';
import { StoredDocument } from '../../services/documentService';
import { FileButton } from './FileButton';
import { Material, StudyFile } from './useMaterial';

const KINDS = 'PDF, PowerPoint, audio or text, up to 25 MB';

const formatIcon = (name: string, doc?: StoredDocument) => {
  if (doc?.format === 'pptx' || /\.pptx$/i.test(name)) return Presentation;
  if (doc?.format === 'audio' || /\.(mp3|m4a|wav|webm|ogg)$/i.test(name)) return Mic;
  return FileText;
};

const statusText = (doc?: StoredDocument, localDate?: string): { text: string; tone: 'muted' | 'danger' } => {
  if (!doc) return { text: localDate ? `Local · ${localDate}` : 'Local only', tone: 'muted' };
  const shared = doc.owned ? '' : ' · Shared';
  if (doc.status === 'failed') {
    return { text: `${doc.failure_reason || "Couldn't read"}${shared}`, tone: 'danger' };
  }
  if (doc.status !== 'completed') return { text: `Reading…${shared}`, tone: 'muted' };
  const pages = doc.page_count ? ` · ${doc.page_count}p` : '';
  return { text: `Ready${pages}${shared}`, tone: 'muted' };
};

export interface SourceSelection {
  name: string;
  doc?: StoredDocument;
  localFile?: StudyFile;
}

interface SourcesPaneProps {
  material: Material;
  activePreviewName: string | null;
  allSubjectsMode: boolean;
  onPreview: (source: SourceSelection) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  className?: string;
}

/**
 * Pure course notes & uploads list.
 * Zero generated artifacts (no mind maps, summaries, or diagrams)
 * and never redirects away after upload.
 */
export const SourcesPane: React.FC<SourcesPaneProps> = ({
  material,
  activePreviewName,
  allSubjectsMode,
  onPreview,
  onSelectAll,
  onClearAll,
  className,
}) => {
  const { files, documents, picked, uploading } = material;
  const [pasteOpen, setPasteOpen] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const items: { key: string; name: string; doc?: StoredDocument; localFile?: StudyFile; ready: boolean; status: { text: string; tone: 'muted' | 'danger' } }[] = [
    ...files
      .filter(f => !documents.some(d => d.filename === f.name))
      .map(f => ({
        key: `local:${f.name}`,
        name: f.name,
        localFile: f,
        ready: true,
        status: statusText(undefined, f.date),
      })),
    ...documents.map(doc => {
      const localFile = files.find(f => f.name === doc.filename);
      const hasLocalCopy = Boolean(localFile?.content);
      const baseStatus = statusText(doc);
      return {
        key: doc.id,
        name: doc.filename,
        doc,
        localFile,
        ready: doc.status === 'completed' || hasLocalCopy,
        status: doc.status === 'failed' && hasLocalCopy
          ? { text: `${baseStatus.text} · Local copy readable`, tone: 'danger' as const }
          : baseStatus,
      };
    }),
  ];

  const selectable = items.filter(i => i.ready);
  const selectedCount = selectable.filter(i => picked.includes(i.name)).length;
  const allSelected = selectable.length > 0 && selectedCount === selectable.length;

  const handleUpload = async (file: File) => {
    const ok = await material.addFile(file);
    if (ok) material.pick(file.name);
  };

  const handleSavePaste = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = noteBody.trim();
    if (!body || savingNote) return;
    setSavingNote(true);
    try {
      const fallbackName = `Note ${new Date().toLocaleDateString('en-GB').replace(/\//g, '-')}`;
      const sanitized = noteTitle
        .trim()
        .replace(/[^\w\s.-]+/g, '')
        .replace(/^\.+/, '')
        .slice(0, 60)
        .trim();
      const cleanTitle = sanitized || fallbackName;
      const filename = cleanTitle.endsWith('.txt') || cleanTitle.endsWith('.md') ? cleanTitle : `${cleanTitle}.txt`;
      const file = new File([body], filename, { type: 'text/plain' });
      const ok = await material.addFile(file);
      if (ok) {
        material.pick(file.name);
        setNoteTitle('');
        setNoteBody('');
        setPasteOpen(false);
      }
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <section
      aria-label="Course notes"
      className={cn('flex min-w-0 flex-col overflow-hidden rounded-panel bg-panel', className)}
    >
      {/* Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="text-[22px] leading-tight">Your notes</h2>
          {items.length > 0 && (
            <span className="rounded-full bg-field px-2.5 py-0.5 text-[13px] tabular-nums text-muted">
              {items.length}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <FileButton
            icon={Upload}
            uploading={uploading}
            onFile={handleUpload}
            size="sm"
            variant="secondary"
          >
            {uploading ? 'Adding…' : 'Upload'}
          </FileButton>
          <Button
            size="sm"
            variant="secondary"
            icon={PenLine}
            onClick={() => setPasteOpen(true)}
          >
            Paste note
          </Button>
        </div>
      </div>

      {/* Selection Bar */}
      {items.length > 0 && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-5 py-2.5 text-[14px]">
          <button
            type="button"
            disabled={selectable.length === 0}
            onClick={allSelected ? onClearAll : onSelectAll}
            className="flex items-center gap-2 font-medium text-muted transition-colors hover:text-ink disabled:opacity-50"
          >
            <span
              className={cn(
                'grid h-4 w-4 place-items-center rounded-[5px] transition-colors',
                allSelected ? 'bg-here text-on' : 'shadow-[inset_0_0_0_1.5px_rgb(var(--muted))]',
              )}
              aria-hidden="true"
            >
              {allSelected && <Check className="h-3 w-3" strokeWidth={2.75} />}
            </span>
            {allSelected ? 'Deselect all' : 'Select all'}
          </button>
          <span className="tabular-nums text-muted">
            {selectedCount} selected for Ask &amp; Studio
          </span>
        </div>
      )}

      {allSubjectsMode && items.length > 0 && (
        <p className="mx-5 mt-3 shrink-0 rounded-item bg-field px-3.5 py-2 text-[13px] text-muted">
          Ask is searching all subjects. Checked notes still scope Studio tools.
        </p>
      )}

      {/* List */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 xl:max-h-[60vh]">
        {items.length === 0 ? (
          <div className="flex min-h-[180px] flex-col items-center justify-center px-4 py-8 text-center">
            <div className="mb-3 grid h-11 w-11 place-items-center rounded-full bg-field text-muted">
              <FileText className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <p className="font-medium text-ink">No course notes yet</p>
            <p className="mt-1 max-w-[26em] text-[14px] text-muted">{KINDS}</p>
          </div>
        ) : (
          <ul className="grid gap-1">
            {items.map(({ key, name, doc, localFile, ready, status }) => {
              const checked = ready && picked.includes(name);
              const active = activePreviewName === name;
              const Icon = formatIcon(name, doc);
              const processing = doc && doc.status !== 'completed' && doc.status !== 'failed';
              return (
                <li
                  key={key}
                  className={cn(
                    'group flex min-w-0 items-start gap-2.5 overflow-hidden rounded-item px-2.5 py-2.5 transition-colors',
                    active ? 'bg-field' : 'hover:bg-field/70',
                    allSubjectsMode && 'opacity-75',
                  )}
                >
                  <label className="mt-0.5 grid h-5 w-5 shrink-0 cursor-pointer place-items-center">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!ready}
                      onChange={() => material.togglePicked(name)}
                      aria-label={`Include ${name}`}
                      className="peer sr-only"
                    />
                    <span
                      className={cn(
                        'grid h-[18px] w-[18px] place-items-center rounded-[5px] transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-here',
                        !ready
                          ? 'opacity-40 shadow-[inset_0_0_0_1.5px_rgb(var(--muted))]'
                          : checked
                            ? 'bg-here text-on'
                            : 'shadow-[inset_0_0_0_1.5px_rgb(var(--muted))] group-hover:shadow-[inset_0_0_0_1.5px_rgb(var(--ink))]',
                      )}
                      aria-hidden="true"
                    >
                      {checked && <Check className="h-3 w-3" strokeWidth={3} />}
                    </span>
                  </label>

                  <button
                    type="button"
                    title={name}
                    onClick={() => onPreview({ name, doc, localFile })}
                    className="flex min-w-0 flex-1 items-start gap-2 overflow-hidden text-left"
                  >
                    {processing ? (
                      <Spinner className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                    ) : (
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1 overflow-hidden">
                      <span className="line-clamp-2 block text-[15px] font-medium leading-[1.35] [overflow-wrap:anywhere]">
                        {name}
                      </span>
                      <span
                        className={cn(
                          'mt-0.5 block break-words text-[13px] leading-snug',
                          status.tone === 'danger' ? 'text-danger' : 'text-muted',
                        )}
                      >
                        {status.text}
                      </span>
                    </span>
                  </button>

                  {(!doc || doc.owned) && (
                    <IconButton
                      size="sm"
                      icon={Trash2}
                      label={`Delete ${name}`}
                      onClick={() => material.removeNote(name, doc)}
                      className="h-8 w-8 shrink-0 text-muted transition-all hover:text-danger lg:w-0 lg:overflow-hidden lg:p-0 lg:opacity-0 lg:focus-visible:w-8 lg:focus-visible:opacity-100 lg:group-hover:w-8 lg:group-hover:opacity-100"
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Paste typed note modal */}
      {pasteOpen && (
        <Modal
          title="Paste or write a note"
          note="Saved as a text source in this subject"
          onClose={() => setPasteOpen(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setPasteOpen(false)}>Cancel</Button>
              <Button isLoading={savingNote} disabled={!noteBody.trim()} onClick={e => { void handleSavePaste(e); }}>
                Save note
              </Button>
            </>
          }
        >
          <form onSubmit={handleSavePaste} className="grid gap-4 pb-2">
            <div>
              <label htmlFor="paste-note-title" className="mb-1.5 block text-[15px] font-medium">Title (optional)</label>
              <Input
                id="paste-note-title"
                value={noteTitle}
                onChange={e => setNoteTitle(e.target.value)}
                maxLength={60}
                placeholder="e.g. Week 4 - Deadlocks summary"
              />
            </div>
            <div>
              <label htmlFor="paste-note-body" className="mb-1.5 block text-[15px] font-medium">Note text</label>
              <Textarea
                id="paste-note-body"
                rows={7}
                value={noteBody}
                onChange={e => setNoteBody(e.target.value)}
                placeholder="Paste lecture notes, definitions, or key formulas…"
              />
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
};
