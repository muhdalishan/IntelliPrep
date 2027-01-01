import React, { useId, useState } from 'react';
import { Button, Field, Input, Modal } from '../UIComponents';
import { NotePicker } from './NotePicker';

export interface MakeRequest { notes: string[]; name: string; topic: string }
const NOTHING: MakeRequest = { notes: [], name: '', topic: '' };
/** The most notes the server joins at once. */
const MOST = 20;

interface Options {
  title: string;
  note: string;
  notes: { id: string; name: string }[];
  /** What the button says for this choice. */
  action: (request: MakeRequest) => string;
  /** Resolves to whether it worked; what was chosen stays for another try if not. */
  onMake: (request: MakeRequest) => Promise<boolean>;
  /** It can be given a name. */
  named?: boolean;
  /** A topic alone isn't enough. */
  needsNotes?: boolean;
  /** Under the notes, such as a way to add one. `add` ticks it. */
  extra?: (add: (id: string) => void) => React.ReactNode;
  /** Choices of its own, above the notes. */
  settings?: React.ReactNode;
}

const MakeDialog: React.FC<Omit<Options, 'onMake'> & { asked: MakeRequest; onAsk: React.Dispatch<React.SetStateAction<MakeRequest>>; onMake: () => void; onClose: () => void }> = ({ title, note, notes, action, named, needsNotes, extra, settings, asked, onAsk, onMake, onClose }) => {
  const form = useId();
  const { name, topic } = asked;
  const set = (change: Partial<MakeRequest>) => onAsk(now => ({ ...now, ...change }));
  const many = asked.notes.length > MOST;
  const ready = !many && (asked.notes.length > 0 || (!needsNotes && Boolean(topic.trim())));
  return (
    <Modal title={title} note={note} onClose={onClose} footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button type="submit" form={form} disabled={!ready}>{action(asked)}</Button>
    </>}>
      <form id={form} onSubmit={e => { e.preventDefault(); if (ready) onMake(); }} className="grid gap-5">
        {settings}
        <div>
          {notes.length > 0 && <NotePicker title="Your notes" notes={notes} picked={asked.notes} onChange={next => set({ notes: next })} />}
          {extra?.(id => onAsk(now => ({ ...now, notes: [...now.notes.filter(n => n !== id), id] })))}
          {many && <p role="alert" className="text-danger">Tick up to {MOST} notes at once</p>}
        </div>
        {named && <Field label="Name (optional)"><Input value={name} onChange={e => set({ name: e.target.value })} maxLength={120} placeholder="For example, Chapter 3" /></Field>}
        <Field label={needsNotes || asked.notes.length ? 'Only one topic (optional)' : 'Or just a topic'}><Input value={topic} onChange={e => set({ topic: e.target.value })} maxLength={needsNotes ? 200 : 500} placeholder="For example, deadlocks" /></Field>
      </form>
    </Modal>
  );
};

/** The pop-up every study tool is made from: tick the notes, then make one thing out of all of them. */
export const useMaker = (options: Options) => {
  const { notes, onMake } = options;
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(NOTHING);
  const make = async () => {
    setOpen(false);
    if (await onMake({ ...asked, topic: asked.topic.trim() })) setAsked(NOTHING);
  };
  return {
    /** Opens it, for a topic when the student came from one. With a single note, that one is ticked. */
    open: (topic?: string) => {
      if (topic) setAsked({ ...NOTHING, topic });
      else if (!asked.notes.length && !asked.topic && notes.length === 1) setAsked({ ...asked, notes: [notes[0].id] });
      setOpen(true);
    },
    /** How many notes the one being made uses. */
    count: asked.notes.length,
    dialog: open && <MakeDialog {...options} asked={asked} onAsk={setAsked} onMake={() => { void make(); }} onClose={() => setOpen(false)} />,
  };
};
