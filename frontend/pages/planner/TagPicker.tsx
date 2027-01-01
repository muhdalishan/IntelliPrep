import React, { useId, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { Button, cn, Input } from '../../components/UIComponents';
import { TagColor, TaskTag } from '../../types';
import { hexOf, MOST_TAGS, sameTag, TAG_COLORS, tagChoices, withDraft } from './tags';

export const TagDot: React.FC<{ color: TagColor; className?: string }> = ({ color, className }) => (
  <span aria-hidden="true" className={cn('h-2.5 w-2.5 shrink-0 rounded-full', className)} style={{ backgroundColor: hexOf(color) }} />
);

/** Choose tags, or make a new one with its own colour. */
export const TagPicker: React.FC<{
  used: TaskTag[];
  picked: TaskTag[];
  onChange: (tags: TaskTag[]) => void;
  /** The new tag being typed. */
  draft: TaskTag;
  onDraft: (draft: TaskTag) => void;
}> = ({ used, picked, onChange, draft, onDraft }) => {
  const heading = useId();
  const [making, setMaking] = useState(false);
  const { name, color } = draft;
  const choices = tagChoices(used, picked);
  const full = picked.length >= MOST_TAGS;
  const has = (tag: TaskTag) => picked.some(p => sameTag(p.name, tag.name));
  const toggle = (tag: TaskTag) => onChange(has(tag) ? picked.filter(p => !sameTag(p.name, tag.name)) : [...picked, tag]);

  const make = () => {
    if (!name.trim()) return;
    onChange(withDraft(used, picked, draft));
    onDraft({ name: '', color });
    setMaking(false);
  };

  return (
    <div role="group" aria-labelledby={heading}>
      <p id={heading} className="mb-2 font-medium">Tags</p>
      <div className="flex flex-wrap gap-2">
        {choices.map(tag => {
          const on = has(tag);
          return (
            <button key={tag.name} type="button" aria-pressed={on} disabled={full && !on} onClick={() => toggle(tag)}
              className={cn('inline-flex h-10 max-w-full items-center gap-2 rounded-full bg-wash px-3.5 transition-[box-shadow,color] disabled:opacity-50', on ? 'font-medium shadow-[inset_0_0_0_2px_rgb(var(--ink))]' : 'text-muted hover:text-ink')}>
              <TagDot color={tag.color} /><span className="truncate">{tag.name}</span>{on && <Check className="h-4 w-4 shrink-0" strokeWidth={2.25} aria-hidden="true" />}
            </button>
          );
        })}
        {!making && !full && <Button variant="ghost" size="sm" icon={Plus} className="h-10" onClick={() => setMaking(true)}>New tag</Button>}
      </div>
      {full && <p className="mt-2 text-[15px] text-muted">A task can have {MOST_TAGS} tags</p>}
      {making && !full && (
        <div className="mt-3 grid gap-3 rounded-card bg-wash p-3">
          <div className="flex gap-2">
            <Input autoFocus value={name} onChange={e => onDraft({ name: e.target.value, color })} maxLength={24} placeholder="Tag name" aria-label="Tag name" className="flex-1"
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); make(); } }} />
            <Button variant="secondary" disabled={!name.trim()} onClick={make}>Add tag</Button>
          </div>
          <div role="radiogroup" aria-label="Tag colour" className="flex flex-wrap justify-between gap-y-1">
            {TAG_COLORS.map(c => (
              <label key={c.id} title={c.label} className="grid h-10 w-10 cursor-pointer place-items-center rounded-full has-[:focus-visible]:shadow-[0_0_0_2px_rgb(var(--hereink))]">
                <input type="radio" name={`${heading}-color`} checked={color === c.id} onChange={() => onDraft({ name, color: c.id })} aria-label={c.label} className="sr-only" />
                <span className="grid h-7 w-7 place-items-center rounded-full text-white" style={{ backgroundColor: c.hex }}>
                  {color === c.id && <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
