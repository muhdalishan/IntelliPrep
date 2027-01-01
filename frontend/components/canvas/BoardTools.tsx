import React from 'react';
import { Brush, Circle, Eraser, Hand, Highlighter, ImagePlus, LucideIcon, Maximize2, Minimize2, Minus, MousePointer2, MoveUpRight, PenLine, Plus, Redo2, Scan, Square, StickyNote, Type, Undo2 } from 'lucide-react';
import { RowMenu } from '../RowMenu';
import { cn } from '../UIComponents';
import { INK_SIZES, InkTool, ShapeKind, Tool } from './model';
import { HIGHLIGHT_COLORS, INK_COLORS, shown, STICKY_COLORS } from './palette';
import { isInk, isShapeTool, Prefs, SetPrefs } from './prefs';

// The board's tools: small buttons in light bars. Drawing and shapes are one button each, with their
// kinds in the options bar; what is needed now and then is in the menu at the end.

export const ToolBar: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn('no-scrollbar pointer-events-auto flex w-fit max-w-full items-center overflow-x-auto rounded-full border border-line bg-panel p-0.5 text-ink', className)} {...props} />
);

export const ToolButton: React.FC<{
  label: string; shortcut?: string; icon: LucideIcon; active?: boolean; disabled?: boolean; onClick: () => void; className?: string;
}> = ({ label, shortcut, icon: Icon, active, disabled, onClick, className }) => (
  <button
    type="button" onClick={onClick} disabled={disabled} title={shortcut ? `${label} (${shortcut})` : label} aria-label={label} aria-pressed={active}
    className={cn('grid h-[var(--control)] w-[var(--control)] shrink-0 place-items-center rounded-full transition-colors duration-150 focus-visible:outline-offset-[-3px] disabled:pointer-events-none disabled:opacity-35', active ? 'bg-ink/10 text-ink' : 'text-muted hover:text-ink', className)}
  >
    <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
  </button>
);

/** A word in a bar, for choices an icon can't say. */
export const ToolWord: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className, ...props }) => (
  <button type="button" className={cn('h-[var(--control)] shrink-0 whitespace-nowrap rounded-full px-3 text-[15px] text-muted transition-colors hover:text-ink focus-visible:outline-offset-[-3px]', className)} {...props} />
);

export const Gap = () => <span className="w-2 shrink-0" aria-hidden="true" />;

/** A row of colours. `value` is the saved colour of the one in use. */
export const Swatches: React.FC<{ colours: { value: string; name: string }[]; value?: string; onPick: (value: string) => void }> = ({ colours, value, onPick }) => (
  <>
    {colours.map(c => (
      <button
        key={c.value} type="button" onClick={() => onPick(c.value)} title={c.name} aria-label={c.name} aria-pressed={value === c.value}
        className="grid h-[var(--control)] w-7 shrink-0 place-items-center rounded-full sm:w-8 focus-visible:outline-offset-[-3px]"
      >
        <span className={cn('h-[18px] w-[18px] rounded-full border border-hollow/60', value === c.value && 'outline outline-2 outline-offset-2 outline-ink')} style={{ background: shown(c.value) }} />
      </button>
    ))}
  </>
);

const SHAPES: { id: ShapeKind; label: string; shortcut: string; icon: LucideIcon }[] = [
  { id: 'rect', label: 'Rectangle', shortcut: 'R', icon: Square },
  { id: 'ellipse', label: 'Ellipse', shortcut: 'O', icon: Circle },
  { id: 'arrow', label: 'Arrow', shortcut: 'A', icon: MoveUpRight },
];

const INKS: { id: InkTool; label: string; shortcut: string; icon: LucideIcon }[] = [
  { id: 'pen', label: 'Pen', shortcut: 'P', icon: PenLine },
  { id: 'marker', label: 'Marker', shortcut: 'B', icon: Brush },
  { id: 'highlighter', label: 'Highlighter', shortcut: 'M', icon: Highlighter },
];

export const MainTools: React.FC<{
  tool: Tool; onTool: (tool: Tool) => void; shape: ShapeKind; onPictures: () => void;
  canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void;
  onFit: () => void; expanded: boolean; onExpand: () => void;
}> = ({ tool, onTool, shape, onPictures, canUndo, canRedo, onUndo, onRedo, onFit, expanded, onExpand }) => {
  const pick = (id: Tool, label: string, shortcut: string, icon: LucideIcon) => (
    <ToolButton label={label} shortcut={shortcut} icon={icon} active={tool === id} onClick={() => onTool(id)} />
  );
  return (
    <ToolBar role="toolbar" aria-label="Board tools" className="shrink-0 overflow-visible max-sm:grid max-sm:grid-cols-5 max-sm:rounded-[24px]">
      {pick('select', 'Select', 'V', MousePointer2)}
      {pick('hand', 'Pan', 'H or hold Space', Hand)}
      <ToolButton label="Draw" shortcut="P" icon={INKS.find(ink => ink.id === tool)?.icon ?? PenLine} active={isInk(tool)} onClick={() => { if (!isInk(tool)) onTool('pen'); }} />
      {pick('eraser', 'Eraser (removes ink)', 'E', Eraser)}
      {pick('sticky', 'Sticky note', 'N', StickyNote)}
      {pick('text', 'Text', 'T', Type)}
      <ToolButton label="Shapes and arrows" shortcut="R" icon={SHAPES.find(s => s.id === shape)?.icon ?? Square} active={isShapeTool(tool)} onClick={() => onTool(shape)} />
      <ToolButton label="Undo" shortcut="Ctrl+Z" icon={Undo2} disabled={!canUndo} onClick={onUndo} />
      <ToolButton label="Redo" shortcut="Ctrl+Shift+Z" icon={Redo2} disabled={!canRedo} onClick={onRedo} />
      <RowMenu label="More board tools" className="[&>button]:h-[var(--control)] [&>button]:w-[var(--control)]" items={[
        { label: 'Add pictures', icon: ImagePlus, onSelect: onPictures },
        { label: 'Fit everything', icon: Scan, onSelect: onFit },
        { label: expanded ? 'Exit full screen' : 'Full screen', icon: expanded ? Minimize2 : Maximize2, onSelect: onExpand },
      ]} />
    </ToolBar>
  );
};

const SIZES = ['Thin', 'Medium', 'Thick'];

/** The tool in hand's own choices: colour and thickness, or which shape. */
export const ToolOptions: React.FC<{ tool: Tool; onTool: (tool: Tool) => void; prefs: Prefs; setPrefs: SetPrefs }> = ({ tool, onTool, prefs, setPrefs }) => {
  const colour = (key: keyof Prefs['color']) => (value: string) => setPrefs(p => ({ ...p, color: { ...p.color, [key]: value } }));
  if (isInk(tool)) return (
    <ToolBar role="group" aria-label={`${tool[0].toUpperCase()}${tool.slice(1)} colour and size`} className="max-sm:flex-wrap max-sm:justify-center max-sm:rounded-[24px]">
      {INKS.map(ink => <ToolButton key={ink.id} label={ink.label} shortcut={ink.shortcut} icon={ink.icon} active={tool === ink.id} onClick={() => onTool(ink.id)} />)}
      <Gap />
      <Swatches colours={tool === 'highlighter' ? HIGHLIGHT_COLORS : INK_COLORS} value={prefs.color[tool]} onPick={colour(tool)} />
      <Gap />
      {INK_SIZES[tool].map((size, index) => (
        <button
          key={size} type="button" onClick={() => setPrefs(p => ({ ...p, size: { ...p.size, [tool]: size } }))}
          title={SIZES[index]} aria-label={`${SIZES[index]} ${tool}`} aria-pressed={prefs.size[tool] === size}
          className={cn('grid h-[var(--control)] w-8 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-offset-[-3px]', prefs.size[tool] === size ? 'bg-ink/10 text-ink' : 'text-muted hover:text-ink')}
        >
          <span className="w-4 -rotate-45 rounded-full bg-current" style={{ height: 2 + index * 2 }} />
        </button>
      ))}
    </ToolBar>
  );
  if (tool === 'sticky') return (
    <ToolBar role="group" aria-label="Note colour">
      <Swatches colours={STICKY_COLORS} value={prefs.sticky} onPick={value => setPrefs(p => ({ ...p, sticky: value }))} />
    </ToolBar>
  );
  if (isShapeTool(tool)) return (
    <ToolBar role="group" aria-label="Shape and colour">
      {SHAPES.map(s => (
        <ToolButton key={s.id} label={s.label} shortcut={s.shortcut} icon={s.icon} active={tool === s.id} onClick={() => { onTool(s.id); setPrefs(p => ({ ...p, shape: s.id })); }} />
      ))}
      <Gap />
      <Swatches colours={INK_COLORS} value={prefs.color.shape} onPick={colour('shape')} />
    </ToolBar>
  );
  return null;
};

export const ZoomTools: React.FC<{ zoom: number; onZoom: (factor: number) => void; onReset: () => void; className?: string }> = ({ zoom, onZoom, onReset, className }) => (
  <ToolBar role="group" aria-label="Zoom" className={className}>
    <ToolButton label="Zoom out" shortcut="−" icon={Minus} onClick={() => onZoom(1 / 1.2)} />
    <ToolWord onClick={onReset} title="Reset to 100% (0)" className="w-[52px] px-0 tabular-nums">{Math.round(zoom * 100)}%</ToolWord>
    <ToolButton label="Zoom in" shortcut="+" icon={Plus} onClick={() => onZoom(1.2)} />
  </ToolBar>
);
