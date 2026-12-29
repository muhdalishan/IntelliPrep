import React from 'react';
import { FONT, FONT_SIZE, LEVEL, MapLayout, NODE_H, padOf, Placed, rightOf, short, stateOf, TOGGLE, weightOf } from './tree';
import { Ink } from './useInk';

const TUBE = 20;
const MARGIN = 5; // of dark tube around a topic's pill
const mid = NODE_H / 2;

const activate = (run: () => void) => ({
  onClick: run,
  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); } },
});

/** One part of the map: a length of tube with its name, and a round button if it opens further. */
const Part: React.FC<{ part: Placed; ink: Ink; selected: boolean; onChoose: () => void; onToggle: () => void }> = ({ part, ink, selected, onChoose, onToggle }) => {
  const { node, w, open } = part;
  const width = rightOf(part) - part.x;
  const state = node.status && stateOf(node.status);
  const pill = node.kind === 'topic' ? state : undefined;
  const cx = w + TOGGLE / 2 - 4;
  return (
    <g data-node transform={`translate(${part.x} ${part.y})`}>
      <rect width={width} height={NODE_H} rx={mid} fill={ink.tube} />
      {selected && <rect x={-5} y={-5} width={width + 10} height={NODE_H + 10} rx={mid + 5} fill="none" stroke={ink.here} strokeWidth={3} />}
      <g
        role="treeitem" tabIndex={0} aria-selected={selected} aria-expanded={node.children.length ? open : undefined}
        aria-label={node.status ? `${node.label}, ${LEVEL[node.status]}` : node.label}
        className="group cursor-pointer outline-none" {...activate(onChoose)}
      >
        <title>{node.label}</title>
        <rect width={w} height={NODE_H} rx={mid} fill="transparent" />
        {pill && (
          <rect x={MARGIN} y={MARGIN} width={w - MARGIN * 2} height={NODE_H - MARGIN * 2} rx={mid - MARGIN}
            fill={pill === 'hollow' ? ink.tube : ink[pill]} stroke={ink[pill]} strokeWidth={pill === 'hollow' ? 2 : 0} />
        )}
        <text x={padOf(node.kind)} y={mid + 1} dominantBaseline="central" fontSize={FONT_SIZE} fontWeight={weightOf(node.kind)} fill={pill && pill !== 'hollow' ? ink.on : node.kind === 'sub' ? ink.soft : ink.done}>
          {short(node.label)}
        </text>
        <rect x={2} y={2} width={w - 4} height={NODE_H - 4} rx={mid - 2} fill="none" stroke={ink.ink} strokeWidth={3} className="opacity-0 group-focus-visible:opacity-100" opacity={0} />
      </g>
      {node.children.length > 0 && (
        <g role="button" tabIndex={0} aria-label={open ? `Close ${node.label}` : `Open ${node.label} (${node.children.length})`} className="group cursor-pointer outline-none" {...activate(onToggle)}>
          <rect x={w} width={TOGGLE} height={NODE_H} fill="transparent" />
          <circle cx={cx} cy={mid} r={13} fill={state && node.kind === 'chapter' && state !== 'hollow' ? ink[state] : ink.tube} stroke={state && node.kind === 'chapter' ? ink[state] : ink.hollow} strokeWidth={2} />
          <circle cx={cx} cy={mid} r={18} fill="none" stroke={ink.done} strokeWidth={3} className="opacity-0 group-focus-visible:opacity-100" opacity={0} />
          {open
            ? <path d={`M${cx + 2.5} ${mid - 5} l-5 5 l5 5`} fill="none" stroke={state && node.kind === 'chapter' && state !== 'hollow' ? ink.on : ink.done} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            : <text x={cx} y={mid + 1} textAnchor="middle" dominantBaseline="central" fontSize={15} fill={state && node.kind === 'chapter' && state !== 'hollow' ? ink.on : ink.done}>{node.children.length}</text>}
        </g>
      )}
    </g>
  );
};

/** The map itself: one dark tube that branches from the subject to its chapters and topics. */
export const Branches: React.FC<{
  svgRef: React.RefObject<SVGSVGElement | null>;
  shape: MapLayout; view: { x: number; y: number; k: number }; ink: Ink; label: string;
  selected: string | null; onChoose: (part: Placed) => void; onToggle: (id: string) => void;
}> = ({ svgRef, shape, view, ink, label, selected, onChoose, onToggle }) => (
  <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" className="h-full w-full" role="tree" aria-label={label}>
    <g data-viewport transform={`translate(${view.x} ${view.y}) scale(${view.k})`} fontFamily={FONT}>
      {shape.edges.map(([a, b]) => {
        const x1 = rightOf(a) - mid, y1 = a.y + mid, x2 = b.x + mid, y2 = b.y + mid;
        const bend = (rightOf(a) + b.x) / 2;
        return <path key={b.node.id} d={`M${x1} ${y1} H${rightOf(a)} C${bend} ${y1} ${bend} ${y2} ${b.x} ${y2} H${x2}`} fill="none" stroke={ink.tube} strokeWidth={TUBE} strokeLinejoin="round" />;
      })}
      {shape.placed.map(p => <Part key={p.node.id} part={p} ink={ink} selected={selected === p.node.id} onChoose={() => onChoose(p)} onToggle={() => onToggle(p.node.id)} />)}
    </g>
  </svg>
);
