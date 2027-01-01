import React, { useState } from 'react';
import { Download, FolderInput } from 'lucide-react';
import { RowMenu } from './RowMenu';
import { Button, EmptyState, Modal, Spinner } from './UIComponents';
import { ResourceKind, SharedResource } from '../services/groupService';
import { SharedDeck } from './groups/SharedDeck';
import { SharedQuiz } from './groups/SharedQuiz';
import { plural } from './groups/parts';

// Study material shared into a group chat: how it shows in the chat, and the quiz, flashcards and
// summary classmates open from it.

export const RESOURCE: Record<ResourceKind, { label: string; action: string }> = {
  quiz: { label: 'Quiz', action: 'Take quiz' },
  deck: { label: 'Flashcards', action: 'Study cards' },
  summary: { label: 'Summary', action: 'Read' },
  document: { label: 'Notes', action: 'Open' },
};

const sizeOf = (resource: SharedResource) => {
  if (resource.kind === 'quiz') return plural(resource.questions.length, 'question');
  if (resource.kind === 'deck') return plural(resource.cards.length, 'card');
  if (resource.kind === 'summary') return resource.cites_pages ? 'cites pages' : null;
  return resource.pages ? plural(resource.pages, 'page') : null;
};

/** How a shared item shows inside a chat message. */
export const ResourceCard: React.FC<{ resource: SharedResource; onOpen: () => void; onSave?: () => void; onDownload?: () => void }> = ({ resource, onOpen, onSave, onDownload }) => {
  const { label, action } = RESOURCE[resource.kind];
  const more = [
    ...(onSave && resource.kind !== 'document' ? [{ label: 'Save to a subject', icon: FolderInput, onSelect: onSave }] : []),
    ...(onDownload ? [{ label: 'Download', icon: Download, onSelect: onDownload }] : []),
  ];
  return (
    <div className="w-[320px] max-w-full rounded-panel bg-wash p-4">
      <h3 className="line-clamp-3 [overflow-wrap:anywhere]">{resource.title}</h3>
      <p className="mt-0.5 text-[15px] text-muted">{[label, sizeOf(resource), resource.subject].filter(Boolean).join(', ')}</p>
      {resource.kind === 'summary' && <p className="mt-2 line-clamp-2 text-[15px]">{resource.content.replace(/^#+\s*/gm, '').replace(/\n+/g, ' ').slice(0, 220)}</p>}
      <div className="mt-3 flex items-center justify-between">
        {resource.kind === 'document' ? onSave && <Button size="sm" variant="secondary" className="bg-panel" onClick={onSave}>Save</Button>
          : <Button size="sm" variant="secondary" className="bg-panel" onClick={onOpen}>{action}</Button>}
        {more.length > 0 && <RowMenu label={`More for ${resource.title}`} items={more} className="-mr-2" />}
      </div>
    </div>
  );
};

const SummaryText: React.FC<{ content: string }> = ({ content }) => (
  <div className="max-w-[42em] pb-4 text-[17px] leading-[1.55] [overflow-wrap:anywhere]">
    {content.split('\n').map((line, i) => {
      const text = line.trim();
      if (!text) return null;
      if (/^#{1,6}\s/.test(text)) return <h3 key={i} className="mb-2 mt-6 text-[18px] first:mt-0">{text.replace(/^#+\s*/, '')}</h3>;
      if (/^[-*•]\s/.test(text)) return <p key={i} className="mb-1.5 ml-5 list-item list-disc pl-1">{text.replace(/^[-*•]\s*/, '')}</p>;
      return <p key={i} className="mb-3">{text}</p>;
    })}
  </div>
);

/** Opens a shared quiz, deck or summary. */
export const ResourceViewer: React.FC<{ resource: SharedResource; from: string; onClose: () => void }> = ({ resource, from, onClose }) => {
  if (resource.kind === 'document') return null;
  return (
    <Modal title={resource.title} note={`From ${from}`} onClose={onClose} wide={resource.kind !== 'deck'}>
      {resource.kind === 'quiz' && <SharedQuiz questions={resource.questions} />}
      {resource.kind === 'deck' && <SharedDeck cards={resource.cards} />}
      {resource.kind === 'summary' && <SummaryText content={resource.content} />}
    </Modal>
  );
};

/** Choose one of your subjects to copy something into. */
export const SaveToSubjectDialog: React.FC<{
  title: string;
  subjects: { id: string; name: string }[];
  onSave: (subjectId: string) => Promise<boolean>;
  onClose: () => void;
}> = ({ title, subjects, onSave, onClose }) => {
  const [saving, setSaving] = useState<string | null>(null);
  const save = async (id: string) => {
    setSaving(id);
    if (await onSave(id)) onClose(); else setSaving(null);
  };
  return (
    <Modal title="Save to a subject" note={<span className="[overflow-wrap:anywhere]">{title}</span>} onClose={onClose}>
      {!subjects.length ? <EmptyState title="Add a subject first" note="You need a subject of your own to save this in" /> : (
          <ul className="-mx-3 pb-3">
            {subjects.map(subject => (
              <li key={subject.id}>
                <button type="button" disabled={saving !== null} onClick={() => save(subject.id)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-card px-3 py-2 text-left hover:bg-wash focus-visible:outline-offset-[-2px]">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{subject.name}</span>{saving === subject.id && <Spinner />}
                </button>
              </li>
            ))}
          </ul>
      )}
    </Modal>
  );
};
