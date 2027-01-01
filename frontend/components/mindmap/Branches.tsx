import React from 'react';
import { DOT_AT, FONT, FONT_SIZE, LEVEL, MapLayout, NODE_H, Placed, rightOf, short, stateOf, textAt, TOGGLE, weightOf } from './tree';
import { Ink } from './useInk';

const mid = NODE_H / 2;
const RING = 'opacity-0 group-focus-visible:opacity-100';

const activate = (run: () => void) => ({
  onClick: run,
  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); } },
});

/** One part of the map: a small dot for how well it is known, its name, and a way to open it further. */
const Part: React.FC<{ part: Placed; ink: Ink; selected: boolean; onChoose: () => void; onToggle: () => void }> = ({ part, ink, selected, onChoose, onToggle }) => {
  const { node, w, open } = part;
  const state = node.status && stateOf(node.status);
  const cx = w + TOGGLE / 2 - 4;
  return (
    <g data-node transform={`translate(${part.x} ${part.y})`}>
      {selected && <rect width={w} height={NODE_H} rx={8} fill={ink.hollow} fillOpacity={.18} />}
      <g
        role="treeitem" tabIndex={0} aria-selected={selected} aria-expanded={node.children.length ? open : undefined}
        aria-label={node.status ? `${node.label}, ${LEVEL[node.status]}` : node.label}
        className="group cursor-pointer outline-none" {...activate(onChoose)}
      >
        <title>{node.label}</title>
        <rect width={w} height={NODE_H} rx={8} fill="transparent" />
        {state && (
          <circle cx={DOT_AT} cy={mid} r={{ done: 4.5, here: 5.5, hollow: 4 }[state]}
            fill={{ done: ink.ink, here: ink.here, hollow: 'none' }[state]} stroke={state === 'hollow' ? ink.hollow : 'none'} strokeWidth={1.5} />
        )}
        <text x={textAt(node)} y={mid + 1} dominantBaseline="central" fontSize={FONT_SIZE} fontWeight={weightOf(node.kind)} fill={node.kind === 'sub' ? ink.muted : ink.ink}>
          {short(node.label)}
        </text>
        <rect x={1} y={1} width={w - 2} height={NODE_H - 2} rx={8} fill="none" stroke={ink.ink} strokeWidth={2} className={RING} opacity={0} />
      </g>
      {node.children.length > 0 && (
        <g role="button" tabIndex={0} aria-label={open ? `Close ${node.label}` : `Open ${node.label} (${node.children.length})`} className="group cursor-pointer outline-none" {...activate(onToggle)}>
          <rect x={w} width={TOGGLE} height={NODE_H} fill="transparent" />
          <circle cx={cx} cy={mid} r={14} fill="none" stroke={ink.ink} strokeWidth={2} className={RING} opacity={0} />
          {open
            ? <path d={`M${cx + 2.5} ${mid - 5} l-5 5 l5 5`} fill="none" stroke={ink.muted} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
            : <text x={cx} y={mid + 1} textAnchor="middle" dominantBaseline="central" fontSize={15} fill={ink.muted}>+{node.children.length}</text>}
        </g>
      )}
    </g>
  );
};

/** The map itself: thin lines that branch from the subject to its chapters and topics. */
export const Branches: React.FC<{
  svgRef: React.RefObject<SVGSVGElement | null>;
  shape: MapLayout; view: { x: number; y: number; k: number }; ink: Ink; label: string;
  selected: string | null; onChoose: (part: Placed) => void; onToggle: (id: string) => void;
}> = ({ svgRef, shape, view, ink, label, selected, onChoose, onToggle }) => (
  <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" className="h-full w-full" role="tree" aria-label={label}>
    <g data-viewport transform={`translate(${view.x} ${view.y}) scale(${view.k})`} fontFamily={FONT}>
      {shape.edges.map(([a, b]) => {
        const x = rightOf(a), y1 = a.y + mid, y2 = b.y + mid;
        const bend = (x + b.x) / 2;
        return <path key={b.node.id} d={`M${x} ${y1} C${bend} ${y1} ${bend} ${y2} ${b.x} ${y2}`} fill="none" stroke={ink.hollow} strokeOpacity={.5} strokeWidth={1.5} />;
      })}
      {shape.placed.map(p => <Part key={p.node.id} part={p} ink={ink} selected={selected === p.node.id} onChoose={() => onChoose(p)} onToggle={() => onToggle(p.node.id)} />)}
    </g>
  </svg>
);
