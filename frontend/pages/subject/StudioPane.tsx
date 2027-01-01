import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  FileText,
  HelpCircle,
  Layers,
  Network,
  PlaySquare,
  Trash2,
} from 'lucide-react';
import { confirmAction, notify } from '../../components/Feedback';
import { Button, Card, cn, IconButton, Input } from '../../components/UIComponents';
import { apiFetch } from '../../services/apiClient';
import { StoredDocument } from '../../services/documentService';
import {
  Deck,
  deleteDeck,
  deleteQuiz,
  deleteSummary,
  getQuiz,
  listDecks,
  listQuizzes,
  listSummaries,
  QuizSummary,
  savedAt,
  SavedQuiz,
  SavedSummary,
} from '../../services/studyService';
import { SavedExplanation } from '../../components/study/Explanation';
import { Cards } from './useCards';
import { Material } from './useMaterial';
import { Quiz } from './useQuiz';
import { SummariesState } from './useSummaries';

export type StudioTool = 'summary' | 'flashcards' | 'quiz' | 'mindmap' | 'diagrams' | 'videos';
type LibraryFilter = 'all' | 'summary' | 'deck' | 'quiz' | 'diagram';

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

const readLocalDiagrams = (subjectId: string): SavedExplanation[] => {
  try { return JSON.parse(localStorage.getItem(`ip_diagrams_${subjectId}`) || '[]'); }
  catch { return []; }
};

interface StudioPaneProps {
  subjectId: string;
  onAccount: boolean;
  material: Material;
  summaries: SummariesState;
  cards: Cards;
  quiz: Quiz;
  onOpenTool: (tool: StudioTool) => void;
  onOpenSummary: (summary: SavedSummary) => void;
  onOpenQuiz: (saved: SavedQuiz) => void;
  onOpenDeck: (deckId: string) => void;
  onOpenDiagram: (diagramId: string) => void;
  refreshTick: number;
  onOpenNotes?: () => void;
}

/**
 * Full-width spacious Studio section:
 * Responsive 2/3-col creation tiles + unified filterable Library of all generated artifacts.
 */
export const StudioPane: React.FC<StudioPaneProps> = ({
  subjectId,
  onAccount,
  material,
  summaries,
  cards,
  quiz,
  onOpenTool,
  onOpenSummary,
  onOpenQuiz,
  onOpenDeck,
  onOpenDiagram,
  refreshTick,
  onOpenNotes,
}) => {
  const [videosOn, setVideosOn] = useState(false);
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [savedSummaries, setSavedSummaries] = useState<SavedSummary[]>([]);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [diagrams, setDiagrams] = useState<SavedExplanation[]>(() => readLocalDiagrams(subjectId));
  const [openingId, setOpeningId] = useState<string | null>(null);

  useEffect(() => { checkVideosEnabled().then(setVideosOn); }, []);

  const loadAccountLibrary = useCallback(() => {
    if (!onAccount) return;
    listSummaries(subjectId).then(setSavedSummaries).catch(() => {});
    listDecks(subjectId).then(setDecks).catch(() => {});
    listQuizzes(subjectId).then(setQuizzes).catch(() => {});
  }, [subjectId, onAccount]);

  useEffect(() => {
    loadAccountLibrary();
    setDiagrams(readLocalDiagrams(subjectId));
  }, [loadAccountLibrary, subjectId, summaries.version, cards.version, quiz.version, refreshTick]);

  const dueCount = useMemo(() => decks.reduce((sum, d) => sum + d.due_count, 0), [decks]);

  const tiles: {
    id: StudioTool;
    label: string;
    note: string;
    icon: React.ElementType;
    badge?: string;
    disabled?: boolean;
  }[] = [
    { id: 'summary', label: 'Summary', note: 'Key points, definitions & formulas', icon: FileText },
    {
      id: 'flashcards',
      label: 'Flashcards',
      note: onAccount ? 'Decks & SM-2 spaced review' : 'Flip & learn decks',
      icon: Layers,
      badge: dueCount > 0 ? `${dueCount} due` : undefined,
    },
    { id: 'quiz', label: 'Practice Quiz', note: '5 quick questions with feedback', icon: HelpCircle },
    {
      id: 'mindmap',
      label: 'Mind Map',
      note: onAccount ? 'Interactive topic mastery map' : 'Available on account subjects',
      icon: Network,
      disabled: !onAccount,
    },
    { id: 'diagrams', label: 'Diagram Explainer', note: 'Snap a photo or equation', icon: Camera },
    ...(videosOn ? [{ id: 'videos' as const, label: 'Topic Videos', note: 'Short video explainers', icon: PlaySquare }] : []),
  ];

  interface Entry {
    key: string;
    kind: Exclude<LibraryFilter, 'all'>;
    badge: string;
    title: string;
    meta: string;
    provenance: string | null;
    sortKey: number;
    onOpen: () => void;
    onDelete?: () => void;
  }

  const entries = useMemo<Entry[]>(() => {
    const list: Entry[] = [];
    if (onAccount) {
      for (const s of savedSummaries) {
        list.push({
          key: `sum:${s.id}`,
          kind: 'summary',
          badge: 'Summary',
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
          badge: d.due_count > 0 ? `${d.due_count} due` : 'Deck',
          title: d.title,
          meta: `${d.card_count} cards · ${savedAt(d.created_at)}`,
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
          badge: 'Quiz',
          title: q.title,
          meta: `${q.attempts === 0 ? 'Not taken' : `Best ${q.best_score}/${q.question_count}`} · ${savedAt(q.created_at)}`,
          provenance: provenanceLabel(q.source_document_ids, material.documents),
          sortKey: new Date(q.created_at).getTime(),
          onOpen: async () => {
            setOpeningId(q.id);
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
          badge: 'Summary',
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
          badge: 'Deck',
          title,
          meta: `${d.cardCount} cards · ${d.date}`,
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
          badge: 'Quiz',
          title,
          meta: `${q.score}/${q.total} · ${q.date}`,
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

    for (const img of diagrams) {
      list.push({
        key: `diag:${img.id}`,
        kind: 'diagram',
        badge: 'Diagram',
        title: img.title,
        meta: img.date,
        provenance: 'Saved in browser',
        sortKey: Number(img.id.replace('img-', '')) || 0,
        onOpen: () => onOpenDiagram(img.id),
        onDelete: () => {
          const rest = diagrams.filter(x => x.id !== img.id);
          localStorage.setItem(`ip_diagrams_${subjectId}`, JSON.stringify(rest));
          setDiagrams(rest);
        },
      });
    }

    return list.sort((a, b) => b.sortKey - a.sortKey);
  }, [onAccount, savedSummaries, decks, quizzes, summaries, cards, quiz, diagrams, material.documents, onOpenSummary, onOpenQuiz, onOpenDeck, onOpenDiagram, onOpenTool, subjectId]);

  const shown = filter === 'all' ? entries : entries.filter(e => e.kind === filter);
  const filterItems: { id: LibraryFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'summary', label: 'Summaries' },
    { id: 'deck', label: 'Decks' },
    { id: 'quiz', label: 'Quizzes' },
    { id: 'diagram', label: 'Diagrams' },
  ];

  const pickedCount = material.picked.length;

  return (
    <div className="grid gap-5">
      {/* Create tools */}
      <Card>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h2>Studio</h2>
            <p className="mt-1 text-muted">
              {pickedCount > 0 ? (
                <>
                  Using <strong className="text-ink">{pickedCount} selected note{pickedCount === 1 ? '' : 's'}</strong>
                  {onOpenNotes && (
                    <> · <button type="button" onClick={onOpenNotes} className="underline decoration-line underline-offset-2 hover:text-ink">Change</button></>
                  )}
                </>
              ) : material.choices.length > 0 ? (
                <>
                  No notes selected — type a topic or{' '}
                  {onOpenNotes ? (
                    <button type="button" onClick={onOpenNotes} className="underline decoration-line underline-offset-2 hover:text-ink">pick notes in Notes</button>
                  ) : 'pick notes'}
                </>
              ) : (
                <>
                  Enter a topic or{' '}
                  {onOpenNotes ? (
                    <button type="button" onClick={onOpenNotes} className="underline decoration-line underline-offset-2 hover:text-ink">upload notes first</button>
                  ) : 'upload notes first'}
                </>
              )}
            </p>
          </div>
          <div className="w-full sm:w-72">
            <label htmlFor="studio-topic" className="sr-only">Focus topic (optional)</label>
            <Input
              id="studio-topic"
              value={material.topic}
              onChange={e => material.setTopic(e.target.value)}
              maxLength={500}
              placeholder="Focus topic (optional)"
              className="h-11 text-[15px]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {tiles.map(({ id, label, note, icon: Icon, badge, disabled }) => (
            <button
              key={id}
              type="button"
              disabled={disabled}
              onClick={() => onOpenTool(id)}
              className={cn(
                'flex flex-col items-start rounded-card p-4 text-left transition-colors sm:p-5',
                disabled ? 'bg-field/60 opacity-55' : 'bg-field hover:bg-line',
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-panel text-ink">
                  <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </span>
                {badge && (
                  <span className="rounded-full bg-here px-2.5 py-1 text-[12px] font-medium leading-none text-on">
                    {badge}
                  </span>
                )}
              </div>
              <span className="mt-3.5 block text-[17px] font-medium leading-tight text-ink">{label}</span>
              <span className="mt-1 block text-[14px] leading-snug text-muted">{note}</span>
            </button>
          ))}
        </div>
      </Card>

      {/* Unified Saved Library */}
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2>Library</h2>
            <span className="rounded-full bg-field px-2.5 py-0.5 text-[13px] tabular-nums text-muted">{entries.length}</span>
          </div>
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter library">
            {filterItems.map(item => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={filter === item.id}
                onClick={() => setFilter(item.id)}
                className={cn(
                  'rounded-full px-3.5 py-1.5 text-[14px] transition-colors',
                  filter === item.id ? 'bg-tube font-medium text-white' : 'bg-field text-muted hover:text-ink',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {shown.length === 0 ? (
          <p className="py-8 text-center text-muted">
            {entries.length === 0
              ? 'Summaries, flashcard decks, quizzes, and explained diagrams you create appear here.'
              : 'Nothing in this filter yet.'}
          </p>
        ) : (
          <ul>
            {shown.map(item => (
              <li
                key={item.key}
                className="group flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3.5 first:border-0"
              >
                <button
                  type="button"
                  disabled={openingId === item.key}
                  onClick={item.onOpen}
                  className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                >
                  <span className={cn(
                    'shrink-0 rounded-full px-3 py-1 text-[12px] font-medium leading-none',
                    item.badge.includes('due') ? 'bg-here text-on' : 'bg-field text-muted',
                  )}>
                    {item.badge}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink">{item.title}</span>
                    <span className="block truncate text-[14px] text-muted">
                      {item.meta}{item.provenance ? ` · ${item.provenance}` : ''}
                    </span>
                  </span>
                </button>
                <div className="flex shrink-0 items-center gap-1">
                  <Button size="sm" variant="secondary" disabled={openingId === item.key} onClick={item.onOpen}>
                    Open
                  </Button>
                  {item.onDelete && (
                    <IconButton
                      size="sm"
                      icon={Trash2}
                      label={`Delete ${item.title}`}
                      onClick={item.onDelete}
                      className="text-muted hover:text-danger"
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
};
