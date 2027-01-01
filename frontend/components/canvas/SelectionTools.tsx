import React, { useLayoutEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpToLine, Bold, ChevronDown, Copy, Trash2, Type } from 'lucide-react';
import { RowMenu } from '../RowMenu';
import { clamp, Frame, FRAMES, Item, Rect, round, STICKY_TEXT_SIZES, TEXT_SIZES } from './model';
import { Gap, Swatches, ToolButton, ToolBar, ToolWord } from './BoardTools';
import { HIGHLIGHT_COLORS, INK_COLORS, STICKY_COLORS } from './palette';
import { SetPrefs } from './prefs';
import { BoardEditor } from './useBoardEditor';
import { toolsHeight } from './useCamera';

const SIZE_NAMES = ['S', 'M', 'L', 'XL'];

/** The next size up, back to the smallest after the largest. */
const nextSize = (sizes: number[], now: number) => sizes.find(s => s > now) ?? sizes[0];
const sizeName = (sizes: number[], now: number) => SIZE_NAMES[Math.max(0, sizes.indexOf(now))];

const reframe = (item: Item, frame: Frame): Item => {
  if (item.type !== 'image') return item;
  // The polaroid adds a caption strip below the picture; keep the picture's shape.
  const strip = item.w * 0.26;
  const h = item.frame === 'polaroid' && frame !== 'polaroid' ? item.h - strip : item.frame !== 'polaroid' && frame === 'polaroid' ? item.h + strip : item.h;
  const square = frame === 'circle' ? Math.min(item.w, h) : null;
  return { ...item, frame, w: square ?? item.w, h: round(square ?? Math.max(24, h)) };
};

/** What can be done with the selected items, in a bar above or below them. `box` is on screen. */
export const SelectionTools: React.FC<{ editor: BoardEditor; box: Rect; board: { width: number; height: number }; setPrefs: SetPrefs }> = ({ editor, box, board, setPrefs }) => {
  const { selected, updateSelected, reorder, duplicate, deleteSelected } = editor;
  const [{ width, height }, setSize] = useState({ width: 0, height: 56 });
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = bar.current;
    if (el && (Math.abs(el.offsetWidth - width) > 1 || el.offsetHeight !== height)) setSize({ width: el.offsetWidth, height: el.offsetHeight });
  });

  const first = selected[0];
  const all = (type: Item['type']) => selected.every(i => i.type === type);
  const highlights = selected.every(i => i.type === 'stroke' && i.tool === 'highlighter');
  const inked = selected.every(i => i.type === 'text' || i.type === 'shape' || (i.type === 'stroke' && i.tool !== 'highlighter'));
  const written = (all('sticky') || all('text')) && (first.type === 'sticky' || first.type === 'text') ? first : null;
  const colour = 'color' in first ? first.color : undefined;
  const recolour = (value: string) => updateSelected(i => (i.type === 'image' ? i : { ...i, color: value }));

  const switchLettering = () => updateSelected(i => (i.type === 'sticky' || i.type === 'text' ? { ...i, font: i.font === 'hand' ? 'sans' : 'hand' } : i));

  const top = toolsHeight(board.width);
  const above = box.y - height - 16;
  return (
    <div
      ref={bar} className="absolute z-10 w-max max-w-[calc(100%-24px)]"
      style={{
        // Centred over the selection, but always inside the board.
        left: Math.max(12, Math.min(box.x + box.w / 2 - width / 2, board.width - width - 12)),
        top: clamp(above >= top ? above : box.y + box.h + 16, top, Math.max(top, board.height - height - 72)),
      }}
    >
      <ToolBar role="toolbar" aria-label="Selected items" className="overflow-visible max-sm:flex-wrap max-sm:justify-center max-sm:rounded-[24px]">
        {all('sticky') && <><Swatches colours={STICKY_COLORS} value={colour} onPick={value => { recolour(value); setPrefs(p => ({ ...p, sticky: value })); }} /><Gap /></>}
        {(inked || highlights) && <><Swatches colours={highlights ? HIGHLIGHT_COLORS : INK_COLORS} value={colour} onPick={recolour} /><Gap /></>}
        {written && (
          <>
            <ToolWord title="Text size" aria-label="Change text size" className="min-w-10"
              onClick={() => updateSelected(i => (i.type === 'text' ? { ...i, fontSize: nextSize(TEXT_SIZES, i.fontSize) } : i.type === 'sticky' ? { ...i, fontSize: nextSize(STICKY_TEXT_SIZES, i.fontSize ?? 18) } : i))}>
              {written.type === 'text' ? sizeName(TEXT_SIZES, written.fontSize) : sizeName(STICKY_TEXT_SIZES, written.fontSize ?? 18)}
            </ToolWord>
            {written.type === 'text' && <ToolButton label="Bold" icon={Bold} active={!!written.bold} onClick={() => updateSelected(i => (i.type === 'text' ? { ...i, bold: !i.bold } : i))} />}
          </>
        )}
        {all('shape') && first.type === 'shape' && first.kind !== 'arrow' && (
          <ToolWord onClick={() => updateSelected(i => (i.type === 'shape' ? { ...i, fill: !i.fill } : i))}>{first.fill ? 'Outline' : 'Fill'}</ToolWord>
        )}
        {all('image') && first.type === 'image' && (
          <span className="relative shrink-0">
            <select aria-label="Frame" value={first.frame} onChange={e => { const frame = e.target.value as Frame; updateSelected(i => reframe(i, frame)); }}
              className="h-[var(--control)] cursor-pointer appearance-none rounded-full bg-panel pl-3 pr-8 text-[15px] text-muted outline-offset-[-3px] hover:text-ink">
              {FRAMES.map(f => <option key={f.value} value={f.value}>{f.name}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" strokeWidth={1.75} />
          </span>
        )}
        <ToolButton label="Delete" shortcut="Delete" icon={Trash2} onClick={deleteSelected} />
        <RowMenu label="More for the selected items" className="[&>button]:h-[var(--control)] [&>button]:w-[var(--control)]" items={[
          ...(written ? [{ label: written.font === 'hand' ? 'Print lettering' : 'Handwriting', icon: Type, onSelect: switchLettering }] : []),
          { label: 'Duplicate', icon: Copy, onSelect: () => duplicate() },
          { label: 'Bring to front', icon: ArrowUpToLine, onSelect: () => reorder(true) },
          { label: 'Send to back', icon: ArrowDownToLine, onSelect: () => reorder(false) },
        ]} />
      </ToolBar>
    </div>
  );
};
