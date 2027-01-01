import React, { useCallback, useEffect, useState } from 'react';
import { TilesSkeleton } from './Skeleton';
import { ArrowLeft, Network, Trash2 } from 'lucide-react';
import { deleteMap, getMastery, lastMaps, lastMastery, listMaps, makeMap, mapChapters, SavedMap, SubjectMastery } from '../services/masteryService';
import { savedAt } from '../services/studyService';
import { confirmAction, notify } from './Feedback';
import { asSubject } from './mindmap/asSubject';
import { MapView } from './mindmap/MapView';
import { RowMenu } from './RowMenu';
import { MakeCard } from './study/MakeCard';
import { useMaker } from './study/useMaker';
import { Button, Card, EmptyState, Working } from './UIComponents';

// The subject's mind maps: one of all its notes, and any the student made from notes or a topic they
// picked. Each topic has a dot for how well they know it, from their quiz and exam answers.

interface MapChoice { notes: string[]; topic: string }

/** The map of all the notes. It is also where the subject's topics come from. */
const ALL = 'all';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const sizeOf = (chapters: { topics: unknown[] }[]) => `${plural(chapters.length, 'chapter')}, ${plural(chapters.reduce((sum, c) => sum + c.topics.length, 0), 'topic')}`;
const reasonOf = (error: unknown) => (error instanceof Error ? error.message : 'Check your connection and try again');

const MapRow: React.FC<{ title: string; note: string; onOpen: () => void; onDelete?: () => void }> = ({ title, note, onOpen, onDelete }) => (
  <li className="flex items-center gap-1 rounded-card bg-panel pr-2 transition-colors duration-150 hover:bg-wash">
    <button type="button" onClick={onOpen} className="flex min-h-16 min-w-0 flex-1 items-center gap-4 rounded-card p-4 text-left">
      <Network className="h-6 w-6 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-medium [overflow-wrap:anywhere]">{title}</span>
        <span className="block text-[15px] text-muted">{note}</span>
      </span>
    </button>
    {onDelete && <RowMenu label={`More for ${title}`} items={[{ label: 'Delete', icon: Trash2, danger: true, onSelect: onDelete }]} />}
  </li>
);

export const MindMap: React.FC<{
  subjectId: string;
  /** Opens a quiz on this topic. */
  onPractise: (topic: string) => void;
  /** Opens a summary of this topic. */
  onSummary: (topic: string) => void;
  /** Goes to the notes. */
  onUpload: () => void;
}> = ({ subjectId, onPractise, onSummary, onUpload }) => {
  const [subject, setSubject] = useState<SubjectMastery | null>(() => lastMastery(subjectId)?.subjects[0] ?? null);
  const [maps, setMaps] = useState<SavedMap[] | null>(() => lastMaps(subjectId) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [making, setMaking] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [{ subjects }, saved] = await Promise.all([getMastery(subjectId), listMaps(subjectId)]);
      setSubject(subjects[0] ?? null);
      setMaps(saved);
    } catch (e) {
      setError(reasonOf(e));
    }
  }, [subjectId]);
  useEffect(() => { void load(); }, [load]);

  const sources = subject?.sources ?? [];
  const hasAll = Boolean(subject?.has_outline && subject.chapters.length > 0);
  const existing = ({ notes, topic }: MapChoice): string | undefined => {
    if (!topic && notes.length === sources.length) return hasAll && !subject?.outline_stale ? ALL : undefined;
    return maps?.find(m => (m.topic ?? '').toLowerCase() === topic.toLowerCase() && m.document_ids.length === notes.length && notes.every(n => m.document_ids.includes(n)))?.id;
  };
  /** Opens the map of this choice, making it first if there isn't one. Resolves to whether it worked. */
  const make = async (choice: MapChoice): Promise<boolean> => {
    const before = existing(choice);
    if (before) { setOpen(before); return true; }
    setMaking(true);
    try {
      if (!choice.topic && choice.notes.length === sources.length) {
        await mapChapters(subjectId);
        await load();
        setOpen(ALL);
      } else {
        const made = await makeMap(subjectId, choice.notes, choice.topic);
        setMaps(now => [made, ...(now ?? [])]);
        setOpen(made.id);
      }
      return true;
    } catch (e) {
      notify(`Couldn't make the mind map. ${reasonOf(e)}`, 'error');
      return false;
    } finally {
      setMaking(false);
    }
  };
  const maker = useMaker({
    title: 'Make a mind map', note: 'Everything you tick goes into one map', needsNotes: true,
    notes: sources.map(s => ({ id: s.id, name: s.filename })),
    action: choice => (choice.notes.length && existing({ ...choice, topic: choice.topic.trim() }) ? 'Open mind map' : 'Make mind map'),
    onMake: make,
  });

  if (error && (!subject || !maps)) return <Card><EmptyState pose="oops" title="Couldn't load your mind maps" note={error} action={<Button onClick={load}>Try again</Button>} /></Card>;
  if (!subject || !maps) return <TilesSkeleton label="Loading mind maps" />;

  const remove = async (map: SavedMap) => {
    if (!await confirmAction({ title: `Delete "${map.title}"?`, message: 'This mind map will be deleted. Your notes stay.', confirmLabel: 'Delete', danger: true })) return;
    try {
      await deleteMap(map.id);
      setMaps(now => now && now.filter(m => m.id !== map.id));
    } catch (e) {
      notify(`Couldn't delete the mind map. ${reasonOf(e)}`, 'error');
    }
  };

  const shown = open === ALL ? undefined : maps.find(m => m.id === open);
  if (open === ALL || shown) {
    const title = shown?.title ?? 'All notes';
    return (
      <div>
        <div className="mb-2 flex items-center gap-1">
          <Button variant="ghost" size="sm" icon={ArrowLeft} className="-ml-3.5 shrink-0" onClick={() => setOpen(null)}>Mind maps</Button>
          <h2 className="min-w-0 truncate" title={title}>{title}</h2>
        </div>
        <MapView key={open} subject={shown ? asSubject(shown, subject) : subject} title={`${subject.name}, ${title}`} mapping={making}
          onRemake={shown ? undefined : () => { void make({ notes: subject.sources.map(s => s.id), topic: '' }); }} onPractise={onPractise} onSummary={onSummary} />
      </div>
    );
  }

  if (making) return <Card><Working title="Reading your notes" note="Finding the chapters, topics and subtopics takes about half a minute" /></Card>;
  const none = !hasAll && !maps.length;
  if (none && !subject.has_notes) return <Card><EmptyState title="No notes yet" note="Upload your lectures, then pick which ones to turn into a mind map" action={<Button onClick={onUpload}>Add notes</Button>} /></Card>;

  const missing = subject.sources.filter(s => !s.in_map).length;
  return (
    <section aria-label="Mind maps" className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <MakeCard icon={Network} title="Mind maps" note="See how the topics in your notes connect" action="Make a mind map" onMake={() => maker.open()} />
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
        {hasAll && <MapRow title="All notes" note={missing ? `${sizeOf(subject.chapters)}. ${plural(missing, 'new note')} not in it yet` : sizeOf(subject.chapters)} onOpen={() => setOpen(ALL)} />}
        {maps.map(m => <MapRow key={m.id} title={m.title} note={`${sizeOf(m.chapters)}, ${savedAt(m.created_at)}`} onOpen={() => setOpen(m.id)} onDelete={() => { void remove(m); }} />)}
      </ul>
      {maker.dialog}
    </section>
  );
};
