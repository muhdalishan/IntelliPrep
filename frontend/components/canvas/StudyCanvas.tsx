import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minimize2 } from 'lucide-react';
import { BoardRef } from '../../hooks/useCanvasDoc';
import { useTheme } from '../../services/theme';
import { cn, Spinner } from '../UIComponents';
import { MainTools, ToolBar, ToolButton, ToolOptions, ZoomTools } from './BoardTools';
import { ItemView, ShapeGraphic } from './ItemView';
import { Rect, Tool } from './model';
import { paper, shown } from './palette';
import { usePrefs } from './prefs';
import { SelectionTools } from './SelectionTools';
import { useBoardEditor } from './useBoardEditor';
import { useBoardKeys } from './useBoardKeys';
import { useCamera } from './useCamera';
import { HANDLES, useGestures } from './useGestures';

// A blank board to think on: sticky notes, text, pens, markers and highlighters, shapes and arrows,
// and pictures in frames. Everything can be moved, resized, recoloured and layered; the board pans
// and zooms like a map. Shared boards sync with classmates.

const GRID = 24;
const CURSOR: Partial<Record<Tool, string>> = {
  hand: 'grab', pen: 'crosshair', marker: 'crosshair', highlighter: 'crosshair', eraser: 'cell',
  sticky: 'copy', text: 'text', rect: 'crosshair', ellipse: 'crosshair', arrow: 'crosshair',
};
const SAVING = { loading: 'Opening', saving: 'Saving', unsaved: 'Unsaved changes', saved: 'Saved' };

const SaveStatus: React.FC<{ doc: ReturnType<typeof useBoardEditor>['doc']; title?: string; sharedNote?: string }> = ({ doc, title, sharedNote }) => {
  const failed = doc.state === 'error';
  return (
    <ToolBar role="status" className={cn('h-9 min-w-0 gap-2 px-3.5 text-[15px] text-muted', failed && 'pr-0.5')}>
      {title && <span className="truncate font-medium text-ink">{title}</span>}
      <span className={cn('min-w-0 truncate', failed && 'text-ink')}>{doc.state === 'error' ? doc.error ?? "Couldn't save" : SAVING[doc.state]}</span>
      {sharedNote && !failed && <span className="hidden truncate [@container_(min-width:76rem)]:inline">{sharedNote}</span>}
      {failed && <button type="button" onClick={doc.retry} className="ml-1 h-8 shrink-0 rounded-full px-3 font-medium text-ink hover:bg-wash">Retry</button>}
    </ToolBar>
  );
};

const SelectionBox: React.FC<{ box: Rect; handles: readonly (typeof HANDLES)[number][] }> = ({ box, handles }) => (
  <div className="pointer-events-none absolute" style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
    <div className="absolute -inset-1.5 rounded-[6px] border border-here" />
    {handles.map(h => (
      <span
        key={h} data-handle={h}
        className="pointer-events-auto absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-here bg-white before:absolute before:-inset-2"
        style={{ left: h.includes('w') ? -5 : h.includes('e') ? box.w + 5 : box.w / 2, top: h.includes('n') ? -5 : h.includes('s') ? box.h + 5 : box.h / 2, cursor: `${h}-resize` }}
      />
    ))}
  </div>
);

export const StudyCanvas: React.FC<{
  /** Which board, and where it's kept. */
  board: BoardRef;
  /** The board's name, shown in full screen where the page header isn't. */
  title?: string;
  /** Shown beside the save status, e.g. "Shared with your study groups". */
  sharedNote?: string;
  className?: string;
}> = ({ board: boardRef, title, sharedNote, className }) => {
  const { theme } = useTheme();
  const [tool, setTool] = useState<Tool>('select');
  const [prefs, setPrefs] = usePrefs();
  const [expanded, setExpanded] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const pickPictures = () => fileInput.current?.click();

  const camera = useCamera(expanded);
  const { cam, viewport } = camera;
  const editor = useBoardEditor(boardRef, camera, prefs, setTool);
  const { doc, items, selected, selectionBox, editingId } = editor;
  const { spaceHeld, ...keys } = useBoardKeys({ camera, editor, tool, setTool, expanded, setExpanded, pickPictures });
  const { draft, draftPath, shapeDraft, marquee, erasing, panning, onPointerDown, onPointerMove, onPointerUp, onDoubleClick } = useGestures({ camera, editor, tool, setTool, prefs, spaceHeld });

  const pickTool = (next: Tool) => { setTool(next); if (next !== 'select' && next !== 'hand') editor.setSelection([]); };

  // Full screen fills the window.
  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    viewport.current?.focus({ preventScroll: true });
    return () => { document.body.style.overflow = previous; };
  }, [expanded, viewport]);

  const onScreen = (r: Rect): Rect => ({ x: r.x * cam.z + cam.x, y: r.y * cam.z + cam.y, w: r.w * cam.z, h: r.h * cam.z });
  const box = selectionBox && !editingId ? onScreen(selectionBox) : null;
  const band = marquee && onScreen(marquee);
  const onlyText = selected.length > 0 && selected.every(i => i.type === 'text');
  const empty = doc.state !== 'loading' && doc.state !== 'error' && items.length === 0 && !draft && !shapeDraft;
  const failed = doc.state === 'error';
  const status = <SaveStatus doc={doc} title={expanded ? title : undefined} sharedNote={sharedNote} />;
  const size = { width: viewport.current?.clientWidth ?? 800, height: viewport.current?.clientHeight ?? 600 };

  const board = (
    <div className={cn('[container-type:inline-size]', expanded ? 'fixed inset-0 z-[60]' : ['relative h-full min-h-[560px] overflow-hidden rounded-panel', className])}>
      <div
        ref={viewport}
        tabIndex={0}
        role="application"
        aria-label="Board. Use the toolbar to add notes, drawings, shapes and pictures."
        className="absolute inset-0 select-none overflow-hidden rounded-[inherit] text-on outline-none focus-visible:shadow-[inset_0_0_0_2px_rgb(var(--hereink))]"
        style={{
          ...paper(theme, GRID * cam.z),
          ...(cam.z <= 0.3 && { backgroundImage: 'none' }),
          backgroundPosition: `${cam.x}px ${cam.y}px`,
          cursor: panning ? 'grabbing' : spaceHeld ? 'grab' : CURSOR[tool] ?? 'default',
          touchAction: 'none',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
        onDragOver={e => e.preventDefault()}
        onContextMenu={e => { if (!(e.target as Element).closest('textarea')) e.preventDefault(); }}
        {...keys}
      >
        {/* The world: everything on the board, panned and zoomed together. */}
        <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})` }}>
          {items.map(item => (
            <ItemView key={item.id} item={item} editing={editingId === item.id} fading={erasing.has(item.id)} onText={editor.onText} onMeasure={editor.onMeasure} onDoneEditing={editor.finishEditing} />
          ))}
          {draft && (
            <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1">
              <path d={draftPath} fill={shown(prefs.color[draft.tool])} opacity={draft.tool === 'highlighter' ? 0.4 : 1} style={{ mixBlendMode: draft.tool === 'highlighter' ? 'multiply' : undefined }} />
            </svg>
          )}
          {shapeDraft && <div className="pointer-events-none absolute" style={{ left: shapeDraft.x, top: shapeDraft.y }}><ShapeGraphic item={shapeDraft} /></div>}
        </div>

        {/* Drawn at screen size, so it stays crisp at any zoom. */}
        {box && <SelectionBox box={box} handles={tool === 'select' ? HANDLES.filter(h => !(onlyText && (h === 'n' || h === 's'))) : []} />}
        {band && <div className="pointer-events-none absolute rounded-[6px] border border-here bg-here/15" style={{ left: band.x, top: band.y, width: band.w, height: band.h }} />}

        {empty && (
          <div className="pointer-events-none absolute inset-x-8 top-1/2 -translate-y-1/2 text-center">
            <p className="text-[18px] font-medium">Nothing on this board yet</p>
            <p className="mx-auto mt-1 max-w-[34em] [text-wrap:balance] sm:hidden">Tap the sticky note tool or add a picture to start</p>
            <p className="mx-auto mt-1 hidden max-w-[34em] [text-wrap:balance] sm:block">Double-click for a sticky note, pick a tool, or drop in a picture</p>
          </div>
        )}
        {doc.state === 'loading' && <div className="pointer-events-none absolute inset-0 grid place-items-center"><Spinner className="h-7 w-7" /></div>}
      </div>

      <div className="pointer-events-none absolute inset-3 flex flex-col items-start gap-2">
        <div className="flex w-full items-start gap-2 max-sm:justify-center">
          <MainTools tool={tool} onTool={pickTool} shape={prefs.shape} onPictures={pickPictures} canUndo={editor.canUndo} canRedo={editor.canRedo} onUndo={editor.undo} onRedo={editor.redo}
            onFit={() => camera.fit(items)} expanded={expanded} onExpand={() => setExpanded(!expanded)} />
          <ZoomTools zoom={cam.z} onZoom={camera.zoomBy} onReset={camera.zoomReset} className="hidden shrink-0 sm:absolute sm:bottom-0 sm:left-0 sm:flex [@container_(min-width:64rem)]:static" />
          <div className="ml-auto flex min-w-0 items-center gap-2 max-sm:fixed max-sm:bottom-[calc(4.75rem+var(--dock,0px)+env(safe-area-inset-bottom))] max-sm:left-7 max-sm:z-20">
            {!failed && status}
            {expanded && <ToolBar className="hidden shrink-0 sm:flex"><ToolButton label="Exit full screen" shortcut="Esc" icon={Minimize2} onClick={() => setExpanded(false)} /></ToolBar>}
          </div>
        </div>
        {failed && <div className="ml-auto max-w-full max-sm:mr-auto">{status}</div>}
        <div className="flex w-full max-sm:justify-center"><ToolOptions tool={tool} onTool={setTool} prefs={prefs} setPrefs={setPrefs} /></div>
      </div>

      {box && selected.length > 0 && tool === 'select' && <SelectionTools editor={editor} box={box} board={size} setPrefs={setPrefs} />}

      <input ref={fileInput} type="file" accept="image/*" multiple className="hidden" onChange={e => { editor.addPictures([...(e.target.files ?? [])]); e.target.value = ''; }} />
    </div>
  );

  // Full screen goes on <body>: a transformed parent would otherwise trap a fixed layer.
  return expanded ? createPortal(board, document.body) : board;
};
