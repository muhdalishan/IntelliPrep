import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, Layers, ListChecks, LucideIcon, Network, PlaySquare } from 'lucide-react';
import { confirmAction, notify } from '../../components/Feedback';
import { SavedRow } from '../../components/study/SavedPanel';
import { ToolTile } from '../../components/study/ToolTile';
import { Button, Card, cn, TabBar } from '../../components/UIComponents';
import { apiFetch } from '../../services/apiClient';
import { StoredDocument } from '../../services/documentService';
import {
  Deck,
  deleteDeck,
  deleteQuiz,
  deleteSummary,
  getQuiz,
  isMockExam,
  listDecks,
  lastDecks,
  lastQuizzes,
  lastSummaries,
  listQuizzes,
  listSummaries,
  QuizSummary,
  savedAt,
  SavedQuiz,
  SavedSummary,
} from '../../services/studyService';
import { AddNotes } from './AddNotes';
import { SourceSelection, SourcesPane } from './SourcesPane';
import { Cards } from './useCards';
import { Material } from './useMaterial';
import { Quiz } from './useQuiz';
import { SummariesState } from './useSummaries';

export type StudioTool = 'summary' | 'flashcards' | 'quiz' | 'mindmap' | 'videos';
type Kind = 'summary' | 'deck' | 'quiz';
type LibraryFilter = 'all' | Kind;

interface Entry {
  key: string;
  kind: Kind;
  title: string;
  meta: string;
  provenance: string | null;
  sortKey: number;
  onOpen: () => void;
  onDelete?: () => void;
}

const KIND: Record<Kind, string> = { summary: 'Summary', deck: 'Flashcards', quiz: 'Quiz' };
const FILTERS: { id: LibraryFilter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'summary', label: 'Summaries' }, { id: 'deck', label: 'Flashcards' }, { id: 'quiz', label: 'Quizzes' },
];
/** How much of the library shows before asking for all of it. */
const FIRST = 5;

let videosEnabledPromise: Promise<boolean> | null = null;
const checkVideosEnabled = () => {
  videosEnabledPromise ??= apiFetch<{ enabled: boolean }>('/videos/status').then(r => r.enabled).catch(() => false);
  return videosEnabledPromise;
};

/** Formats source provenance cleanly, including deleted-source fallback. */
const provenanceLabel = (ids: string[] | undefined, documents: StoredDocument[]): string | null => {
  if (!ids?.length) return null;
  const known = ids
    .map(id => documents.find(d => d.id === id)?.filename)
    .filter((n): n is string => Boolean(n));
  const missing = ids.length - known.length;
  if (known.length === 1 && missing === 0) return `from ${known[0]}`;
  if (known.length > 1 && missing === 0) return `from ${known.length} sources`;
  if (known.length === 0 && missing > 0) return `${missing} deleted source${missing === 1 ? '' : 's'}`;
  return `from ${known.length} source${known.length === 1 ? '' : 's'} (+${missing} deleted)`;
};

interface StudioPaneProps {
  subjectId: string;
  onAccount: boolean;
  material: Material;
  summaries: SummariesState;
  cards: Cards;
  quiz: Quiz;
  onOpenTool: (tool: StudioTool) => void;
  onOpenNote: (note: SourceSelection) => void;
  onAskNotes: () => void;
  onOpenSummary: (summary: SavedSummary) => void;
  onOpenQuiz: (saved: SavedQuiz) => void;
  onOpenDeck: (deckId: string) => void;
  refreshTick: number;
}

/** The subject's notes, what can be made from them, and what was made before. Each tool asks for its own notes and topic. */
export const StudioPane: React.FC<StudioPaneProps> = ({
  subjectId,
  onAccount,
  material,
  summaries,
  cards,
  quiz,
  onOpenTool,
  onOpenNote,
  onAskNotes,
  onOpenSummary,
  onOpenQuiz,
  onOpenDeck,
  refreshTick,
}) => {
  const [videosOn, setVideosOn] = useState(false);
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [showAll, setShowAll] = useState(false);
  const [savedSummaries, setSavedSummaries] = useState<SavedSummary[]>(() => (onAccount && lastSummaries(subjectId)) || []);
  const [decks, setDecks] = useState<Deck[]>(() => (onAccount && lastDecks(subjectId)) || []);
  const [quizzes, setQuizzes] = useState<QuizSummary[]>(() => ((onAccount && lastQuizzes(subjectId)) || []).filter(q => !isMockExam(q)));
  const [failed, setFailed] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  useEffect(() => { checkVideosEnabled().then(setVideosOn); }, []);

  const loadAccountLibrary = useCallback(() => {
    if (!onAccount) return;
    setFailed(false);
    const fail = () => setFailed(true);
    listSummaries(subjectId).then(setSavedSummaries).catch(fail);
    listDecks(subjectId).then(setDecks).catch(fail);
    listQuizzes(subjectId).then(list => setQuizzes(list.filter(q => !isMockExam(q)))).catch(fail);
  }, [subjectId, onAccount]);

  useEffect(() => {
    loadAccountLibrary();
  }, [loadAccountLibrary, subjectId, summaries.version, cards.version, quiz.version, refreshTick]);

  const dueCount = useMemo(() => decks.reduce((sum, d) => sum + d.due_count, 0), [decks]);

  const tools: { id: StudioTool; label: string; note: string; icon: LucideIcon }[] = [
    { id: 'summary', label: 'Summary', note: 'The key points', icon: FileText },
    { id: 'flashcards', label: 'Flashcards', note: dueCount > 0 ? `${dueCount} to review` : 'Remember it', icon: Layers },
    { id: 'quiz', label: 'Quiz', note: 'Test yourself', icon: ListChecks },
    { id: 'mindmap', label: 'Mind map', note: onAccount ? 'See how it connects' : 'Needs an account', icon: Network },
    ...(videosOn ? [{ id: 'videos' as const, label: 'Videos', note: 'Watch a topic', icon: PlaySquare }] : []),
  ];

  const entries = useMemo<Entry[]>(() => {
    const list: Entry[] = [];
    if (onAccount) {
      for (const s of savedSummaries) {
        list.push({
          key: `sum:${s.id}`,
          kind: 'summary',
          title: s.title,
          meta: savedAt(s.created_at),
          provenance: provenanceLabel(s.source_document_ids, material.documents),
          sortKey: new Date(s.created_at).getTime(),
          onOpen: () => onOpenSummary(s),
          onDelete: async () => {
            if (!await confirmAction({ title: `Delete "${s.title}"?`, message: 'This saved summary will be deleted.', confirmLabel: 'Delete', danger: true })) return;
            try { await deleteSummary(s.id); setSavedSummaries(prev => prev.filter(x => x.id !== s.id)); }
            catch { notify("Couldn't delete summary.", 'error'); }
          },
        });
      }
      for (const d of decks) {
        list.push({
          key: `deck:${d.id}`,
          kind: 'deck',
          title: d.title,
          meta: `${d.card_count} cards, ${savedAt(d.created_at)}`,
          provenance: provenanceLabel(d.source_document_ids, material.documents),
          sortKey: new Date(d.created_at).getTime(),
          onOpen: () => onOpenDeck(d.id),
          onDelete: async () => {
            if (!await confirmAction({ title: `Delete "${d.title}"?`, message: `Its ${d.card_count} cards will be deleted.`, confirmLabel: 'Delete', danger: true })) return;
            try { await deleteDeck(d.id); setDecks(prev => prev.filter(x => x.id !== d.id)); }
            catch { notify("Couldn't delete deck.", 'error'); }
          },
        });
      }
      for (const q of quizzes) {
        list.push({
          key: `quiz:${q.id}`,
          kind: 'quiz',
          title: q.title,
          meta: `${q.attempts === 0 ? 'Not taken' : `Best ${q.best_score}/${q.question_count}`}, ${savedAt(q.created_at)}`,
          provenance: provenanceLabel(q.source_document_ids, material.documents),
          sortKey: new Date(q.created_at).getTime(),
          onOpen: async () => {
            setOpeningId(`quiz:${q.id}`);
            try { onOpenQuiz(await getQuiz(q.id)); }
            catch { notify("Couldn't open quiz.", 'error'); }
            finally { setOpeningId(null); }
          },
          onDelete: async () => {
            if (!await confirmAction({ title: `Delete "${q.title}"?`, message: 'The quiz and its scores will be deleted.', confirmLabel: 'Delete', danger: true })) return;
            try { await deleteQuiz(q.id); setQuizzes(prev => prev.filter(x => x.id !== q.id)); }
            catch { notify("Couldn't delete quiz.", 'error'); }
          },
        });
      }
    } else {
      const dateSort = (raw: string, index: number) => {
        const parsed = Date.parse(raw);
        return Number.isNaN(parsed) ? -index : parsed;
      };
      summaries.earlier.forEach((s, idx) => {
        const title = s.title ?? (s.doc.join(', ') || 'Summary');
        list.push({
          key: `lsum:${s.id}`,
          kind: 'summary',
          title,
          meta: s.date,
          provenance: s.doc.length ? `from ${s.doc.length === 1 ? s.doc[0] : `${s.doc.length} sources`}` : null,
          sortKey: dateSort(s.date, idx),
          onOpen: () => {
            summaries.open({ title, content: s.content, notes: s.doc });
            onOpenTool('summary');
          },
          onDelete: async () => {
            if (!await confirmAction({ title: `Delete "${title}"?`, message: 'This summary will be removed from this browser.', confirmLabel: 'Delete', danger: true })) return;
            summaries.removeLocal(s.id);
          },
        });
      });
      cards.earlier.forEach((d, idx) => {
        const title = d.title ?? (d.doc.join(', ') || 'Deck');
        list.push({
          key: `ldeck:${d.id}`,
          kind: 'deck',
          title,
          meta: `${d.cardCount} cards, ${d.date}`,
          provenance: d.doc.length ? `from ${d.doc.length === 1 ? d.doc[0] : `${d.doc.length} sources`}` : null,
          sortKey: dateSort(d.date, idx),
          onOpen: () => {
            if (d.cards?.length) cards.open(d.cards);
            onOpenTool('flashcards');
          },
          onDelete: async () => {
            if (!await confirmAction({ title: `Delete "${title}"?`, message: 'This deck will be removed from this browser.', confirmLabel: 'Delete', danger: true })) return;
            cards.removeLocal(d.id);
          },
        });
      });
      quiz.earlier.forEach((q, idx) => {
        const title = q.title ?? (q.doc.join(', ') || 'Quiz');
        list.push({
          key: `lquiz:${q.id}`,
          kind: 'quiz',
          title,
          meta: `${q.score}/${q.total}, ${q.date}`,
          provenance: q.doc.length ? `from ${q.doc.length === 1 ? q.doc[0] : `${q.doc.length} sources`}` : null,
          sortKey: dateSort(q.date, idx),
          onOpen: () => {
            if (q.questions?.length) quiz.start(q.questions);
            onOpenTool('quiz');
          },
          onDelete: async () => {
            if (!await confirmAction({ title: `Delete "${title}"?`, message: 'This quiz result will be removed from this browser.', confirmLabel: 'Delete', danger: true })) return;
            quiz.removeLocal(q.id);
          },
        });
      });
    }

    return list.sort((a, b) => b.sortKey - a.sortKey);
  }, [onAccount, savedSummaries, decks, quizzes, summaries, cards, quiz, material.documents, onOpenSummary, onOpenQuiz, onOpenDeck, onOpenTool, subjectId]);

  const filtered = filter === 'all' ? entries : entries.filter(e => e.kind === filter);
  const shown = showAll ? filtered : entries.slice(0, FIRST);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <section aria-labelledby="make-title">
        <div className="mb-3 flex flex-wrap items-center gap-x-1 gap-y-2 max-sm:[&>button]:flex-1">
          <h2 id="make-title" className="mr-auto max-sm:w-full">Make something</h2>
          <AddNotes material={material} />
        </div>
        <div className={cn('grid grid-cols-2 gap-3', tools.length === 5 ? 'sm:grid-cols-3 xl:grid-cols-5' : 'sm:grid-cols-4')}>
          {tools.map(({ id, ...tool }) => <ToolTile key={id} {...tool} onOpen={() => onOpenTool(id)} />)}
        </div>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
      <SourcesPane material={material} activePreviewName={null} choosing={false} onDoneChoosing={() => {}} onPreview={onOpenNote}
        action={<Button size="sm" variant="ghost" className="-mr-3.5" onClick={onAskNotes}>Ask your notes</Button>} />

      <Card role="region" aria-labelledby="library-title">
        <h2 id="library-title" className="mb-2 flex min-h-[var(--control-sm)] items-center">What you made</h2>
        {showAll && <TabBar size="sm" className="my-3" label="Filter library" value={filter} onChange={(id: LibraryFilter) => setFilter(id)} items={FILTERS} />}
        {failed && <div className="flex flex-wrap items-center gap-x-2 py-1"><p role="alert" className="text-muted">Some of your library couldn't load</p><Button variant="ghost" size="sm" onClick={loadAccountLibrary}>Try again</Button></div>}
        {shown.length === 0 ? !failed && <p className="py-2 text-muted">{entries.length === 0 ? 'What you make is kept here' : 'None of these yet'}</p> : (
          <ul>
            {shown.map(item => (
              <SavedRow key={item.key} title={item.title} action="Open" onOpen={item.onOpen} opening={openingId === item.key} onDelete={item.onDelete}
                note={[KIND[item.kind], item.meta, showAll && item.provenance].filter(Boolean).join(', ')} />
            ))}
          </ul>
        )}
        {entries.length > FIRST && (
          <Button variant="ghost" size="sm" className="-ml-3.5 mt-1" aria-expanded={showAll} onClick={() => { setShowAll(!showAll); setFilter('all'); }}>{showAll ? 'Show fewer' : `Show all ${entries.length}`}</Button>
        )}
      </Card>
      </div>
    </div>
  );
};
