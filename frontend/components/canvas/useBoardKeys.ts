import React, { useEffect, useState } from 'react';
import { Item, Tool } from './model';
import { BoardEditor } from './useBoardEditor';
import { BoardCamera } from './useCamera';

// Keyboard shortcuts, copy and paste, and pictures dropped on the board.

const CLIP_MARK = 'intelliprep-board:';
const SHORTCUTS: Record<string, Tool> = { v: 'select', h: 'hand', p: 'pen', b: 'marker', m: 'highlighter', e: 'eraser', n: 'sticky', t: 'text', r: 'rect', o: 'ellipse', a: 'arrow' };

export const useBoardKeys = ({ camera, editor, tool, setTool, expanded, setExpanded, pickPictures }: {
  camera: BoardCamera; editor: BoardEditor; tool: Tool; setTool: (tool: Tool) => void;
  expanded: boolean; setExpanded: (on: boolean) => void; pickPictures: () => void;
}) => {
  const { screenPoint, toWorld, zoomBy, zoomReset, fit } = camera;
  const { itemsRef, selectionRef, setSelection, editingRef, undo, redo, duplicate, deleteSelected, updateSelected, startEditing, addPictures, addPastedText } = editor;
  const [spaceHeld, setSpaceHeld] = useState(false);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (editingRef.current || (e.target as Element).closest('input, select, textarea')) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (key === ' ') { e.preventDefault(); if (!spaceHeld) setSpaceHeld(true); return; }
    if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && key === 'y') { e.preventDefault(); redo(); return; }
    if (mod && key === 'a') { e.preventDefault(); setTool('select'); setSelection(itemsRef.current.map(i => i.id)); return; }
    if (mod && key === 'd') { e.preventDefault(); duplicate(); return; }
    if (mod) return;
    if (key === 'delete' || key === 'backspace') { e.preventDefault(); deleteSelected(); return; }
    if (key === 'escape') {
      if (selectionRef.current.length) setSelection([]);
      else if (tool !== 'select') setTool('select');
      else if (expanded) setExpanded(false);
      return;
    }
    if (key === 'enter' && selectionRef.current.length === 1) {
      const item = itemsRef.current.find(i => i.id === selectionRef.current[0]);
      if (item && (item.type === 'sticky' || item.type === 'text')) { e.preventDefault(); startEditing(item.id); }
      return;
    }
    if (key.startsWith('arrow') && selectionRef.current.length) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const dx = key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0;
      const dy = key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0;
      updateSelected(i => ({ ...i, x: i.x + dx, y: i.y + dy }) as Item);
      return;
    }
    if (e.shiftKey && key === '!') { fit(itemsRef.current); return; }
    if (SHORTCUTS[key]) { setTool(SHORTCUTS[key]); if (SHORTCUTS[key] !== 'select') setSelection([]); return; }
    if (key === 'i') { pickPictures(); return; }
    if (key === '=' || key === '+') { zoomBy(1.2); return; }
    if (key === '-') { zoomBy(1 / 1.2); return; }
    if (key === '0') zoomReset();
  };

  useEffect(() => {
    const release = () => setSpaceHeld(false);
    const up = (e: KeyboardEvent) => { if (e.key === ' ') release(); };
    window.addEventListener('keyup', up);
    window.addEventListener('blur', release);
    return () => { window.removeEventListener('keyup', up); window.removeEventListener('blur', release); };
  }, []);

  const onCopy = (e: React.ClipboardEvent) => {
    if (editingRef.current || !selectionRef.current.length) return;
    const chosen = itemsRef.current.filter(i => selectionRef.current.includes(i.id));
    e.preventDefault();
    e.clipboardData.setData('text/plain', CLIP_MARK + JSON.stringify(chosen));
  };

  const onCut = (e: React.ClipboardEvent) => {
    if (editingRef.current || !selectionRef.current.length) return;
    onCopy(e);
    deleteSelected();
  };

  const onPaste = (e: React.ClipboardEvent) => {
    if (editingRef.current) return;
    const files = [...e.clipboardData.files].filter(f => f.type.startsWith('image/'));
    if (files.length) { e.preventDefault(); addPictures(files); return; }
    const textData = e.clipboardData.getData('text/plain');
    if (textData.startsWith(CLIP_MARK)) {
      e.preventDefault();
      try {
        const pasted = JSON.parse(textData.slice(CLIP_MARK.length)) as Item[];
        if (Array.isArray(pasted)) duplicate(pasted.filter(i => i && typeof i.id === 'string'), 32);
      } catch { /* not ours after all */ }
      return;
    }
    if (textData.trim()) {
      e.preventDefault();
      addPastedText(textData);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const files = [...e.dataTransfer.files];
    if (files.length) addPictures(files, toWorld(screenPoint(e)));
  };

  return { spaceHeld, onKeyDown, onCopy, onCut, onPaste, onDrop };
};
