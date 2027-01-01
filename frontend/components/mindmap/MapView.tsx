import React, { useMemo, useRef, useState } from 'react';
import { ChevronsDownUp, ChevronsUpDown, Download, FileText, Maximize2, Minus, Plus, RotateCcw } from 'lucide-react';
import { MasteryStatus, SubjectMastery } from '../../services/masteryService';
import { notify } from '../Feedback';
import { RowMenu } from '../RowMenu';
import { Button, cn, IconButton, Spinner } from '../UIComponents';
import { Branches } from './Branches';
import { downloadMap } from './download';
import { NodePanel } from './NodePanel';
import { Sources } from './Sources';
import { buildTree, layout, MapNode, openable, Placed, stateOf } from './tree';
import { useInk } from './useInk';
import { useMapView } from './useMapView';

const KEY: { state: ReturnType<typeof stateOf>; label: string; className: string }[] = [
  { state: 'done', label: 'Learned', className: 'bg-ink' },
  { state: 'here', label: 'Needs work', className: 'bg-here' },
  { state: 'hollow', label: 'Not tested', className: 'shadow-[inset_0_0_0_1.5px_rgb(var(--hollow))]' },
];

const Legend: React.FC<{ counts: SubjectMastery['counts'] }> = ({ counts }) => (
  <ul aria-label="Topics by how well you know them" className="flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-1 text-[15px] text-muted">
    {KEY.map(({ state, label, className }) => (
      <li key={state} className="flex items-center gap-2 whitespace-nowrap">
        <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', className)} aria-hidden="true" />
        <span>{label} <span className="tabular-nums">{Object.entries(counts).reduce((sum, [status, n]) => sum + (stateOf(status as MasteryStatus) === state ? n : 0), 0)}</span></span>
      </li>
    ))}
  </ul>
);

/** One mind map, to move around in, with what to do with the part picked. */
export const MapView: React.FC<{
  /** The chapters on the map, with how well the student knows each topic. */
  subject: SubjectMastery;
  /** The map's own name, for its picture. */
  title: string;
  mapping: boolean;
  /** Only the map of all the notes is made again when they change. */
  onRemake?: () => void;
  onPractise: (topic: string) => void;
  onSummary: (topic: string) => void;
}> = ({ subject, title, mapping, onRemake, onPractise, onSummary }) => {
  const ink = useInk();
  const [selected, setSelected] = useState<string | null>(null);
  const [showSources, setShowSources] = useState(false);
  const svg = useRef<SVGSVGElement>(null);

  const tree = useMemo(() => buildTree(subject), [subject]);

  // Each new map starts with the chapters open, so the topics show; subtopics open on demand.
  const [openState, setOpenState] = useState<{ tree: MapNode | null; ids: Set<string> }>({ tree: null, ids: new Set() });
  const open = useMemo(
    () => (openState.tree === tree ? openState.ids : new Set(['root', ...tree.children.map(c => c.id)])),
    [openState, tree],
  );
  const setOpen = (ids: Iterable<string>) => setOpenState({ tree, ids: new Set(ids) });
  const toggle = (id: string) => setOpen(open.has(id) ? [...open].filter(o => o !== id) : [...open, id]);

  const shape = useMemo(() => layout(tree, open), [tree, open]);
  const { box, view, dragging, zoomAt, showAll, handlers } = useMapView(shape, tree, selected, () => setSelected(null));

  const choose = (p: Placed) => {
    if (p.node.kind === 'root') { toggle('root'); return; }
    setSelected(p.node.id);
    if (p.node.children.length && !p.open) toggle(p.node.id);
  };

  const download = async () => {
    if (!svg.current) return;
    try { await downloadMap(svg.current, shape, ink.panel, title); } catch { notify("Couldn't save the picture", 'error'); }
  };

  const chosen = shape.placed.find(p => p.node.id === selected)?.node;
  const controls = [
    { label: 'Zoom out', icon: Minus, run: () => zoomAt(1 / 1.2) },
    { label: 'Zoom in', icon: Plus, run: () => zoomAt(1.2) },
    { label: 'Fit to screen', icon: Maximize2, run: showAll },
  ];
  const more = [
    { label: 'Open everything', icon: ChevronsUpDown, onSelect: () => setOpen(openable(tree)) },
    { label: 'Close everything', icon: ChevronsDownUp, onSelect: () => setOpen(['root']) },
    { label: 'Download as picture', icon: Download, onSelect: () => { void download(); } },
    ...(subject.sources.length ? [{ label: 'Notes it was made from', icon: FileText, note: subject.sources.filter(s => s.in_map).length, onSelect: () => setShowSources(true) }] : []),
    ...(onRemake && subject.has_notes && !subject.outline_stale ? [{ label: 'Remake map', icon: RotateCcw, disabled: mapping, onSelect: onRemake }] : []),
  ];

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <Legend counts={subject.counts} />
        {onRemake && subject.has_notes && subject.outline_stale && <Button size="sm" className="shrink-0" disabled={mapping} onClick={onRemake}>{mapping ? 'Updating' : 'Add new notes'}</Button>}
        <RowMenu label="More for this map" items={more} className="-mr-2" />
      </div>
      {showSources && <Sources sources={onRemake ? subject.sources : subject.sources.filter(s => s.in_map)} onClose={() => setShowSources(false)} />}

      <div
        ref={box}
        className={cn('relative h-[max(480px,calc(100dvh-15rem))] touch-none select-none overflow-hidden rounded-panel bg-panel', dragging ? 'cursor-grabbing' : 'cursor-grab')}
        {...handlers}
      >
        <Branches svgRef={svg} shape={shape} view={view} ink={ink} label={`Mind map of ${title}`} selected={selected} onChoose={choose} onToggle={toggle} />

        <div className="pointer-events-none absolute inset-3 flex flex-col gap-2 sm:flex-row-reverse sm:items-start sm:justify-between">
          <div role="toolbar" aria-label="Map tools" className="pointer-events-auto flex w-fit shrink-0 cursor-default rounded-full bg-wash p-0.5 max-sm:ml-auto" onPointerDown={e => e.stopPropagation()}>
            {controls.map(({ label, icon: Icon, run }) => (
              <IconButton key={label} size="sm" icon={Icon} label={label} onClick={run} />
            ))}
          </div>
          {chosen && chosen.kind !== 'root' ? (
            <div className="pointer-events-auto max-h-full min-h-0 cursor-default sm:w-[22rem]">
              <NodePanel key={chosen.id} node={chosen} subject={subject} onClose={() => setSelected(null)} onPractise={onPractise} onSummary={onSummary} />
            </div>
          ) : mapping && <p role="status" className="flex h-10 w-fit items-center gap-2.5 text-muted max-sm:mx-auto"><Spinner />Reading your notes</p>}
        </div>
      </div>
    </div>
  );
};
