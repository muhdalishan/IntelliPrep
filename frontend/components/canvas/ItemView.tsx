import React, { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { ImageItem, inkPath, Item, ShapeItem, StickyItem, StrokeItem, TextItem } from './model';

// One item on the board, drawn inside the zoomed "world" layer. Every item carries
// data-item-id so the canvas can tell what was pressed.

// The board is paper in both themes, so ink on it never follows the app's dark mode.
const PAPER_INK = '#1f2937';
const PAPER = '#ffffff';

const fontClass = (font?: string) => (font === 'hand' ? 'font-hand' : 'font-sans');

interface Props {
  item: Item;
  editing: boolean;
  fading: boolean;
  onText: (id: string, text: string) => void;
  onMeasure: (id: string, h: number) => void;
  onDoneEditing: () => void;
}

const EditableText: React.FC<{
  value: string;
  className: string;
  style: React.CSSProperties;
  placeholder: string;
  onChange: (text: string) => void;
  onDone: () => void;
  /** Grow with the text instead of keeping a fixed height. */
  grow?: boolean;
}> = ({ value, className, style, placeholder, onChange, onDone, grow }) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!grow || !el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [grow, value]);
  useEffect(() => {
    // After the click that created it has finished, or the click would take focus back.
    const timer = window.setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(el.value.length, el.value.length);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <textarea
      ref={ref}
      value={value}
      placeholder={placeholder}
      onChange={e => onChange(e.target.value.slice(0, 5000))}
      onBlur={onDone}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); onDone(); }
      }}
      onPointerDown={e => e.stopPropagation()}
      className={`${className} block resize-none border-0 bg-transparent p-0 outline-none placeholder:text-black/30`}
      style={style}
    />
  );
};

const Sticky: React.FC<Props & { item: StickyItem }> = ({ item, editing, onText, onDoneEditing }) => {
  const size = item.fontSize ?? 18;
  const text = { fontSize: item.font === 'hand' ? size * 1.35 : size, lineHeight: 1.3 };
  return (
    <div
      className="h-full w-full overflow-hidden rounded-[3px] p-4"
      style={{ background: item.color, color: PAPER_INK, boxShadow: '0 1px 1px rgba(0,0,0,.06), 0 10px 18px -12px rgba(0,0,0,.35)' }}
    >
      {editing ? (
        <EditableText
          value={item.text}
          placeholder="Write something…"
          className={`h-full w-full ${fontClass(item.font)}`}
          style={text}
          onChange={t => onText(item.id, t)}
          onDone={onDoneEditing}
        />
      ) : (
        <p className={`h-full w-full whitespace-pre-wrap break-words ${fontClass(item.font)} ${item.text ? '' : 'text-black/30'}`} style={text}>
          {item.text || 'Double-click to write'}
        </p>
      )}
    </div>
  );
};

const Text: React.FC<Props & { item: TextItem }> = ({ item, editing, onText, onMeasure, onDoneEditing }) => {
  const box = useRef<HTMLDivElement>(null);
  const style: React.CSSProperties = {
    fontSize: item.font === 'hand' ? item.fontSize * 1.35 : item.fontSize,
    lineHeight: 1.25,
    color: item.color,
    fontWeight: item.bold ? 650 : 450,
  };
  // The box grows with its text; the board keeps the height so selection fits it.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => { if (Math.abs(el.scrollHeight - item.h) > 1) onMeasure(item.id, el.scrollHeight); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  });
  return (
    <div ref={box} className="w-full">
      {editing ? (
        <EditableText
          value={item.text}
          placeholder="Type here"
          className={`w-full overflow-hidden ${fontClass(item.font)}`}
          style={style}
          grow
          onChange={t => onText(item.id, t)}
          onDone={onDoneEditing}
        />
      ) : (
        <p className={`whitespace-pre-wrap break-words ${fontClass(item.font)}`} style={style}>
          {item.text || <span className="opacity-30">Type here</span>}
        </p>
      )}
    </div>
  );
};

const Picture: React.FC<Props & { item: ImageItem }> = ({ item, editing, onText, onDoneEditing }) => {
  // Board previews carry no picture data: the frame shows a plain placeholder instead.
  const img = item.src
    ? <img src={item.src} alt={item.caption || 'Picture on the board'} draggable={false} className="h-full w-full select-none object-cover" />
    : <div className="h-full w-full" style={{ background: 'linear-gradient(135deg, #d6d3d1, #e7e5e4)' }} />;
  const shadow = '0 1px 2px rgba(0,0,0,.08), 0 14px 28px -16px rgba(0,0,0,.45)';
  if (item.frame === 'polaroid') {
    return (
      <div className="flex h-full w-full flex-col p-[5%] pb-0" style={{ boxShadow: shadow, background: PAPER }}>
        <div className="min-h-0 flex-1 overflow-hidden" style={{ background: '#f1efeb' }}>{img}</div>
        <div className="flex shrink-0 items-center justify-center px-1" style={{ height: Math.max(28, item.h * 0.16) }}>
          {editing ? (
            <EditableText
              value={item.caption ?? ''}
              placeholder="Add a caption"
              className="w-full text-center font-hand"
              style={{ fontSize: Math.max(16, item.w * 0.075), lineHeight: 1.1, height: '1.3em', color: PAPER_INK }}
              onChange={t => onText(item.id, t.replace(/\n/g, ' ').slice(0, 120))}
              onDone={onDoneEditing}
            />
          ) : (
            <p className="truncate font-hand" style={{ fontSize: Math.max(16, item.w * 0.075), lineHeight: 1.1, color: PAPER_INK }}>
              {item.caption || <span style={{ color: '#c4c0ba' }}>Double-click for a caption</span>}
            </p>
          )}
        </div>
      </div>
    );
  }
  if (item.frame === 'tape') {
    const tape = 'absolute h-[14%] min-h-[18px] w-[34%] bg-amber-100/70 shadow-[0_1px_2px_rgba(0,0,0,.08)] backdrop-blur-[1px]';
    return (
      <div className="relative h-full w-full p-[3%]" style={{ boxShadow: shadow, background: PAPER }}>
        {img}
        <span className={`${tape} -left-[6%] -top-[4%] -rotate-[28deg]`} />
        <span className={`${tape} -right-[6%] -top-[4%] rotate-[28deg]`} />
      </div>
    );
  }
  if (item.frame === 'circle') return <div className="h-full w-full overflow-hidden rounded-full " style={{ boxShadow: `0 0 0 4px ${PAPER}, ${shadow}` }}>{img}</div>;
  if (item.frame === 'rounded') return <div className="h-full w-full overflow-hidden rounded-2xl" style={{ boxShadow: shadow }}>{img}</div>;
  return img;
};

const Stroke: React.FC<{ item: StrokeItem }> = ({ item }) => {
  const d = useMemo(() => inkPath(item.points, item.tool, item.size), [item.points, item.tool, item.size]);
  return (
    <svg width="100%" height="100%" viewBox={`0 0 ${item.pw} ${item.ph}`} preserveAspectRatio="none" className="overflow-visible">
      <path
        d={d}
        fill={item.color}
        opacity={item.tool === 'highlighter' ? 0.4 : 1}
        style={{ pointerEvents: 'visiblePainted', mixBlendMode: item.tool === 'highlighter' ? 'multiply' : undefined }}
      />
    </svg>
  );
};

export const ShapeGraphic: React.FC<{ item: ShapeItem }> = ({ item }) => {
  const { w, h, size, color } = item;
  const fill = item.fill ? `${color}26` : 'none';
  const hit = { pointerEvents: 'visibleStroke' as const };
  if (item.kind === 'arrow') {
    const x1 = item.fx ? w : 0, y1 = item.fy ? h : 0, x2 = item.fx ? 0 : w, y2 = item.fy ? 0 : h;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const head = Math.max(12, size * 4);
    const left = [x2 - head * Math.cos(angle - 0.45), y2 - head * Math.sin(angle - 0.45)];
    const right = [x2 - head * Math.cos(angle + 0.45), y2 - head * Math.sin(angle + 0.45)];
    return (
      <svg width={Math.max(w, 1)} height={Math.max(h, 1)} className="overflow-visible">
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={size + 16} style={hit} />
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={size} strokeLinecap="round" />
        <polyline points={`${left.join(',')} ${x2},${y2} ${right.join(',')}`} fill="none" stroke={color} strokeWidth={size} strokeLinecap="round" strokeLinejoin="round" style={hit} />
      </svg>
    );
  }
  const inset = size / 2;
  const iw = Math.max(1, w - size), ih = Math.max(1, h - size);
  return (
    <svg width={Math.max(w, 1)} height={Math.max(h, 1)} className="overflow-visible">
      {item.kind === 'rect' ? (
        <>
          <rect x={inset} y={inset} width={iw} height={ih} rx={Math.min(12, iw / 4, ih / 4)} fill="none" stroke="transparent" strokeWidth={size + 14} style={hit} />
          <rect x={inset} y={inset} width={iw} height={ih} rx={Math.min(12, iw / 4, ih / 4)} fill={fill} stroke={color} strokeWidth={size} style={item.fill ? { pointerEvents: 'visiblePainted' } : hit} />
        </>
      ) : (
        <>
          <ellipse cx={w / 2} cy={h / 2} rx={iw / 2} ry={ih / 2} fill="none" stroke="transparent" strokeWidth={size + 14} style={hit} />
          <ellipse cx={w / 2} cy={h / 2} rx={iw / 2} ry={ih / 2} fill={fill} stroke={color} strokeWidth={size} style={item.fill ? { pointerEvents: 'visiblePainted' } : hit} />
        </>
      )}
    </svg>
  );
};

const ItemViewInner: React.FC<Props> = props => {
  const { item, fading } = props;
  const passThrough = item.type === 'stroke' || item.type === 'shape';
  return (
    <div
      data-item-id={item.id}
      className="absolute"
      style={{
        left: item.x,
        top: item.y,
        width: item.w,
        height: item.type === 'text' ? undefined : item.h,
        minHeight: item.type === 'text' ? item.fontSize * 1.25 : undefined,
        opacity: fading ? 0.25 : 1,
        pointerEvents: passThrough ? 'none' : 'auto',
      }}
    >
      {item.type === 'sticky' && <Sticky {...props} item={item} />}
      {item.type === 'text' && <Text {...props} item={item} />}
      {item.type === 'image' && <Picture {...props} item={item} />}
      {item.type === 'stroke' && <Stroke item={item} />}
      {item.type === 'shape' && <ShapeGraphic item={item} />}
    </div>
  );
};

export const ItemView = memo(ItemViewInner);
