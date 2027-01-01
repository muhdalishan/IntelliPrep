import React from 'react';
import { Check, Upload } from 'lucide-react';
import { Button, Card, cn, Field, Input, Spinner, Working } from '../../components/UIComponents';
import { FileTile } from './FileButton';
import { Material } from './useMaterial';

const TILE = 'flex min-h-[60px] w-full min-w-0 items-center gap-3 rounded-[24px] px-4 py-2 text-left transition-[background-color,box-shadow] duration-150';
const MARK = 'grid h-7 w-7 shrink-0 place-items-center rounded-full';

/** The subject's notes as a pick list, with uploading as the first choice. */
const NotePicker: React.FC<{ material: Material }> = ({ material }) => {
  const { choices, picked, uploading } = material;
  const add = async (file: File) => { if (await material.addFile(file)) material.pick(file.name); };
  return (
    <div role="group" aria-label="Notes to use" className={cn('grid max-h-[330px] gap-2 overflow-y-auto', choices.length > 0 && 'sm:grid-cols-2')}>
      <FileTile onFile={add} uploading={uploading} className={cn(TILE, 'border-2 border-dashed border-hollow hover:border-muted')}>
        <span className={cn(MARK, 'text-muted')}>{uploading ? <Spinner /> : <Upload className="h-5 w-5" strokeWidth={1.75} />}</span>
        <span className="min-w-0 leading-[1.25]"><span className="block font-medium">{uploading ? 'Reading your file' : 'Upload notes'}</span><span className="block text-[15px] text-muted">PDF, slides, audio or text</span></span>
      </FileTile>
      {choices.map(({ name, loading }) => {
        const on = picked.includes(name);
        return (
          <button key={name} type="button" aria-pressed={on} title={name} onClick={() => material.togglePicked(name)}
            className={cn(TILE, 'bg-field', on ? 'shadow-[inset_0_0_0_3px_rgb(var(--here))]' : 'hover:bg-line')}>
            <span className={cn(MARK, on ? 'bg-here text-on' : 'shadow-[inset_0_0_0_2px_rgb(var(--muted))]')}>{on && (loading ? <Spinner className="h-4 w-4" /> : <Check className="h-[18px] w-[18px]" strokeWidth={2.25} />)}</span>
            <span className="line-clamp-2 min-w-0 leading-[1.3] [overflow-wrap:anywhere]">{name}</span>
          </button>
        );
      })}
    </div>
  );
};

/**
 * Choose or upload notes, or type a topic; then the button that makes something from them.
 * When `embedded` is true (inside SubjectWorkspace's Center pane), renders flat without Card
 * padding and reuses the checked Sources selection without duplicating the NotePicker grid.
 */
export const Composer: React.FC<{
  material: Material;
  title: string;
  note?: string;
  action: string;
  onMake: () => void;
  busy: boolean;
  working?: string;
  aside?: React.ReactNode;
  embedded?: boolean;
  children?: React.ReactNode;
}> = ({ material, title, note, action, onMake, busy, working, aside, embedded = false, children }) => {
  const { choices, picked, topic, ready, loading } = material;
  if (busy && working) {
    const work = <Working title={working} note="This can take up to a minute" className={embedded ? 'py-6 [&_div]:h-20' : undefined} />;
    return embedded ? work : <Card>{work}</Card>;
  }
  const using = [picked.length && `${picked.length} source${picked.length === 1 ? '' : 's'}`, topic.trim() && 'your topic'].filter(Boolean).join(' and ');

  if (embedded) {
    return (
      <form onSubmit={e => { e.preventDefault(); if (ready) onMake(); }} className="grid gap-3.5">
        <div>
          <h2 className="text-[20px] leading-tight">{title}</h2>
          {note && <p className="mt-1 text-[14px] text-muted">{note}</p>}
        </div>
        {children}
        <p className="rounded-item bg-field px-3 py-2 text-[13px] text-muted">
          {picked.length
            ? `Using ${picked.length} checked source${picked.length === 1 ? '' : 's'} from Sources`
            : choices.length
              ? 'No sources checked — check sources on the left or enter a topic below'
              : 'Add notes in Sources or enter a topic below'}
        </p>
        <Field label={picked.length ? 'Focus on one topic (optional)' : 'Or type a topic'}>
          <Input value={topic} onChange={e => material.setTopic(e.target.value)} maxLength={500} placeholder="For example, deadlocks" className="h-11 text-[15px]" />
        </Field>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button type="submit" isLoading={busy || loading} disabled={!ready} className="max-sm:w-full">{action}</Button>
          {aside}
          <p className="text-[13px] text-muted" role="status">{using ? `Using ${using}` : 'Pick a source or topic first'}</p>
        </div>
      </form>
    );
  }

  return (
    <Card>
      <form onSubmit={e => { e.preventDefault(); if (ready) onMake(); }}>
      <h2>{title}</h2>
      {note && <p className="mt-1 text-muted">{note}</p>}
      {children && <div className="mt-5">{children}</div>}
      <h3 className="mb-2 mt-6">{choices.length ? 'Choose your notes' : 'Add your notes'}</h3>
      <NotePicker material={material} />
      <div className="mt-6">
        <Field label={picked.length ? 'Focus on one topic (optional)' : 'Or type a topic'}>
          <Input value={topic} onChange={e => material.setTopic(e.target.value)} maxLength={500} placeholder="For example, deadlocks" />
        </Field>
      </div>
        <div className={cn('mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 bg-panel py-3', ready && 'sticky bottom-[5.5rem] z-10 lg:bottom-24')}>
          <Button type="submit" size="lg" isLoading={busy || loading} disabled={!ready} className="max-sm:w-full">{action}</Button>
          {aside}
          <p className="text-muted" role="status">{using ? `Using ${using}` : 'Choose a note, upload one or type a topic first'}</p>
        </div>
      </form>
    </Card>
  );
};
