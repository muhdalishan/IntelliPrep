import { MasteryStatus, SubjectMastery, TopicMastery } from '../../services/masteryService';

// The subject as a tree, and where each part of it goes on the map.

export interface MapNode {
  id: string;
  label: string;
  kind: 'root' | 'chapter' | 'topic' | 'sub';
  status?: MasteryStatus;
  topic?: TopicMastery;
  chapter?: string;
  parentTopic?: string;
  children: MapNode[];
}

export interface Placed {
  node: MapNode;
  x: number;
  y: number;
  /** The dot and name, without the open and close button after them. */
  w: number;
  open: boolean;
}

export interface MapLayout { placed: Placed[]; edges: [Placed, Placed][]; width: number; height: number }

export const LEVEL: Record<MasteryStatus, string> = {
  strong: 'Strong', good: 'Good', shaky: 'Shaky', weak: 'Weak', untested: 'Not tested',
};

/** The three states every line of topics shows: learned, needs work, still to come. */
export const stateOf = (status: MasteryStatus): 'done' | 'here' | 'hollow' =>
  (status === 'strong' || status === 'good' ? 'done' : status === 'untested' ? 'hollow' : 'here');

export const FONT = '"Gabarito Variable", system-ui, sans-serif';
export const FONT_SIZE = 16;
export const NODE_H = 36;
/** The open and close button after a part with children. */
export const TOGGLE = 32;
/** The middle of the dot, from the part's left edge. */
export const DOT_AT = 14;
const ROW_GAP = 6;
const COL_GAP = 48;
const PAD = 10;
const MAX_LABEL = 44;

export const short = (s: string) => (s.length > MAX_LABEL ? `${s.slice(0, MAX_LABEL - 1)}…` : s);
export const weightOf = (kind: MapNode['kind']) => (kind === 'root' || kind === 'chapter' ? 500 : 400);
/** Where the name starts: after the dot, if there is one. */
export const textAt = (node: MapNode) => (node.status ? DOT_AT + 12 : PAD);
/** Where the open and close button ends. */
export const rightOf = (p: Placed) => p.x + p.w + (p.node.children.length ? TOGGLE : 0);

let ruler: CanvasRenderingContext2D | null = null;
const textWidth = (text: string, weight: number) => {
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return text.length * 9;
  ruler.font = `${weight} ${FONT_SIZE}px ${FONT}`;
  return ruler.measureText(text).width;
};

export const buildTree = (subject: SubjectMastery): MapNode => ({
  id: 'root',
  label: subject.name,
  kind: 'root',
  children: subject.chapters.map((c, ci) => ({
    id: `c${ci}`,
    label: c.name,
    kind: 'chapter',
    status: c.status,
    children: c.topics.map((t, ti) => ({
      id: `c${ci}t${ti}`,
      label: t.topic,
      kind: 'topic',
      status: t.status,
      topic: t,
      chapter: c.name,
      children: t.subtopics.map((s, si) => ({
        id: `c${ci}t${ti}s${si}`, label: s, kind: 'sub', chapter: c.name, parentTopic: t.topic, children: [],
      })),
    })),
  })),
});

/** Every part that can be opened. */
export const openable = (root: MapNode): string[] => (root.children.length ? [root.id, ...root.children.flatMap(openable)] : []);

export const layout = (root: MapNode, open: Set<string>): MapLayout => {
  // Column widths from the widest visible node at each depth.
  const widths: number[] = [];
  const nodeWidth = (n: MapNode) => Math.ceil(textWidth(short(n.label), weightOf(n.kind))) + textAt(n) + PAD;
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
    const p: Placed = { node: n, x: colX[depth], y, w: nodeWidth(n), open: isOpen };
    placed.push(p);
    kids.forEach(k => edges.push([p, k]));
    return p;
  };
  place(root, 0);
  return { placed, edges, width: Math.max(...placed.map(rightOf)), height: Math.max(cursor - ROW_GAP, NODE_H) };
};
