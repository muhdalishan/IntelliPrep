import React, { useState } from 'react';
import { Button, Field, Input, Modal } from '../UIComponents';
import { notify } from '../Feedback';
import { createGroup, GroupDetail, joinGroup } from '../../services/groupService';
import { messageOf } from './parts';

export type GroupFormKind = 'create' | 'join';

const WORDS = {
  create: { title: 'New group', label: 'Group name', placeholder: 'Operating Systems, section B', action: 'Create group' },
  join: { title: 'Join a group', label: 'Invite code', placeholder: '7F3A9C21', action: 'Join group' },
};

/** Start a group, or join one with a classmate's code. */
export const GroupForm: React.FC<{ kind: GroupFormKind; onDone: (group: GroupDetail) => void; onClose: () => void }> = ({ kind, onDone, onClose }) => {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const words = WORDS[kind];
  const text = value.trim();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { onDone(await (kind === 'create' ? createGroup(text) : joinGroup(text))); }
    catch (error) { notify(messageOf(error), 'error'); setBusy(false); }
  };
  return (
    <Modal title={words.title} onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button type="submit" form="group-form" isLoading={busy} disabled={kind === 'create' ? !text : text.length < 4}>{words.action}</Button>
    </>}>
      <form id="group-form" onSubmit={submit}>
        <Field label={words.label} hint={kind === 'join' ? 'Anyone in the group can find it in the group details' : undefined}>
          <Input value={value} onChange={e => setValue(kind === 'join' ? e.target.value.toUpperCase() : e.target.value)} maxLength={kind === 'join' ? 16 : 80} placeholder={words.placeholder}
            autoComplete="off" autoCapitalize={kind === 'join' ? 'characters' : 'sentences'} className={kind === 'join' ? 'tabular-nums tracking-[.08em]' : undefined} />
        </Field>
      </form>
    </Modal>
  );
};
