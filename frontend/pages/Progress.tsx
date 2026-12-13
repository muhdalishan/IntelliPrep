import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, AudioLines, BookOpen, Check, ChevronDown, Compass,
  Loader2, RefreshCw, Target, Network,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { cn } from '../components/UIComponents';
import { notify } from '../components/Feedback';
import {
  ChapterMastery, getMastery, mapChapters, MasteryStatus, PathStep, SubjectMastery, TopicMastery,
} from '../services/masteryService';

// What the app knows about the student, per subject: how ready they are, which chapters and
// topics are strong or weak, and the next steps in order. Built from every quiz and timed-exam
// answer the server has checked.

const STATUS: Record<MasteryStatus, { label: string; bar: string; chip: string; dot: string }> = {
  strong: { label: 'Strong', bar: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300', dot: 'bg-emerald-500' },
  good: { label: 'Good', bar: 'bg-sky-500', chip: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300', dot: 'bg-sky-500' },
  shaky: { label: 'Shaky', bar: 'bg-amber-500', chip: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300', dot: 'bg-amber-500' },
  weak: { label: 'Weak', bar: 'bg-rose-500', chip: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300', dot: 'bg-rose-500' },
  untested: { label: 'Not tested', bar: 'bg-gray-300 dark:bg-white/20', chip: 'bg-gray-100 text-gray-500 dark:bg-white/[.06] dark:text-gray-400', dot: 'bg-gray-300 dark:bg-white/25' },
};
const ORDER: MasteryStatus[] = ['strong', 'good', 'shaky', 'weak', 'untested'];

const pct = (n: number) => `${Math.round(n * 100)}%`;
const ago = (iso: string | null) => {
  if (!iso) return 'never';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
};

const askNova = (message: string) => window.dispatchEvent(new CustomEvent('open-tutor', { detail: { message } }));

/** A ring showing readiness, with the number in the middle. */
const Readiness: React.FC<{ value: number }> = ({ value }) => {
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-24 w-24 shrink-0" role="img" aria-label={`Ready for ${pct(value)} of the subject`}>
      <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" strokeWidth="7" className="stroke-gray-100 dark:stroke-white/[.07]" />
        <circle cx="40" cy="40" r={r} fill="none" strokeWidth="7" strokeLinecap="round" className="stroke-primary-500 transition-[stroke-dashoffset] duration-700"
          strokeDasharray={c} strokeDashoffset={c * (1 - value)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-semibold tabular-nums text-gray-900 dark:text-white">{pct(value)}</span>
        <span className="text-[10px] text-gray-500">ready</span>
      </div>
    </div>
  );
};

const Trend: React.FC<{ topic: TopicMastery }> = ({ topic }) =>
  topic.trend === 'improving' ? <ArrowUpRight className="h-3.5 w-3.5 text-emerald-500" aria-label="Improving" />
    : topic.trend === 'slipping' ? <ArrowDownRight className="h-3.5 w-3.5 text-rose-500" aria-label="Slipping" />
      : null;

const TopicRow: React.FC<{ topic: TopicMastery; onPractice: (topic: string) => void }> = ({ topic, onPractice }) => (
  <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
    <span className={cn('h-2 w-2 shrink-0 rounded-full', STATUS[topic.status].dot)} aria-hidden="true" />
    <span className="min-w-0 flex-1 basis-[calc(100%-1.5rem)] sm:basis-0">
      <span className="flex items-center gap-1.5 text-[13px] font-medium text-gray-900 dark:text-gray-100">
        {topic.topic} <Trend topic={topic} />
        {topic.fixed && <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"><Check className="h-2.5 w-2.5" /> Fixed</span>}
      </span>
      <span className="block text-[11px] text-gray-500">
        {topic.attempts ? `${topic.correct} of ${topic.attempts} right · last ${ago(topic.last_seen)}` : 'Not tested yet'}
      </span>
    </span>
    <span className={cn('ml-5 rounded-full px-2 py-0.5 text-[10px] font-semibold sm:ml-0', STATUS[topic.status].chip)}>{STATUS[topic.status].label}</span>
    <span className="ml-auto flex gap-1 sm:ml-0">
      <button onClick={() => onPractice(topic.topic)} className="rounded-md px-2 py-1 text-[11px] font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-white/[.06]">Practise</button>
      <button onClick={() => askNova(`Explain "${topic.topic}" simply, then ask me one question on it.`)} className="rounded-md px-2 py-1 text-[11px] font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-white/[.06]">Ask Nova</button>
    </span>
  </li>
);

const ChapterCard: React.FC<{ chapter: ChapterMastery; onPractice: (topic: string) => void; defaultOpen: boolean }> = ({ chapter, onPractice, defaultOpen }) => {
  const [open, setOpen] = useState(defaultOpen);
  const s = STATUS[chapter.status];
  return (
    <li className="rounded-xl border border-gray-200 dark:border-white/[.07]">
      <button onClick={() => setOpen(o => !o)} aria-expanded={open} className="flex w-full items-center gap-4 px-4 py-3.5 text-left">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-[14px] font-medium text-gray-900 dark:text-white">{chapter.name}</span>
            <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold', s.chip)}>{s.label}</span>
          </span>
          <span className="mt-2 flex items-center gap-3">
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-white/[.06]">
              <span className={cn('block h-full rounded-full transition-[width] duration-700', s.bar)} style={{ width: chapter.tested ? pct(Math.max(chapter.score, 0.03)) : '0%' }} />
            </span>
            <span className="w-32 shrink-0 text-right font-mono text-[11px] tabular-nums text-gray-500">
              {chapter.tested ? pct(chapter.score) : '—'} · {chapter.tested}/{chapter.total} tested
            </span>
          </span>
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-gray-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="divide-y divide-gray-100 border-t border-gray-100 px-4 dark:divide-white/[.05] dark:border-white/[.05]">
          {chapter.topics.map(t => <TopicRow key={t.topic} topic={t} onPractice={onPractice} />)}
        </ul>
      )}
    </li>
  );
};

const STEP_ICON: Record<PathStep['kind'], React.ElementType> = { fix: Target, try: Compass, strengthen: RefreshCw, refresh: BookOpen };

const Pathway: React.FC<{ steps: PathStep[]; onPractice: (topic: string) => void }> = ({ steps, onPractice }) => (
  <ol className="relative space-y-1">
    {steps.map((step, i) => {
      const Icon = STEP_ICON[step.kind];
      const focus = step.topic || step.chapter;
      return (
        <li key={`${step.kind}-${focus}`} className="relative flex gap-3 rounded-xl px-2 py-2.5">
          {i < steps.length - 1 && <span className="absolute left-[21px] top-10 h-[calc(100%-1.5rem)] w-px bg-gray-200 dark:bg-white/[.08]" aria-hidden="true" />}
          <span className={cn('relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
            step.kind === 'fix' ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300'
              : step.kind === 'try' ? 'bg-primary-50 text-primary-600 dark:bg-primary-950/40 dark:text-primary-300'
                : step.kind === 'strengthen' ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300'
                  : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300')}>
            <Icon className="h-3.5 w-3.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-medium text-gray-900 dark:text-gray-100">{step.title}</span>
            <span className="block text-[12px] text-gray-500">{step.reason}{step.topic ? ` · ${step.chapter}` : ''}</span>
            <span className="mt-1.5 flex gap-1.5">
              <button onClick={() => onPractice(focus)} className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-[11px] font-medium text-gray-700 hover:border-gray-300 hover:bg-gray-50 dark:border-white/[.09] dark:text-gray-200 dark:hover:bg-white/[.04]">
                {step.kind === 'try' ? 'Take a quiz' : 'Practise'} <ArrowRight className="h-3 w-3" />
              </button>
              <button onClick={() => askNova(step.kind === 'try' ? `Give me a quick overview of "${step.chapter}", then quiz me on it.` : `I'm weak at "${focus}". Explain it step by step, then test me.`)}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/[.06]">
                <AudioLines className="h-3 w-3 text-primary-500" /> Ask Nova
              </button>
            </span>
          </span>
        </li>
      );
    })}
  </ol>
);

export const Progress: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [subjects, setSubjects] = useState<SubjectMastery[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mapping, setMapping] = useState(false);
  const autoMapped = useRef(new Set<string>());

  const load = useCallback(async () => {
    try {
      setSubjects((await getMastery()).subjects);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your progress.");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const selectedId = params.get('subject') || subjects?.[0]?.subject_id;
  const subject = useMemo(() => subjects?.find(s => s.subject_id === selectedId) ?? subjects?.[0], [subjects, selectedId]);

  const remap = useCallback(async (id: string) => {
    setMapping(true);
    try {
      await mapChapters(id);
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't map the chapters.", 'error');
    } finally {
      setMapping(false);
    }
  }, [load]);

  // The first time a subject with notes is opened here, its chapters are mapped from the notes.
  useEffect(() => {
    if (subject && subject.has_notes && !subject.has_outline && !autoMapped.current.has(subject.subject_id)) {
      autoMapped.current.add(subject.subject_id);
      remap(subject.subject_id);
    }
  }, [subject, remap]);

  const practise = (focus: string) => {
    if (!subject) return;
    navigate(`/subject/${subject.subject_id}?tab=quiz&focus=${encodeURIComponent(focus)}`);
  };

  const strengths = subject ? subject.chapters.flatMap(c => c.topics).filter(t => t.status === 'strong').slice(0, 6) : [];
  const weakest = subject ? subject.chapters.flatMap(c => c.topics).filter(t => t.status === 'weak').slice(0, 6) : [];
  const p = subject?.profile;

  return (
    <AppShell title="My progress">
      <main className="mx-auto w-full max-w-[1200px] px-4 pb-32 pt-8 sm:px-8">
        <header>
          <h1 className="text-[28px] font-medium leading-tight tracking-[-0.02em] text-gray-900 dark:text-white">My progress</h1>
          <p className="mt-1 text-[14px] text-gray-500 dark:text-gray-400">What IntelliPrep has learned about you from every quiz and timed exam.</p>
        </header>

        {error && <p className="mt-8 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/20 dark:text-rose-300">{error}</p>}
        {!subjects && !error && <div className="mt-16 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-gray-400" /></div>}
        {subjects && subjects.length === 0 && (
          <div className="mt-10 rounded-2xl border border-dashed border-gray-300 px-6 py-14 text-center dark:border-white/[.1]">
            <p className="text-[14px] text-gray-700 dark:text-gray-300">Progress is tracked for subjects saved to your account.</p>
            <Link to="/dashboard" className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-primary-600 hover:underline">Add a subject <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>
        )}

        {subjects && subject && p && (
          <>
            {subjects.length > 1 && (
              <nav className="mt-6 flex gap-1.5 overflow-x-auto pb-1" aria-label="Subjects">
                {subjects.map(s => (
                  <button key={s.subject_id} onClick={() => setParams({ subject: s.subject_id })}
                    className={cn('shrink-0 rounded-lg border px-3 py-1.5 text-[13px] font-medium transition-colors',
                      s.subject_id === subject.subject_id ? 'border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900'
                        : 'border-gray-200 text-gray-600 hover:border-gray-300 dark:border-white/[.09] dark:text-gray-300')}>
                    {s.name} <span className="ml-1 font-mono text-[11px] opacity-70">{pct(s.readiness)}</span>
                  </button>
                ))}
              </nav>
            )}

            {/* What the app knows about you */}
            <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-5 dark:border-white/[.07] dark:bg-white/[.015] sm:p-6" aria-labelledby="known-title">
              <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
                <Readiness value={subject.readiness} />
                <div className="min-w-0 flex-1">
                  <h2 id="known-title" className="text-[15px] font-medium text-gray-900 dark:text-white">{subject.name}</h2>
                  <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-gray-700 dark:text-gray-300">{p.summary}</p>
                  <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
                    {ORDER.map(s => (
                      <span key={s} className="flex items-center gap-1.5 text-[12px] text-gray-600 dark:text-gray-400">
                        <span className={cn('h-2 w-2 rounded-full', STATUS[s].dot)} aria-hidden="true" />
                        <span className="font-mono tabular-nums text-gray-900 dark:text-gray-100">{subject.counts[s]}</span> {STATUS[s].label.toLowerCase()}
                      </span>
                    ))}
                  </div>
                </div>
                <dl className="grid shrink-0 grid-cols-3 gap-4 sm:grid-cols-1 sm:gap-3 sm:border-l sm:border-gray-100 sm:pl-6 dark:sm:border-white/[.06]">
                  <div><dt className="text-[11px] text-gray-500">Answered</dt><dd className="font-mono text-[15px] tabular-nums text-gray-900 dark:text-white">{p.answered}</dd></div>
                  <div><dt className="text-[11px] text-gray-500">Accuracy</dt><dd className="font-mono text-[15px] tabular-nums text-gray-900 dark:text-white">{p.answered ? pct(p.accuracy) : '—'}</dd></div>
                  <div><dt className="text-[11px] text-gray-500">This week</dt><dd className="font-mono text-[15px] tabular-nums text-gray-900 dark:text-white">
                    {p.accuracy_this_week === null ? '—' : pct(p.accuracy_this_week)}
                    {p.accuracy_this_week !== null && p.accuracy_last_week !== null && p.accuracy_this_week !== p.accuracy_last_week && (
                      <span className={cn('ml-1 text-[11px]', p.accuracy_this_week > p.accuracy_last_week ? 'text-emerald-600' : 'text-rose-600')}>
                        {p.accuracy_this_week > p.accuracy_last_week ? '+' : ''}{Math.round((p.accuracy_this_week - p.accuracy_last_week) * 100)}
                      </span>
                    )}
                  </dd></div>
                </dl>
              </div>
            </section>

            <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              {/* Chapters */}
              <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-white/[.07] dark:bg-white/[.015]" aria-labelledby="chapters-title">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id="chapters-title" className="text-[15px] font-medium text-gray-900 dark:text-white">Chapter by chapter</h2>
                  <div className="flex flex-wrap items-center gap-1">
                  {subject.has_outline && (
                    <Link to={`/subject/${subject.subject_id}?tab=mindmap`}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-medium text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-white/[.06]">
                      <Network className="h-3.5 w-3.5" /> Mind map
                    </Link>
                  )}
                  {subject.has_notes && (
                    <button onClick={() => remap(subject.subject_id)} disabled={mapping}
                      className={cn('inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-medium disabled:opacity-60',
                        subject.outline_stale ? 'bg-primary-600 text-white hover:bg-primary-500' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-white/[.06]')}>
                      {mapping ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                      {mapping ? 'Reading your notes…' : subject.outline_stale && subject.has_outline ? 'New notes: update chapters' : subject.has_outline ? 'Re-map chapters' : 'Map chapters from notes'}
                    </button>
                  )}
                  </div>
                </div>
                {!subject.has_notes && !subject.chapters.length && (
                  <p className="mt-4 text-[13px] text-gray-500">Upload your notes to this subject and take a quiz: chapters and topics appear here as you're tested.</p>
                )}
                {!subject.has_notes && !subject.has_outline && subject.chapters.length > 0 && (
                  <p className="mt-2 text-[12px] text-gray-500">Chapters come from your quizzes. Upload notes to see the chapters you haven't been tested on too.</p>
                )}
                <ul className="mt-4 space-y-2">
                  {subject.chapters.map((c, i) => <ChapterCard key={c.name} chapter={c} onPractice={practise} defaultOpen={i === 0 || c.status === 'weak'} />)}
                </ul>
              </section>

              <div className="space-y-4">
                {/* Pathway */}
                <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-white/[.07] dark:bg-white/[.015]" aria-labelledby="path-title">
                  <h2 id="path-title" className="text-[15px] font-medium text-gray-900 dark:text-white">Your pathway</h2>
                  <p className="mt-0.5 text-[12px] text-gray-500">What to do next, in order. It updates after every quiz.</p>
                  <div className="mt-3">
                    {subject.pathway.length ? <Pathway steps={subject.pathway} onPractice={practise} />
                      : <p className="text-[13px] text-gray-500">{p.answered ? "You're on top of everything tested so far. Take a quiz on new material to keep going." : 'Take your first quiz in this subject to get a pathway.'}</p>}
                  </div>
                </section>

                {/* Strong and weak */}
                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1">
                  <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-white/[.07] dark:bg-white/[.015]">
                    <h2 className="text-[15px] font-medium text-gray-900 dark:text-white">You're good at</h2>
                    {strengths.length ? (
                      <ul className="mt-3 flex flex-wrap gap-1.5">
                        {strengths.map(t => <li key={t.topic} className={cn('rounded-full px-2.5 py-1 text-[12px] font-medium', STATUS.strong.chip)}>{t.topic}</li>)}
                      </ul>
                    ) : <p className="mt-2 text-[13px] text-gray-500">Nothing strong yet: three right answers in a row on a topic puts it here.</p>}
                  </div>
                  <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-white/[.07] dark:bg-white/[.015]">
                    <h2 className="text-[15px] font-medium text-gray-900 dark:text-white">Needs work</h2>
                    {weakest.length ? (
                      <ul className="mt-3 flex flex-wrap gap-1.5">
                        {weakest.map(t => (
                          <li key={t.topic}>
                            <button onClick={() => practise(t.topic)} className={cn('rounded-full px-2.5 py-1 text-[12px] font-medium hover:opacity-80', STATUS.weak.chip)}>{t.topic}</button>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="mt-2 text-[13px] text-gray-500">No weak topics right now.</p>}
                    {p.fixed.length > 0 && <p className="mt-3 text-[12px] text-emerald-700 dark:text-emerald-400">Turned around: {p.fixed.join(', ')}</p>}
                  </div>
                </section>
              </div>
            </div>
          </>
        )}
      </main>
    </AppShell>
  );
};
