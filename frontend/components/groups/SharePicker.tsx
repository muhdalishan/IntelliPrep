import React, { useEffect, useMemo, useState } from 'react';
import { Button, EmptyState, Field, Input, Modal, Spinner, TabBar, Textarea } from '../UIComponents';
import { listShareables, ResourceKind, Shareable } from '../../services/groupService';
import { RESOURCE } from '../GroupResources';
import { messageOf, shortDate } from './parts';

type Filter = ResourceKind | 'all';

const TABS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'document', label: 'Notes' }, { id: 'quiz', label: 'Quizzes' },
  { id: 'deck', label: 'Flashcards' }, { id: 'summary', label: 'Summaries' },
];

const Item: React.FC<{ item: Shareable }> = ({ item }) => (
  <span className="flex items-center gap-4">
    <span className="min-w-0 flex-1 leading-snug">
      <span className="line-clamp-2 font-medium [overflow-wrap:anywhere]">{item.title}</span>
      <span className="block text-[15px] text-muted">{RESOURCE[item.kind].label}, {item.subject_name}, {item.detail}</span>
    </span>
    <span className="shrink-0 text-[15px] text-muted">{shortDate(item.created_at)}</span>
  </span>
);

/** Pick something from your subjects to share into the group. */
export const SharePicker: React.FC<{ groupId: string; groupName: string; onShare: (item: Shareable, comment: string) => Promise<boolean>; onClose: () => void }> = ({ groupId, groupName, onShare, onClose }) => {
  const [items, setItems] = useState<Shareable[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<Shareable | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { listShareables(groupId).then(setItems).catch(error => setProblem(messageOf(error))); }, [groupId]);

  const shown = useMemo(() => (items ?? []).filter(item =>
    (filter === 'all' || item.kind === filter) && `${item.title} ${item.subject_name}`.toLowerCase().includes(query.trim().toLowerCase())), [items, filter, query]);

  const share = async () => {
    if (!chosen) return;
    setBusy(true);
    if (await onShare(chosen, comment)) onClose(); else setBusy(false);
  };

  if (chosen) return (
    <Modal title={`Share to ${groupName}`} wide onClose={onClose} footer={<>
      <Button variant="secondary" onClick={() => setChosen(null)}>Back</Button>
      <Button isLoading={busy} onClick={share}>Share</Button>
    </>}>
      <div className="mb-6 rounded-card bg-field px-5 py-4"><Item item={chosen} /></div>
      <Field label="Note for the group" hint="The group gets a copy. Changing or deleting yours later won't change theirs">
        <Textarea autoFocus value={comment} onChange={e => setComment(e.target.value)} maxLength={2000} rows={3} placeholder="Optional" className="resize-none" />
      </Field>
    </Modal>
  );

  return (
    <Modal title="Share from your subjects" wide onClose={onClose}>
      {problem ? <EmptyState pose="oops" title="Your material didn't load" note={problem} />
        : !items ? <p role="status" className="flex min-h-64 items-center justify-center gap-3 text-muted"><Spinner />Loading your material</p>
        : !items.length ? <EmptyState pose="reading" title="Nothing to share yet" note="Upload notes, or make a quiz, flashcards or a summary in a subject saved to your account" />
        : (
          <div className="min-h-[420px] pb-4 pt-1">
            <Input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search your material" aria-label="Search" />
            <TabBar size="sm" label="Kind of material" items={TABS} value={filter} onChange={id => setFilter(id)} className="mb-2 mt-3" />
            {!shown.length && <p className="py-8 text-center text-muted">Nothing matches. Try another word or kind</p>}
            <ul>
              {shown.map(item => (
                <li key={`${item.kind}-${item.id}`} className="border-t border-line py-1 first:border-0">
                  <button type="button" onClick={() => setChosen(item)} className="-mx-3 w-[calc(100%+24px)] rounded-card px-3 py-3 text-left transition-colors hover:bg-field"><Item item={item} /></button>
                </li>
              ))}
            </ul>
          </div>
        )}
    </Modal>
  );
};
