import React from 'react';
import { Brush, Circle, Eraser, Hand, Highlighter, ImagePlus, LucideIcon, Maximize2, Minimize2, Minus, MousePointer2, MoveUpRight, PenLine, Plus, Redo2, Scan, Square, StickyNote, Type, Undo2 } from 'lucide-react';
import { cn } from '../UIComponents';
import { INK_SIZES, ShapeKind, Tool } from './model';
import { HIGHLIGHT_COLORS, INK_COLORS, shown, STICKY_COLORS } from './palette';
import { isInk, isShapeTool, Prefs, SetPrefs } from './prefs';

// The board's tools: round buttons in dark tubes, the one in hand is orange.

export const ToolTube: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn('no-scrollbar pointer-events-auto flex w-fit max-w-full items-center overflow-x-auto rounded-full bg-tube p-1.5 text-white', className)} {...props} />
);

export const ToolButton: React.FC<{
  label: string; shortcut?: string; icon: LucideIcon; active?: boolean; disabled?: boolean; onClick: () => void; className?: string;
}> = ({ label, shortcut, icon: Icon, active, disabled, onClick, className }) => (
  <button
    type="button" onClick={onClick} disabled={disabled} title={shortcut ? `${label} (${shortcut})` : label} aria-label={label} aria-pressed={active}
    className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors duration-150 focus-visible:outline-offset-[-3px] focus-visible:outline-white disabled:pointer-events-none disabled:opacity-35', active ? 'bg-here text-on' : 'text-soft hover:text-white', className)}
  >
    <Icon className="h-5 w-5" strokeWidth={1.75} />
  </button>
);

/** A word in a tube, for choices an icon can't say. */
export const ToolWord: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className, ...props }) => (
  <button type="button" className={cn('h-11 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[16px] text-soft transition-colors hover:text-white focus-visible:outline-offset-[-3px] focus-visible:outline-white', className)} {...props} />
);

export const Gap = () => <span className="w-2.5 shrink-0" aria-hidden="true" />;

/** A row of colours. `value` is the saved colour of the one in use. */
export const Swatches: React.FC<{ colours: { value: string; name: string }[]; value?: string; onPick: (value: string) => void }> = ({ colours, value, onPick }) => (
  <>
    {colours.map(c => (
      <button
        key={c.value} type="button" onClick={() => onPick(c.value)} title={c.name} aria-label={c.name} aria-pressed={value === c.value}
        className="grid h-11 w-10 shrink-0 place-items-center rounded-full focus-visible:outline-offset-[-3px] focus-visible:outline-white"
      >
        <span className={cn('h-[26px] w-[26px] rounded-full border-2 border-hollow', value === c.value && 'border-tube ring-[3px] ring-here')} style={{ background: shown(c.value) }} />
      </button>
    ))}
  </>
);

const SHAPES: { id: ShapeKind; label: string; shortcut: string; icon: LucideIcon }[] = [
  { id: 'rect', label: 'Rectangle', shortcut: 'R', icon: Square },
  { id: 'ellipse', label: 'Ellipse', shortcut: 'O', icon: Circle },
  { id: 'arrow', label: 'Arrow', shortcut: 'A', icon: MoveUpRight },
];

export const FullScreenButton: React.FC<{ on: boolean; onToggle: () => void; className?: string }> = ({ on, onToggle, className }) => (
  <ToolButton label={on ? 'Exit full screen' : 'Full screen'} shortcut={on ? 'Esc' : undefined} icon={on ? Minimize2 : Maximize2} onClick={onToggle} className={className} />
);

export const MainTools: React.FC<{
  tool: Tool; onTool: (tool: Tool) => void; shape: ShapeKind; onPictures: () => void;
  canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void;
  /** Phones have no room for these anywhere else. */
  onFit: () => void; expanded: boolean; onExpand: () => void;
}> = ({ tool, onTool, shape, onPictures, canUndo, canRedo, onUndo, onRedo, onFit, expanded, onExpand }) => {
  const pick = (id: Tool, label: string, shortcut: string, icon: LucideIcon) => (
    <ToolButton label={label} shortcut={shortcut} icon={icon} active={tool === id} onClick={() => onTool(id)} />
  );
  return (
    <ToolTube role="toolbar" aria-label="Board tools" className="shrink-0 max-sm:grid max-sm:grid-cols-7 max-sm:rounded-[28px]">
      {pick('select', 'Select', 'V', MousePointer2)}
      {pick('hand', 'Pan', 'H or hold Space', Hand)}
      {pick('pen', 'Pen', 'P', PenLine)}
      {pick('marker', 'Marker', 'B', Brush)}
      {pick('highlighter', 'Highlighter', 'M', Highlighter)}
      {pick('eraser', 'Eraser (removes ink)', 'E', Eraser)}
      {pick('sticky', 'Sticky note', 'N', StickyNote)}
      {pick('text', 'Text', 'T', Type)}
      <ToolButton label="Shapes and arrows" shortcut="R" icon={SHAPES.find(s => s.id === shape)?.icon ?? Square} active={isShapeTool(tool)} onClick={() => onTool(shape)} />
      <ToolButton label="Add pictures" shortcut="I" icon={ImagePlus} onClick={onPictures} />
      <ToolButton label="Undo" shortcut="Ctrl+Z" icon={Undo2} disabled={!canUndo} onClick={onUndo} />
      <ToolButton label="Redo" shortcut="Ctrl+Shift+Z" icon={Redo2} disabled={!canRedo} onClick={onRedo} />
      <ToolButton label="Fit everything" icon={Scan} onClick={onFit} className="sm:hidden" />
      <FullScreenButton on={expanded} onToggle={onExpand} className="sm:hidden" />
    </ToolTube>
  );
};

const SIZES = ['Thin', 'Medium', 'Thick'];

/** The tool in hand's own choices: colour and thickness, or which shape. */
export const ToolOptions: React.FC<{ tool: Tool; onTool: (tool: Tool) => void; prefs: Prefs; setPrefs: SetPrefs }> = ({ tool, onTool, prefs, setPrefs }) => {
  const colour = (key: keyof Prefs['color']) => (value: string) => setPrefs(p => ({ ...p, color: { ...p.color, [key]: value } }));
  if (isInk(tool)) return (
    <ToolTube role="group" aria-label={`${tool[0].toUpperCase()}${tool.slice(1)} colour and size`}>
      <Swatches colours={tool === 'highlighter' ? HIGHLIGHT_COLORS : INK_COLORS} value={prefs.color[tool]} onPick={colour(tool)} />
      <Gap />
      {INK_SIZES[tool].map((size, index) => (
        <button
          key={size} type="button" onClick={() => setPrefs(p => ({ ...p, size: { ...p.size, [tool]: size } }))}
          title={SIZES[index]} aria-label={`${SIZES[index]} ${tool}`} aria-pressed={prefs.size[tool] === size}
          className={cn('grid h-11 w-10 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-offset-[-3px] focus-visible:outline-white', prefs.size[tool] === size ? 'text-here' : 'text-soft hover:text-white')}
        >
          <span className="w-6 -rotate-45 rounded-full bg-current" style={{ height: 2 + index * 4 }} />
        </button>
      ))}
    </ToolTube>
  );
  if (tool === 'sticky') return (
    <ToolTube role="group" aria-label="Note colour">
      <Swatches colours={STICKY_COLORS} value={prefs.sticky} onPick={value => setPrefs(p => ({ ...p, sticky: value }))} />
    </ToolTube>
  );
  if (isShapeTool(tool)) return (
    <ToolTube role="group" aria-label="Shape and colour">
      {SHAPES.map(s => (
        <ToolButton key={s.id} label={s.label} shortcut={s.shortcut} icon={s.icon} active={tool === s.id} onClick={() => { onTool(s.id); setPrefs(p => ({ ...p, shape: s.id })); }} />
      ))}
      <Gap />
      <Swatches colours={INK_COLORS} value={prefs.color.shape} onPick={colour('shape')} />
    </ToolTube>
  );
  return null;
};

export const ZoomTools: React.FC<{ zoom: number; onZoom: (factor: number) => void; onReset: () => void; onFit: () => void; className?: string }> = ({ zoom, onZoom, onReset, onFit, className }) => (
  <ToolTube role="group" aria-label="Zoom" className={className}>
    <ToolButton label="Zoom out" shortcut="−" icon={Minus} onClick={() => onZoom(1 / 1.2)} />
    <ToolWord onClick={onReset} title="Reset to 100% (0)" className="w-[52px] px-0 tabular-nums">{Math.round(zoom * 100)}%</ToolWord>
    <ToolButton label="Zoom in" shortcut="+" icon={Plus} onClick={() => onZoom(1.2)} />
    <ToolButton label="Fit everything" shortcut="Shift+1" icon={Scan} onClick={onFit} />
  </ToolTube>
);
