import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { Button, Card, cn, Field, IconButton, Input, SectionHead, Select, Spinner } from './UIComponents';
import { confirmAction, notify } from './Feedback';
import { LikelyTopic, planTitle } from './study/LikelyTopic';
import { StepTube } from './study/StepTube';
import { deletePastPaper, ExamKind, fetchPredictions, listPastPapers, PastPaper, Predictions, uploadPastPaper } from '../services/studyService';
import { listTasks } from '../services/workspaceService';

const POLL_MS = 4000;
const MAX_BYTES = 25 * 1024 * 1024;
const EXAM_LABEL: Record<ExamKind, string> = { final: 'Final', mid: 'Midterm', quiz: 'Quiz', other: 'Other' };

const NEEDED = 3;

const paperLine = (p: PastPaper) => {
  if (p.status === 'completed') return `${p.question_count} questions, ${p.filename}`;
  return `${p.status === 'failed' ? p.failure_reason || "Couldn't read it" : 'Reading the questions'}, ${p.filename}`;
};

/**
 * Past papers: the student uploads earlier papers, the server pulls out their
 * questions, and once there are three or more it ranks topics by how often and how recently
 * they were asked.
 */
export const PastPapers: React.FC<{ subjectId: string; enabled: boolean }> = ({ subjectId, enabled }) => {
  const [papers, setPapers] = useState<PastPaper[]>([]);
  const [predictions, setPredictions] = useState<Predictions | null>(null);
  const [year, setYear] = useState(() => new Date().getFullYear() - 1);
  const [exam, setExam] = useState<ExamKind>('final');
  const picker = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [planned, setPlanned] = useState<Set<string>>(new Set());

  // Which predicted topics are already in this subject's plan.
  useEffect(() => {
    if (!enabled) return;
    listTasks(subjectId).then(tasks => setPlanned(new Set(tasks.map(t => t.title)))).catch(() => {});
  }, [enabled, subjectId]);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      const [list, ranked] = await Promise.all([listPastPapers(subjectId), fetchPredictions(subjectId)]);
      setPapers(list);
      setPredictions(ranked);
    } catch {
      // Keeps what's shown; uploads show their own errors.
    }
  }, [enabled, subjectId]);

  useEffect(() => { refresh(); }, [refresh]);

  const processing = papers.some(p => p.status === 'processing');
  const wasProcessing = useRef(false);
  useEffect(() => {
    if (processing) {
      wasProcessing.current = true;
      const timer = window.setInterval(refresh, POLL_MS);
      return () => window.clearInterval(timer);
    }
    if (!wasProcessing.current) return;
    // Topics are ranked just after the last paper is read, so look again shortly.
    wasProcessing.current = false;
    const timers = [3000, 8000, 15000].map(ms => window.setTimeout(refresh, ms));
    return () => timers.forEach(window.clearTimeout);
  }, [processing, refresh]);

  if (!enabled) {
    return (
      <Card>
        <h2>Which topics keep coming up?</h2>
        <p className="mt-2 max-w-[38em] text-muted">Past paper analysis is available for subjects saved to your account. Sign in and add this subject to your account to upload three or more past papers.</p>
      </Card>
    );
  }

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) {
      notify('This file is over 25 MB.', 'error');
      return;
    }
    setUploading(true);
    try {
      const paper = await uploadPastPaper(subjectId, year, exam, file);
      setPapers(list => [paper, ...list]);
      notify(`Reading the questions in ${file.name}…`, 'info');
    } catch (error) {
      notify(`Couldn't upload ${file.name}. ${error instanceof Error ? error.message : ''}`, 'error');
    } finally {
      setUploading(false);
    }
  };

  const remove = async (paper: PastPaper) => {
    const ok = await confirmAction({
      title: `Delete the ${paper.year} ${EXAM_LABEL[paper.exam].toLowerCase()} paper?`,
      message: 'Its questions are removed and the topic ranking is worked out again.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await deletePastPaper(paper.id);
      setPapers(list => list.filter(p => p.id !== paper.id));
      window.setTimeout(refresh, 1500); // the ranking is redone in the background
    } catch (error) {
      notify(`Couldn't delete the paper. ${error instanceof Error ? error.message : ''}`, 'error');
    }
  };

  const completed = papers.filter(p => p.status === 'completed').length;
  const topics = predictions?.ready ? predictions.topics : [];

  const waitingFor = predictions?.papers_needed ?? 0;

  return (
    // The ranked list is the point; once there is one, the papers behind it stand beside it.
    <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-5', topics.length > 0 && 'xl:grid-cols-[minmax(0,1fr)_minmax(340px,400px)]')}>
      {topics.length > 0 && (
        <Card>
          <SectionHead title="Likely exam topics" note={`From your ${predictions?.papers} past papers, by how often and how recently they were asked`} />
          <ol>
            {topics.map(t => (
              <LikelyTopic key={t.rank} subjectId={subjectId} topic={t} planned={planned.has(planTitle(t.topic_name))}
                onPlanned={title => setPlanned(current => new Set(current).add(title))} />
            ))}
          </ol>
        </Card>
      )}

      <Card>
        <SectionHead title={topics.length > 0 ? 'Your past papers' : 'Which topics keep coming up?'} note={topics.length > 0 ? 'Add another to sharpen the list' : 'Add three past papers and the topics asked most often are listed here'} />

        {topics.length === 0 && predictions && (
          <div className="mb-7">
            <StepTube
              className="w-fit gap-3"
              label="Papers read"
              steps={Array.from({ length: NEEDED }, (_, i) => ({ state: i < completed ? 'done' : 'ahead', label: `Paper ${i + 1}${i < completed ? ', read' : ''}`, content: i + 1 }))}
            />
            <p className="mt-3" role="status">
              {processing ? 'Reading questions. The list appears when it finishes'
                : waitingFor > 0 ? `${completed} of ${NEEDED} papers read, add ${waitingFor} more`
                : 'No ranked topics yet'}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-end gap-2">
          <Field label="Year" className="w-28">
            <Input type="number" min={1990} max={2100} value={year} onChange={e => setYear(Number(e.target.value))} />
          </Field>
          <Field label="Exam">
            <Select className="block w-40" value={exam} onChange={e => setExam(e.target.value as ExamKind)}>
              {(Object.keys(EXAM_LABEL) as ExamKind[]).map(k => <option key={k} value={k}>{EXAM_LABEL[k]}</option>)}
            </Select>
          </Field>
          <Button icon={Upload} isLoading={uploading} disabled={year < 1990 || year > 2100} onClick={() => picker.current?.click()}>{uploading ? 'Uploading' : 'Upload paper'}</Button>
          <input ref={picker} type="file" accept=".pdf,.txt,.md" className="hidden" aria-label="Past paper" onChange={upload} disabled={uploading || year < 1990 || year > 2100} />
        </div>
        <p className="mt-3 text-[15px] text-muted">PDF or text, up to 25 MB</p>

        {papers.length > 0 && (
          <ul className="mt-5">
            {papers.map(p => (
              <li key={p.id} className="flex items-center gap-4 border-t border-line py-3.5">
                <div className="min-w-0 flex-1">
                  <h3>{p.year} {EXAM_LABEL[p.exam]}</h3>
                  <p className={cn('truncate text-[15px]', p.status === 'failed' ? 'text-danger' : 'text-muted')}>{paperLine(p)}</p>
                </div>
                {p.status === 'processing' && <Spinner className="shrink-0 text-muted" />}
                <IconButton label={`Delete ${p.year} paper`} icon={Trash2} size="sm" className="-mr-2" onClick={() => remove(p)} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
};
