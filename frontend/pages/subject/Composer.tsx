import React from 'react';
import { Upload } from 'lucide-react';
import { Disclosure } from '../../components/Disclosure';
import { Button, Card, Field, Input, Spinner, Working } from '../../components/UIComponents';
import { FileTile } from './FileButton';
import { Material } from './useMaterial';

/** Adds a note from here and uses it straight away. */
export const AddNote: React.FC<{ material: Material; onAdded?: (name: string) => void }> = ({ material, onAdded = material.pick }) => {
  const add = async (file: File) => { if (await material.addFile(file)) onAdded(file.name); };
  return (
    <FileTile onFile={add} uploading={material.uploading} className="flex min-h-11 w-full items-center gap-3 rounded-item text-left text-muted transition-colors hover:text-ink">
      {material.uploading ? <Spinner /> : <Upload className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />}
      {material.uploading ? 'Reading your file' : 'Upload notes'}
    </FileTile>
  );
};

/** What the next thing will be made from, in a few words. */
const using = ({ choices, picked, topic, listed, source }: Material) => {
  if (!choices.length) return listed ? undefined : 'Loading';
  if (picked.length) return picked.length === choices.length && picked.length > 1 ? `All ${picked.length} notes` : picked.length === 1 ? picked[0] : `${picked.length} of ${choices.length} notes`;
  if (!topic.trim()) return 'None chosen';
  return source.subjectId ? 'The pages on your topic' : 'None, only your topic';
};

/**
 * A topic and the button that makes something from it. The notes it uses are one line that opens
 * to change them, because every note is chosen to begin with.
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
  children?: React.ReactNode;
}> = ({ material, title, note, action, onMake, busy, working, aside, children }) => {
  const { choices, picked, topic, ready, loading, listed } = material;
  if (busy && working) return <Card><Working title={working} note="This can take up to a minute" /></Card>;
  return (
    <Card>
      <form onSubmit={e => { e.preventDefault(); if (ready) onMake(); }}>
        <h2>{title}</h2>
        {note && <p className="mt-1 text-[15px] text-muted">{note}</p>}
        <div className="mt-5 flex flex-wrap items-end gap-3">
          <Field label={picked.length ? 'Topic (optional)' : 'Topic'} className="min-w-0 flex-1 basis-60">
            <Input value={topic} onChange={e => material.setTopic(e.target.value)} maxLength={500} placeholder="For example, deadlocks" />
          </Field>
          <Button type="submit" isLoading={busy || loading} disabled={!ready} className="max-sm:w-full">{action}</Button>
          {aside}
        </div>
        {!ready && !loading && listed && <p className="mt-2 text-[15px] text-muted" role="status">{choices.length ? 'Choose a note or type a topic' : 'Type a topic, or upload your notes'}</p>}
        <div className="mt-4">
          {choices.length > 0 ? (
            <Disclosure label="Notes" status={using(material)}>
              <div role="group" aria-label="Notes to use" className="pb-2">
                {choices.map(({ name, loading: opening }) => (
                  <label key={name} className="flex min-h-11 cursor-pointer items-center gap-3 py-1.5">
                    <input type="checkbox" checked={picked.includes(name)} onChange={() => material.togglePicked(name)} className="h-[18px] w-[18px] shrink-0 cursor-pointer accent-ink" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
                    {opening && <Spinner className="shrink-0 text-muted" />}
                  </label>
                ))}
                <AddNote material={material} />
              </div>
            </Disclosure>
          ) : listed && <AddNote material={material} />}
          {children}
        </div>
      </form>
    </Card>
  );
};
