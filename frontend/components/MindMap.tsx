import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronsDownUp, ChevronsUpDown, Download, Maximize2, Minus, Plus } from 'lucide-react';
import { getMastery, mapChapters, MasteryStatus, SubjectMastery } from '../services/masteryService';
import { notify } from './Feedback';
import { Branches } from './mindmap/Branches';
import { downloadMap } from './mindmap/download';
import { NodePanel } from './mindmap/NodePanel';
import { Sources } from './mindmap/Sources';
import { buildTree, layout, MapNode, openable, Placed, stateOf } from './mindmap/tree';
import { useInk } from './mindmap/useInk';
import { useMapView } from './mindmap/useMapView';
import { Button, Card, cn, EmptyState, Spinner, Working } from './UIComponents';

// The subject's mind map: chapters, topics and subtopics read from its notes, each topic filled in
// by how well the student knows it (from their quiz and exam answers).

const KEY: { state: ReturnType<typeof stateOf>; label: string; className: string }[] = [
  { state: 'done', label: 'Learned', className: 'bg-done' },
  { state: 'here', label: 'Needs work', className: 'bg-here' },
  { state: 'hollow', label: 'Not tested', className: 'border-[3px] border-hollow' },
];

const Legend: React.FC<{ counts: SubjectMastery['counts'] }> = ({ counts }) => (
  <ul aria-label="Topics by how well you know them" className="no-scrollbar mr-auto flex h-12 items-center gap-2 overflow-x-auto rounded-full bg-tube pl-3 pr-4 text-[15px] text-white max-sm:w-full max-sm:justify-between sm:gap-5 sm:pr-5 sm:text-[16px]">
    {KEY.map(({ state, label, className }) => (
      <li key={state} className="flex items-center gap-1.5 whitespace-nowrap sm:gap-2">
        <span className={cn('h-6 w-6 shrink-0 rounded-full max-sm:h-4 max-sm:w-4', className, state === 'hollow' && 'max-sm:border-2')} aria-hidden="true" />
        <span>{label} <span className="tabular-nums">{Object.entries(counts).reduce((sum, [status, n]) => sum + (stateOf(status as MasteryStatus) === state ? n : 0), 0)}</span></span>
      </li>
    ))}
  </ul>
);

interface Props {
  subjectId: string;
  subjectName: string;
  /** Opens a quiz on this topic. */
  onPractise: (topic: string) => void;
  /** Opens a summary of this topic. */
  onSummary: (topic: string) => void;
  /** Goes to the Documents tab. */
  onUpload: () => void;
}

export const MindMap: React.FC<Props> = ({ subjectId, subjectName, onPractise, onSummary, onUpload }) => {
  const ink = useInk();
  const [subject, setSubject] = useState<SubjectMastery | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mapping, setMapping] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const tried = useRef(false);
  const svg = useRef<SVGSVGElement>(null);

  const load = useCallback(async () => {
    try {
      const { subjects } = await getMastery(subjectId);
      setSubject(subjects[0] ?? null);
      setError(null);
      return subjects[0] ?? null;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check your connection and try again');
      return null;
    }
  }, [subjectId]);

  const remap = useCallback(async () => {
    setMapping(true);
    try {
      await mapChapters(subjectId);
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't make the mind map", 'error');
    } finally {
      setMapping(false);
    }
  }, [subjectId, load]);

  // Load, then make (or bring up to date) the map once if the notes have changed.
  useEffect(() => {
    tried.current = false;
    setSubject(null);
    setSelected(null);
    load().then(s => {
      if (s && s.has_notes && (!s.has_outline || s.outline_stale) && !tried.current) {
        tried.current = true;
        remap();
      }
    });
  }, [load, remap]);

  const tree = useMemo(() => (subject ? buildTree(subject) : null), [subject]);

  // Each new map starts with the chapters open, so the topics show; subtopics open on demand.
  const [openState, setOpenState] = useState<{ tree: MapNode | null; ids: Set<string> }>({ tree: null, ids: new Set() });
  const open = useMemo(
    () => (openState.tree === tree ? openState.ids : new Set(tree ? ['root', ...tree.children.map(c => c.id)] : [])),
    [openState, tree],
  );
  const setOpen = (ids: Iterable<string>) => setOpenState({ tree, ids: new Set(ids) });
  const toggle = (id: string) => setOpen(open.has(id) ? [...open].filter(o => o !== id) : [...open, id]);

  const shape = useMemo(() => (tree ? layout(tree, open) : null), [tree, open]);
  const { box, view, dragging, zoomAt, showAll, handlers } = useMapView(shape, tree, selected, () => setSelected(null));

  const choose = (p: Placed) => {
    if (p.node.kind === 'root') { toggle('root'); return; }
    setSelected(p.node.id);
    if (p.node.children.length && !p.open) toggle(p.node.id);
  };

  const download = async () => {
    if (!svg.current || !shape) return;
    try { await downloadMap(svg.current, shape, ink.panel, subjectName); } catch { notify("Couldn't save the picture", 'error'); }
  };

  if (error) return <Card><EmptyState pose="oops" title="Couldn't load the mind map" note={error} action={<Button onClick={load}>Try again</Button>} /></Card>;
  if (!subject) return <div role="status" aria-label="Loading mind map" className="h-[min(560px,68dvh)] rounded-panel bg-panel" />;
  if (!subject.has_notes && !subject.has_outline) {
    return <Card><EmptyState title="No notes yet" note="Upload your lectures and their chapters, topics and subtopics become a map" action={<Button onClick={onUpload}>Upload notes</Button>} /></Card>;
  }
  if (!subject.has_outline || !shape) {
    return (
      <Card>
        {mapping
          ? <Working title="Reading your notes" note="Finding the chapters, topics and subtopics takes about half a minute" />
          : <EmptyState title="No mind map yet" note="Your notes, split into chapters, topics and subtopics" action={<Button onClick={remap}>Make mind map</Button>} />}
      </Card>
    );
  }

  const chosen = shape.placed.find(p => p.node.id === selected)?.node;
  const controls = [
    { label: 'Open everything', icon: ChevronsUpDown, run: () => tree && setOpen(openable(tree)) },
    { label: 'Close everything', icon: ChevronsDownUp, run: () => setOpen(['root']) },
    { label: 'Fit to screen', icon: Maximize2, run: showAll },
    { label: 'Zoom out', icon: Minus, run: () => zoomAt(1 / 1.2) },
    { label: 'Zoom in', icon: Plus, run: () => zoomAt(1.2) },
    { label: 'Download as picture', icon: Download, run: download },
  ];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Legend counts={subject.counts} />
        {subject.sources.length > 0 && <Sources sources={subject.sources} />}
        {subject.has_notes && (
          <Button variant={subject.outline_stale ? 'primary' : 'secondary'} className={cn('max-sm:flex-1', !subject.outline_stale && 'bg-panel')} disabled={mapping} onClick={remap}>
            {mapping ? 'Updating' : subject.outline_stale ? 'Add new notes' : 'Remake map'}
          </Button>
        )}
      </div>

      <div
        ref={box}
        className={cn('relative h-[max(480px,calc(100dvh-15rem))] touch-none select-none overflow-hidden rounded-panel bg-panel', dragging ? 'cursor-grabbing' : 'cursor-grab')}
        {...handlers}
      >
        <Branches svgRef={svg} shape={shape} view={view} ink={ink} label={`Mind map of ${subjectName}`} selected={selected} onChoose={choose} onToggle={toggle} />

        <div className="pointer-events-none absolute inset-3 flex flex-col gap-2 sm:flex-row-reverse sm:items-start sm:justify-between">
          <div role="toolbar" aria-label="Map tools" className="pointer-events-auto flex w-fit shrink-0 cursor-default rounded-full bg-tube p-1.5 max-sm:mx-auto" onPointerDown={e => e.stopPropagation()}>
            {controls.map(({ label, icon: Icon, run }) => (
              <button key={label} type="button" onClick={run} title={label} aria-label={label}
                className="grid h-11 w-11 place-items-center rounded-full text-soft transition-colors hover:text-white focus-visible:outline-offset-[-3px] focus-visible:outline-white">
                <Icon className="h-5 w-5" strokeWidth={1.75} />
              </button>
            ))}
          </div>
          {chosen && chosen.kind !== 'root' ? (
            <div className="pointer-events-auto max-h-full min-h-0 cursor-default sm:w-[22rem]">
              <NodePanel key={chosen.id} node={chosen} subject={subject} onClose={() => setSelected(null)} onPractise={onPractise} onSummary={onSummary} />
            </div>
          ) : mapping && <p role="status" className="flex h-14 w-fit items-center gap-3 rounded-full bg-tube px-5 text-white max-sm:mx-auto"><Spinner />Reading your notes</p>}
        </div>
      </div>
    </div>
  );
};
