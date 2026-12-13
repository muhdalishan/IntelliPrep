import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronsDownUp, ChevronsUpDown, Download, FileText, Loader2, Maximize2, Minus, Plus, RefreshCw, X,
} from 'lucide-react';
import { cn } from './UIComponents';
import { notify } from './Feedback';
import { getMastery, mapChapters, MasteryStatus, SubjectMastery, TopicMastery } from '../services/masteryService';

// The subject's mind map: chapters, topics and subtopics read from its notes, each topic coloured
// by how well the student knows it (from their quiz and exam answers).

type Kind = 'root' | 'chapter' | 'topic' | 'sub';

interface MapNode {
  id: string;
  label: string;
  kind: Kind;
  status?: MasteryStatus;
  topic?: TopicMastery;
  chapter?: string;
  parentTopic?: string;
  children: MapNode[];
}

interface Placed {
  node: MapNode;
  x: number;
  y: number;
  w: number;
  depth: number;
  open: boolean;
}

const FONT = '"Geist", "Inter", system-ui, sans-serif';
const NODE_H = 36;
const ROW_GAP = 12;
const COL_GAP = 64;
const TOGGLE = 22; // space for the open/close bubble after a node with children
const MAX_LABEL = 44;

const LEVEL: Record<MasteryStatus, string> = {
  strong: 'Strong', good: 'Good', shaky: 'Shaky', weak: 'Weak', untested: 'Not tested',
};

type Paint = { fill: string; stroke: string; text: string };
const PALETTE: Record<'light' | 'dark', Record<MasteryStatus | 'root' | 'sub', Paint> & { edge: string; bg: string; bubble: string; bubbleText: string }> = {
  light: {
    strong: { fill: '#ecfdf5', stroke: '#10b981', text: '#065f46' },
    good: { fill: '#f0f9ff', stroke: '#0ea5e9', text: '#075985' },
    shaky: { fill: '#fffbeb', stroke: '#f59e0b', text: '#92400e' },
    weak: { fill: '#fff1f2', stroke: '#f43f5e', text: '#9f1239' },
    untested: { fill: '#f9fafb', stroke: '#d1d5db', text: '#374151' },
    root: { fill: '#4f46e5', stroke: '#4338ca', text: '#ffffff' },
    sub: { fill: '#ffffff', stroke: '#e5e7eb', text: '#4b5563' },
    edge: '#a5b4c8', bg: '#ffffff', bubble: '#e5e7eb', bubbleText: '#374151',
  },
  dark: {
    strong: { fill: '#052e22', stroke: '#10b981', text: '#a7f3d0' },
    good: { fill: '#082f49', stroke: '#0ea5e9', text: '#bae6fd' },
    shaky: { fill: '#2b1d06', stroke: '#f59e0b', text: '#fde68a' },
    weak: { fill: '#3b0a14', stroke: '#f43f5e', text: '#fecdd3' },
    untested: { fill: '#1f2937', stroke: '#4b5563', text: '#e5e7eb' },
    root: { fill: '#4f46e5', stroke: '#6366f1', text: '#ffffff' },
    sub: { fill: '#111827', stroke: '#374151', text: '#d1d5db' },
    edge: '#4b5563', bg: '#0b0f19', bubble: '#374151', bubbleText: '#e5e7eb',
  },
};

const short = (s: string) => (s.length > MAX_LABEL ? `${s.slice(0, MAX_LABEL - 1)}…` : s);

function useDark() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  return dark;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, weight: number) {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * 7.5;
  measureCtx.font = `${weight} 13px ${FONT}`;
  return measureCtx.measureText(text).width;
}

function buildTree(subject: SubjectMastery): MapNode {
  return {
    id: 'root',
    label: subject.name,
    kind: 'root',
    children: subject.chapters.map((c, ci) => ({
      id: `c${ci}`,
      label: c.name,
      kind: 'chapter' as const,
      status: c.status,
      children: c.topics.map((t, ti) => ({
        id: `c${ci}t${ti}`,
        label: t.topic,
        kind: 'topic' as const,
        status: t.status,
        topic: t,
        chapter: c.name,
        children: t.subtopics.map((s, si) => ({
          id: `c${ci}t${ti}s${si}`,
          label: s,
          kind: 'sub' as const,
          chapter: c.name,
          parentTopic: t.topic,
          children: [],
        })),
      })),
    })),
  };
}

function layout(root: MapNode, open: Set<string>): { placed: Placed[]; edges: [Placed, Placed][]; width: number; height: number } {
  // Column widths from the widest visible node at each depth.
  const widths: number[] = [];
  const nodeWidth = (n: MapNode) =>
    Math.ceil(textWidth(short(n.label), n.kind === 'root' || n.kind === 'chapter' ? 600 : 500)) + 28;
  const visit = (n: MapNode, depth: number) => {
    widths[depth] = Math.max(widths[depth] ?? 0, nodeWidth(n) + (n.children.length ? TOGGLE : 0));
    if (open.has(n.id)) n.children.forEach(c => visit(c, depth + 1));
  };
  visit(root, 0);
  const colX = [0];
  widths.forEach((w, i) => { colX[i + 1] = colX[i] + w + COL_GAP; });

  const placed: Placed[] = [];
  const edges: [Placed, Placed][] = [];
  let cursor = 0;
  const place = (n: MapNode, depth: number): Placed => {
    const isOpen = open.has(n.id) && n.children.length > 0;
    const kids = isOpen ? n.children.map(c => place(c, depth + 1)) : [];
    let y: number;
    if (kids.length) {
      y = (kids[0].y + kids[kids.length - 1].y) / 2;
    } else {
      y = cursor;
      cursor += NODE_H + ROW_GAP;
    }
    const p: Placed = { node: n, x: colX[depth], y, w: nodeWidth(n), depth, open: isOpen };
    placed.push(p);
    kids.forEach(k => edges.push([p, k]));
    return p;
  };
  place(root, 0);
  const width = Math.max(...placed.map(p => p.x + p.w + (p.node.children.length ? TOGGLE : 0)));
  return { placed, edges, width, height: Math.max(cursor - ROW_GAP, NODE_H) };
}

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
  const dark = useDark();
  const paint = PALETTE[dark ? 'dark' : 'light'];
  const [subject, setSubject] = useState<SubjectMastery | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mapping, setMapping] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [showSources, setShowSources] = useState(false);
  const tried = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const fitted = useRef<MapNode | null>(null);
  const touched = useRef(false); // the student moved or zoomed the map themself

  const load = useCallback(async () => {
    try {
      const { subjects } = await getMastery(subjectId);
      setSubject(subjects[0] ?? null);
      setError(null);
      return subjects[0] ?? null;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the mind map.");
      return null;
    }
  }, [subjectId]);

  const remap = useCallback(async () => {
    setMapping(true);
    try {
      await mapChapters(subjectId);
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't make the mind map.", 'error');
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
  const setOpen = useCallback((change: (ids: Set<string>) => Set<string>) => {
    setOpenState({ tree, ids: change(open) });
  }, [tree, open]);

  const shape = useMemo(() => (tree ? layout(tree, open) : null), [tree, open]);
  const byId = useMemo(() => new Map(shape?.placed.map(p => [p.node.id, p]) ?? []), [shape]);

  const fit = useCallback(() => {
    if (!shape || !box.current) return;
    const { clientWidth: w, clientHeight: h } = box.current;
    const pad = 40;
    const k = Math.min(1.15, Math.max(0.3, Math.min((w - pad * 2) / shape.width, (h - pad * 2) / shape.height)));
    setView({ k, x: (w - shape.width * k) / 2, y: (h - shape.height * k) / 2 });
  }, [shape]);

  // Fit each new map to the screen once; opening and closing branches keeps the view.
  useLayoutEffect(() => {
    if (shape && tree && fitted.current !== tree && box.current) {
      fitted.current = tree;
      touched.current = false;
      fit();
    }
  }, [shape, tree, fit]);

  // Refit when the box changes size (window resized, phone turned), unless they moved the map.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => { if (!touched.current) fit(); });
    observer.observe(el);
    return () => observer.disconnect();
  }, [fit]);

  const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
    touched.current = true;
    setView(v => {
      const rect = box.current?.getBoundingClientRect();
      const px = cx ?? (rect ? rect.width / 2 : 0);
      const py = cy ?? (rect ? rect.height / 2 : 0);
      const k = Math.min(2.5, Math.max(0.25, v.k * factor));
      return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
    });
  }, []);

  // Wheel zooms around the pointer (a non-passive listener, so the page doesn't scroll).
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - rect.left, e.clientY - rect.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt, shape]);

  const toggle = (id: string) => {
    setOpen(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => {
    if (!tree) return;
    const all = new Set<string>();
    const walk = (n: MapNode) => { if (n.children.length) { all.add(n.id); n.children.forEach(walk); } };
    walk(tree);
    setOpen(() => all);
  };
  const collapseAll = () => setOpen(() => new Set(['root']));

  const download = async () => {
    if (!svg.current || !shape) return;
    const pad = 32;
    const scale = 2;
    const clone = svg.current.cloneNode(true) as SVGSVGElement;
    const w = shape.width + pad * 2;
    const h = shape.height + pad * 2;
    clone.setAttribute('width', String(w * scale));
    clone.setAttribute('height', String(h * scale));
    clone.setAttribute('viewBox', `${-pad} ${-pad} ${w} ${h}`);
    clone.querySelector('[data-viewport]')?.setAttribute('transform', '');
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('x', String(-pad)); bg.setAttribute('y', String(-pad));
    bg.setAttribute('width', String(w)); bg.setAttribute('height', String(h));
    bg.setAttribute('fill', paint.bg);
    clone.insertBefore(bg, clone.firstChild);
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }));
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = reject; img.src = url; });
      const canvas = document.createElement('canvas');
      canvas.width = w * scale;
      canvas.height = h * scale;
      canvas.getContext('2d')?.drawImage(img, 0, 0);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `${subjectName.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Subject'} mind map.png`;
      a.click();
    } catch {
      notify("Couldn't save the picture.", 'error');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest('[data-node]')) return;
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) { d.moved = true; touched.current = true; }
    setView(v => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
  };
  const onPointerUp = () => {
    if (drag.current && !drag.current.moved) setSelected(null);
    drag.current = null;
  };

  const choose = (p: Placed) => {
    if (p.node.kind === 'root') { toggle('root'); return; }
    setSelected(p.node.id);
    if (p.node.children.length && !p.open) toggle(p.node.id);
  };

  const askNova = (message: string) => window.dispatchEvent(new CustomEvent('open-tutor', { detail: { message } }));

  // States -----------------------------------------------------------------------------------

  if (error) {
    return <Notice title="Couldn't load the mind map" body={error} action={<button onClick={() => load()} className="text-sm font-medium text-primary-600 hover:underline">Try again</button>} />;
  }
  if (!subject) {
    return <div className="flex h-64 items-center justify-center text-sm text-gray-500"><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading…</div>;
  }
  if (!subject.has_notes && !subject.has_outline) {
    return (
      <Notice
        title="No notes yet"
        body="Upload lecture PDFs, slides or recordings to this subject. The mind map of its chapters, topics and subtopics is made from them."
        action={<button onClick={onUpload} className="rounded-lg bg-primary-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-500">Upload notes</button>}
      />
    );
  }
  if (!subject.has_outline || !shape) {
    return (
      <Notice
        title={mapping ? 'Reading your notes…' : 'No mind map yet'}
        body={mapping ? 'Finding the chapters, topics and subtopics. This takes about half a minute.' : 'Make a mind map of this subject from its notes.'}
        action={mapping ? <Loader2 className="h-5 w-5 animate-spin text-primary-600" /> : <button onClick={remap} className="rounded-lg bg-primary-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-500">Make mind map</button>}
      />
    );
  }

  const inMap = subject.sources.filter(s => s.in_map);
  const sel = selected ? byId.get(selected)?.node ?? null : null;
  const counts = subject.counts;

  return (
    <div className="flex flex-col gap-3 animate-in fade-in duration-300">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto min-w-0">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">Mind map</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Chapters, topics and subtopics from your notes, coloured by how well you know them.
          </p>
        </div>
        {subject.sources.length > 0 && <div className="relative">
          <button
            onClick={() => setShowSources(s => !s)}
            aria-expanded={showSources}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-white/10 dark:text-gray-200 dark:hover:bg-white/[.05]"
          >
            <FileText className="h-3.5 w-3.5" /> {inMap.length} source{inMap.length === 1 ? '' : 's'}
          </button>
          {showSources && (
            <div className="absolute right-0 z-20 mt-1 w-72 rounded-lg border border-gray-200 bg-white p-2 shadow-xl dark:border-white/10 dark:bg-gray-900">
              <p className="px-1 pb-1 text-[11px] font-medium text-gray-500">Made from</p>
              <ul className="max-h-60 overflow-y-auto">
                {subject.sources.map(s => (
                  <li key={s.id} className="flex items-center gap-2 rounded px-1 py-1 text-xs text-gray-700 dark:text-gray-200">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                    <span className="min-w-0 flex-1 truncate" title={s.filename}>{s.filename}</span>
                    {!s.in_map && <span className="shrink-0 text-[10px] text-amber-600">not in map yet</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>}
        {subject.has_notes && <button
          onClick={remap}
          disabled={mapping}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:opacity-60',
            subject.outline_stale
              ? 'bg-primary-600 text-white hover:bg-primary-500'
              : 'border border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-white/10 dark:text-gray-200 dark:hover:bg-white/[.05]',
          )}
        >
          <RefreshCw className={cn('h-3.5 w-3.5', mapping && 'animate-spin')} />
          {mapping ? 'Updating…' : subject.outline_stale ? 'New notes: update map' : 'Remake map'}
        </button>}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400">
        {(['strong', 'good', 'shaky', 'weak', 'untested'] as MasteryStatus[]).map(s => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm border" style={{ background: paint[s].fill, borderColor: paint[s].stroke }} aria-hidden="true" />
            {LEVEL[s]} <span className="font-mono tabular-nums">{counts[s] ?? 0}</span>
          </span>
        ))}
        <span className="hidden sm:inline">· Click a topic for practice · drag to move · scroll to zoom</span>
      </div>

      {/* Canvas */}
      <div
        ref={box}
        className="relative h-[68vh] min-h-[420px] touch-none select-none overflow-hidden rounded-xl border border-gray-200 bg-gray-50/60 dark:border-white/[.08] dark:bg-[#0b0f19]"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { drag.current = null; }}
        style={{ cursor: drag.current ? 'grabbing' : 'grab' }}
      >
        <svg ref={svg} xmlns="http://www.w3.org/2000/svg" className="h-full w-full" role="tree" aria-label={`Mind map of ${subjectName}`}>
          <g data-viewport transform={`translate(${view.x} ${view.y}) scale(${view.k})`} fontFamily={FONT}>
            {shape.edges.map(([a, b]) => {
              const x1 = a.x + a.w + (a.node.children.length ? TOGGLE : 0);
              const y1 = a.y + NODE_H / 2;
              const x2 = b.x;
              const y2 = b.y + NODE_H / 2;
              const mid = (x1 + x2) / 2;
              return <path key={`${a.node.id}-${b.node.id}`} d={`M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`} fill="none" stroke={paint.edge} strokeWidth={1.4} />;
            })}
            {shape.placed.map(p => {
              const n = p.node;
              const colors = n.kind === 'root' ? paint.root : n.kind === 'sub' ? paint.sub : paint[n.status ?? 'untested'];
              const isSel = selected === n.id;
              const bold = n.kind === 'root' || n.kind === 'chapter';
              return (
                <g key={n.id} data-node transform={`translate(${p.x} ${p.y})`}>
                  <g
                    role="treeitem"
                    aria-expanded={n.children.length ? p.open : undefined}
                    aria-label={n.status ? `${n.label}, ${LEVEL[n.status]}` : n.label}
                    tabIndex={0}
                    onClick={() => choose(p)}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(p); } }}
                    style={{ cursor: 'pointer', outline: 'none' }}
                  >
                    <title>{n.label}</title>
                    <rect
                      width={p.w}
                      height={NODE_H}
                      rx={n.kind === 'sub' ? 18 : 8}
                      fill={colors.fill}
                      stroke={isSel ? (dark ? '#a5b4fc' : '#4f46e5') : colors.stroke}
                      strokeWidth={isSel ? 2.5 : n.kind === 'sub' ? 1 : 1.4}
                    />
                    {n.kind === 'topic' && n.topic && n.topic.attempts > 0 && (
                      <rect x={6} y={NODE_H - 6} width={Math.max(4, (p.w - 12) * n.topic.score)} height={2.5} rx={1.25} fill={colors.stroke} opacity={0.8} />
                    )}
                    <text x={14} y={NODE_H / 2} dominantBaseline="central" fontSize={13} fontWeight={bold ? 600 : 500} fill={colors.text}>
                      {short(n.label)}
                    </text>
                  </g>
                  {n.children.length > 0 && (
                    <g
                      role="button"
                      aria-label={p.open ? `Close ${n.label}` : `Open ${n.label} (${n.children.length})`}
                      tabIndex={0}
                      onClick={() => toggle(n.id)}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(n.id); } }}
                      transform={`translate(${p.w + TOGGLE / 2 + 2} ${NODE_H / 2})`}
                      style={{ cursor: 'pointer' }}
                    >
                      <circle r={9} fill={paint.bubble} />
                      <text textAnchor="middle" dominantBaseline="central" fontSize={p.open ? 12 : 10} fontWeight={700} fill={paint.bubbleText}>
                        {p.open ? '‹' : n.children.length}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>

        {/* Zoom and view controls */}
        <div className="absolute bottom-3 right-3 flex flex-col gap-1.5" onPointerDown={e => e.stopPropagation()}>
          {[
            { label: 'Open everything', icon: ChevronsUpDown, run: expandAll },
            { label: 'Close everything', icon: ChevronsDownUp, run: collapseAll },
            { label: 'Fit to screen', icon: Maximize2, run: () => { touched.current = false; fit(); } },
            { label: 'Zoom in', icon: Plus, run: () => zoomAt(1.2) },
            { label: 'Zoom out', icon: Minus, run: () => zoomAt(1 / 1.2) },
            { label: 'Download as picture', icon: Download, run: download },
          ].map(b => (
            <button
              key={b.label}
              onClick={b.run}
              title={b.label}
              aria-label={b.label}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 shadow-sm hover:bg-gray-50 dark:border-white/10 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              <b.icon className="h-4 w-4" />
            </button>
          ))}
        </div>

        {mapping && (
          <div className="absolute left-3 top-3 inline-flex items-center gap-2 rounded-lg bg-white/90 px-3 py-1.5 text-xs text-gray-600 shadow dark:bg-gray-900/90 dark:text-gray-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading your notes…
          </div>
        )}

        {/* What to do with the chosen node */}
        {sel && sel.kind !== 'root' && (
          <div
            className="absolute left-3 top-3 w-[min(20rem,calc(100%-4.5rem))] rounded-xl border border-gray-200 bg-white p-3.5 shadow-xl dark:border-white/10 dark:bg-gray-900"
            onPointerDown={e => e.stopPropagation()}
          >
            <div className="mb-2 flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  {sel.kind === 'chapter' ? 'Chapter' : sel.kind === 'topic' ? sel.chapter : `${sel.chapter} › ${sel.parentTopic}`}
                </p>
                <h3 className="text-sm font-semibold leading-snug text-gray-900 dark:text-white">{sel.label}</h3>
              </div>
              <button onClick={() => setSelected(null)} aria-label="Close" className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/10">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <NodeFacts node={sel} subject={subject} paint={paint} />
            <div className="mt-3 flex flex-wrap gap-1.5">
              {(() => {
                const focus = sel.kind === 'sub' ? `${sel.parentTopic}: ${sel.label}` : sel.label;
                return (
                  <>
                    <button onClick={() => onPractise(focus)} className="rounded-lg bg-primary-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-primary-500">Practise</button>
                    <button
                      onClick={() => askNova(sel.kind === 'chapter'
                        ? `Give me a short overview of the chapter "${sel.label}" in ${subjectName}, with its key ideas.`
                        : `Explain "${focus}" (${subjectName}) simply, with an example.`)}
                      className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-white/10 dark:text-gray-200 dark:hover:bg-white/[.05]"
                    >
                      Ask Nova
                    </button>
                    <button onClick={() => onSummary(focus)} className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-white/10 dark:text-gray-200 dark:hover:bg-white/[.05]">
                      Summary
                    </button>
                  </>
                );
              })()}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const NodeFacts: React.FC<{ node: MapNode; subject: SubjectMastery; paint: typeof PALETTE.light }> = ({ node, subject, paint }) => {
  if (node.kind === 'sub') {
    return <p className="text-xs text-gray-600 dark:text-gray-300">Part of <strong>{node.parentTopic}</strong>. Practise or ask Nova to go deeper.</p>;
  }
  const status = node.status ?? 'untested';
  const chip = (
    <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ background: paint[status].fill, color: paint[status].text, boxShadow: `inset 0 0 0 1px ${paint[status].stroke}` }}>
      {LEVEL[status]}
    </span>
  );
  if (node.kind === 'chapter') {
    const chapter = subject.chapters.find(c => c.name === node.label);
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
        {chip}
        {chapter && <span>{chapter.tested} of {chapter.total} topics tested{chapter.tested ? ` · ${Math.round(chapter.score * 100)}% right lately` : ''}</span>}
      </div>
    );
  }
  const t = node.topic;
  if (!t) return chip;
  return (
    <div className="space-y-1.5 text-xs text-gray-600 dark:text-gray-300">
      <div className="flex flex-wrap items-center gap-2">
        {chip}
        {t.attempts > 0
          ? <span>{Math.round(t.score * 100)}% of your last {Math.min(t.attempts, 5)} answers right</span>
          : <span>Not asked in a quiz or exam yet</span>}
      </div>
      {t.attempts > 0 && (
        <p>
          {t.correct} of {t.attempts} right overall
          {t.streak > 1 ? ` · ${t.streak} in a row` : ''}
          {t.trend !== 'steady' ? ` · ${t.trend}` : ''}
          {t.fixed ? ' · weak point fixed' : ''}
        </p>
      )}
      {t.subtopics.length > 0 && <p className="text-gray-500 dark:text-gray-400">Covers {t.subtopics.join(', ')}.</p>}
    </div>
  );
};

const Notice: React.FC<{ title: string; body: string; action?: React.ReactNode }> = ({ title, body, action }) => (
  <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-gray-300 px-6 py-16 text-center dark:border-white/10">
    <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{title}</h3>
    <p className="max-w-md text-sm text-gray-500 dark:text-gray-400">{body}</p>
    {action}
  </div>
);
