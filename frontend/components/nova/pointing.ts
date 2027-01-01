// What is under the pointer, as plain words Ollie can explain. Form fields, anything marked
// data-private, and Ollie's own panel are never read.

export interface Pointed {
  text: string;
  /** Changes when something else is pointed at. */
  key: string;
  /** What to outline. Empty for selected text, which already shows. */
  parts: Element[];
  heading: string;
  /** Only a picture is here: this is drawn small and sent too. */
  picture?: HTMLImageElement | HTMLCanvasElement;
}

const MOST = 700;
/** Ollie's own parts carry this attribute. */
const NOVA = '[data-nova-ui]';
const FIELDS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';
const SECRET = `${FIELDS}, [data-private], ${NOVA}`;
const HEADINGS = 'h1, h2, h3, h4, h5, h6';
const ANSWERS = '[role="radiogroup"][aria-label="Options"], [role="group"][aria-label="Answers"]';
const BLOCKS = `p, li, tr, dt, dd, blockquote, pre, figcaption, caption, summary, label, button, a, [role="button"], [role="listitem"], [role="row"], [role="option"], [data-question], ${HEADINGS}`;
const INLINE = /^(inline|contents)/;

/** The parent, also out of a shadow root: Word files and slides are shown inside one. */
const above = (el: Element): Element | null => {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
};
const closest = (el: Element, selector: string): Element | null => {
  for (let at: Element | null = el; at; at = above(at)) if (at.matches(selector)) return at;
  return null;
};

const tidy = (text: string) => text.replace(/[^\S\n]+/g, ' ').replace(/ ?\n\s*/g, '\n').trim();
const clip = (text: string, most = MOST) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text);

/** The words a student can see, and no others: hidden parts, like a flashcard's other side, are left out. */
const words = (root: Element, most = MOST + 1): string => {
  let out = '';
  const read = (node: Node) => {
    if (out.length > most) return;
    if (node instanceof Text) { out += node.data; return; }
    if (!(node instanceof Element) || node.matches(SECRET)) return;
    if (node.matches('.katex')) {
      // Maths is on the page twice; the source it was written from says it once.
      out += ` ${node.querySelector('annotation')?.textContent ?? node.textContent ?? ''} `;
      return;
    }
    if (node.matches('br')) { out += '\n'; return; }
    if (node.matches('[aria-hidden="true"], script, style, title, defs')) return;
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return;
    const apart = !INLINE.test(style.display);
    if (apart) out += '\n';
    node.childNodes.forEach(read);
    if (apart) out += '\n';
  };
  read(root);
  return tidy(out);
};

const named = (el: Element) => tidy(el.getAttribute('aria-label') ?? el.getAttribute('title') ?? el.getAttribute('alt') ?? '');

/** Too big to be one thing the student means. */
const huge = (el: Element) => {
  const { width, height } = el.getBoundingClientRect();
  return width * height > innerWidth * innerHeight * .6;
};

/** The heading this sits under. */
const headingOf = (el: Element): string => {
  for (let at: Element | null = el; at && at !== document.body; at = above(at)) {
    for (let before = at.previousElementSibling; before; before = before.previousElementSibling) {
      const found = before.matches(HEADINGS) ? before : [...before.querySelectorAll(HEADINGS)].pop();
      if (found && !closest(found, SECRET)) return clip(words(found, 160), 120);
    }
  }
  return '';
};

const make = (text: string, parts: Element[], extra: Partial<Pointed> = {}): Pointed | null =>
  (text ? { text: clip(text), key: clip(text), parts, heading: headingOf(parts[0]), ...extra } : null);

/** A heading stands for its section: itself and what follows, up to the next one. */
const section = (heading: Element): Pointed | null => {
  const parts = [heading];
  let text = words(heading);
  const level = Number(heading.tagName[1]);
  const ends = (el: Element) => [el, ...el.querySelectorAll(HEADINGS)].some(h => h.matches(HEADINGS) && Number(h.tagName[1]) <= level);
  // The text may sit beside the heading or beside the box the heading is in.
  for (let at: Element | null = heading, climbs = 0; at && climbs < 3 && parts.length === 1; at = at.parentElement, climbs++) {
    for (let next = at.nextElementSibling; next && text.length < MOST && !ends(next); next = next.nextElementSibling) {
      const more = words(next, MOST - text.length);
      if (more) { text += `\n${more}`; parts.push(next); }
    }
  }
  return make(text, parts);
};

/** An answer is explained with its question and the other answers. */
const question = (answers: Element): Pointed | null => {
  for (let at: Element | null = answers, climbs = 0; at && climbs < 4; at = at.parentElement, climbs++) {
    for (let before = at.previousElementSibling; before; before = before.previousElementSibling) {
      const asked = before.matches(HEADINGS) ? before : before.querySelector(HEADINGS);
      if (asked) return make(`${words(asked)}\nOptions:\n${words(answers)}`, [asked, answers]);
    }
  }
  return make(words(answers), [answers]);
};

/** The lines around the point on a PDF page, which has no paragraphs of its own. */
const pdfLines = (page: Element, x: number, y: number): Pointed | null => {
  const spans = [...page.querySelectorAll('.textLayer span')].filter(s => !s.childElementCount && s.textContent?.trim())
    .map(el => ({ el, box: el.getBoundingClientRect() })).filter(s => s.box.height > 0);
  const away = ({ box }: { box: DOMRect }) => Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom) * 2);
  const near = spans.reduce<(typeof spans)[number] | null>((best, s) => (!best || away(s) < away(best) ? s : best), null);
  if (!near || away(near) > near.box.height * 2.5) return null;
  let { top, bottom, left, right } = near.box;
  const gap = near.box.height * .8;
  const inside = new Set([near]);
  // Grows line by line while the lines are close together and in the same column.
  for (let grew = true, length = 0; grew && length < MOST;) {
    grew = false;
    for (const s of spans) {
      const { box } = s;
      if (inside.has(s) || box.top > bottom + gap || box.bottom < top - gap || box.left > right + gap || box.right < left - gap) continue;
      inside.add(s);
      length += s.el.textContent!.length;
      top = Math.min(top, box.top); bottom = Math.max(bottom, box.bottom); left = Math.min(left, box.left); right = Math.max(right, box.right);
      grew = true;
      if (length >= MOST) break;
    }
  }
  const lines = spans.filter(s => inside.has(s));
  return make(tidy(lines.map(s => s.el.textContent).join(' ')), lines.map(s => s.el), { heading: '' });
};

const picture = (el: HTMLImageElement | HTMLCanvasElement, x: number, y: number): Pointed => {
  const box = el.getBoundingClientRect();
  // A drawing is big and only part of it is sent, so another part of it counts as something else.
  const where = el instanceof HTMLCanvasElement ? `${Math.round((x - box.left) / 120)},${Math.round((y - box.top) / 120)}` : el.currentSrc;
  const text = named(el) || 'A picture';
  return { text, key: `${text} ${where}`, parts: [el], heading: headingOf(el), picture: el };
};

/** In one very long block, the paragraph at the point. */
const paragraphAt = (block: Element, x: number, y: number): string => {
  const caret = document.caretRangeFromPoint?.(x, y);
  const node = caret?.startContainer;
  if (!caret || !(node instanceof Text) || !block.contains(node) || (node.parentElement && closest(node.parentElement, SECRET))) return words(block);
  const before = node.data.lastIndexOf('\n\n', caret.startOffset), after = node.data.indexOf('\n\n', caret.startOffset);
  const start = Math.max(before, caret.startOffset - MOST / 2, 0);
  return tidy(node.data.slice(start, after < 0 ? undefined : after));
};

const selected = (root: Document | ShadowRoot): Pointed | null => {
  // Inside a shadow root only Chrome can say what is selected.
  const ask = root as (Document | ShadowRoot) & { getSelection?: () => Selection | null };
  const selection = ask.getSelection?.();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const within = range.commonAncestorContainer;
  const holder = within instanceof Element ? within : within.parentElement;
  if (!holder || closest(holder, SECRET)) return null;
  const copy = range.cloneContents();
  copy.querySelectorAll(`${SECRET}, script, style, .katex-html, .katex-mathml semantics > :not(annotation)`).forEach(el => el.remove());
  const text = clip(tidy(copy.textContent ?? ''));
  return text.length > 1 ? { text, key: `selected ${text}`, parts: [], heading: headingOf(holder) } : null;
};

const hitAt = (x: number, y: number): Element | null => {
  let root: Document | ShadowRoot = document;
  for (;;) {
    const hit: Element | undefined = root.elementsFromPoint(x, y).find(el => !closest(el, NOVA));
    if (!hit?.shadowRoot || hit.shadowRoot === root) return hit ?? null;
    root = hit.shadowRoot;
  }
};

const drawn = (hit: SVGElement): Pointed | null => {
  const svg = hit instanceof SVGSVGElement ? hit : hit.ownerSVGElement;
  const node = hit.closest('[role="treeitem"], [data-node], [aria-label]');
  if (node && node !== svg) return make(named(node) || words(node), [node]);
  if (!svg || svg.matches('[aria-hidden="true"]') || svg.getBoundingClientRect().width < 60) return null;
  return make(tidy([named(svg), words(svg)].join('\n')), [svg]);
};

export const pointedAt = (x: number, y: number): Pointed | null => {
  // The admin panel is full of other students' names and emails.
  if (location.pathname.startsWith('/admin')) return null;
  let hit = hitAt(x, y);
  const root = hit?.getRootNode();
  const chosen = selected(document) ?? (root instanceof ShadowRoot ? selected(root) : null);
  if (chosen) return chosen;
  if (!hit || closest(hit, SECRET)) return null;

  const page = hit.closest('.pdfViewer .page');
  if (page) {
    const canvas = page.querySelector('canvas');
    return pdfLines(page, x, y) ?? (canvas && picture(canvas, x, y));
  }
  if (hit instanceof SVGElement) {
    const found = drawn(hit);
    if (found) return found;
    // An icon: what matters is the thing it is on.
    hit = (hit.ownerSVGElement ?? hit).parentElement;
    if (!hit) return null;
  }
  if (hit instanceof HTMLImageElement || hit instanceof HTMLCanvasElement) return picture(hit, x, y);

  const answers = hit.closest(ANSWERS);
  if (answers) return question(answers);
  const block = hit.closest(BLOCKS);
  if (block) {
    if (block.matches(HEADINGS) && !block.closest('li')) return section(block);
    // A list item with its own heading is one thing, like a marked question with its answer.
    const item = block.closest('li');
    const whole = item?.querySelector(HEADINGS) && !huge(item) ? item : block;
    const text = words(whole);
    const header = whole.matches('tbody tr') ? whole.closest('table')?.querySelector('thead tr') : null;
    const found = make(header ? `${words(header)}\n${text}` : text.length > MOST ? paragraphAt(whole, x, y) : text || named(whole), [whole]);
    if (found) return found;
  }
  // Plain boxes: the smallest one with a few words in it.
  for (let at: Element | null = hit; at && !huge(at); at = at.parentElement) {
    const text = words(at);
    if (text.length > 11) return make(text, [at]);
    if (named(at)) return make(named(at), [at]);
  }
  const long = hit.matches('article, div') ? paragraphAt(hit, x, y) : '';
  return long && document.caretRangeFromPoint?.(x, y)?.startContainer.parentElement === hit ? make(long, [hit]) : null;
};

/** What to outline, kept inside the area it scrolls in. */
export const outlineOf = ({ parts }: Pointed): { x: number; y: number; width: number; height: number } | null => {
  const boxes = parts.filter(p => p.isConnected).map(p => p.getBoundingClientRect());
  if (!boxes.length) return null;
  let left = Math.min(...boxes.map(b => b.left)), top = Math.min(...boxes.map(b => b.top));
  let right = Math.max(...boxes.map(b => b.right)), bottom = Math.max(...boxes.map(b => b.bottom));
  for (let at = above(parts[0]); at; at = above(at)) {
    if (!/auto|scroll|hidden/.test(getComputedStyle(at).overflowY) || at === document.body) continue;
    const view = at.getBoundingClientRect();
    left = Math.max(left, view.left); top = Math.max(top, view.top); right = Math.min(right, view.right); bottom = Math.min(bottom, view.bottom);
  }
  return right - left > 2 && bottom - top > 2 ? { x: left, y: top, width: right - left, height: bottom - top } : null;
};

const LONGEST_SIDE = 512;

/** A small JPEG of the picture, or of the part of a drawing around the point. Null when the browser forbids copying it. */
export const snap = (el: HTMLImageElement | HTMLCanvasElement, x: number, y: number): string | null => {
  const whole = el instanceof HTMLImageElement ? { width: el.naturalWidth, height: el.naturalHeight } : { width: el.width, height: el.height };
  const box = el.getBoundingClientRect();
  if (!whole.width || !whole.height || !box.width || !box.height) return null;
  const drawing = el instanceof HTMLCanvasElement;
  const scale = whole.width / box.width;
  const width = drawing ? Math.min(whole.width, LONGEST_SIDE * scale) : whole.width;
  const height = drawing ? Math.min(whole.height, LONGEST_SIDE * scale) : whole.height;
  const left = Math.max(0, Math.min(whole.width - width, (x - box.left) * scale - width / 2));
  const top = Math.max(0, Math.min(whole.height - height, (y - box.top) * scale - height / 2));
  const shrink = Math.min(1, LONGEST_SIDE / Math.max(width, height));
  const copy = document.createElement('canvas');
  copy.width = Math.max(1, Math.round(width * shrink));
  copy.height = Math.max(1, Math.round(height * shrink));
  const pen = copy.getContext('2d');
  if (!pen) return null;
  // JPEG has no see-through parts: they take the page's colour, so light ink stays readable.
  pen.fillStyle = getComputedStyle(document.body).backgroundColor;
  pen.fillRect(0, 0, copy.width, copy.height);
  try {
    pen.drawImage(el, left, top, width, height, 0, 0, copy.width, copy.height);
    return copy.toDataURL('image/jpeg', .6);
  } catch (error) {
    // A picture from another site may be shown but not copied; its description still goes.
    if (error instanceof DOMException && ['SecurityError', 'InvalidStateError'].includes(error.name)) return null;
    throw error;
  }
};

/** The page's own title, as the student sees it. */
export const pageTitle = (): string => {
  const title = document.querySelector('main h1');
  return title && !closest(title, SECRET) ? clip(words(title, 160), 120) : document.title;
};

export const pointingWords = (pointed: Pointed | null, page: string): string => [
  `[Pointing at] ${pointed ? pointed.text : 'Nothing in particular'}`,
  pointed?.heading && pointed.heading !== page && `Under: ${pointed.heading}`,
  page && `Page: ${page}`,
].filter(Boolean).join('\n');
