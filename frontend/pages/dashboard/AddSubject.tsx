import React, { useState } from 'react';
import { Button, Field, Input, Modal, Select } from '../../components/UIComponents';
import { Subject } from '../../types';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

export const AddSubject: React.FC<{ onAdd: (subject: Subject) => Promise<boolean | void>; onClose: () => void }> = ({ onAdd, onClose }) => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    const name = text('name');
    if (!name) {
      setError('Enter a subject name.');
      return;
    }
    setError(null);
    const day = text('schedule_day'), time = text('schedule_time');
    setSaving(true);
    const saved = await onAdd({
      id: Date.now().toString(),
      name,
      teacher: text('teacher'),
      attendance: 100,
      credits: Number(text('credits') || 3),
      progress: 0,
      color: '',
      examDate: text('exam_date') || undefined,
      nextClass: day ? `${day.slice(0, 3)} ${time}`.trim() : '',
      schedule: day ? [{ day, time, room: text('schedule_room'), type: 'Lecture' }] : [],
    });
    setSaving(false);
    if (saved === false) return;
    onClose();
  };

  return (
    <Modal title="New subject" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-5 pb-4">
        <div className="grid gap-1.5">
          <Field label="Subject">
            <Input name="name" required autoFocus autoComplete="off" placeholder="Operating Systems" onChange={() => error && setError(null)} />
          </Field>
          {error && <p role="alert" className="text-[14px] text-danger">{error}</p>}
        </div>
        <Field label="Exam date" hint="Leave it empty if it isn't announced yet"><Input name="exam_date" type="date" /></Field>
        <details>
        <summary className="w-fit cursor-pointer rounded-item font-medium">Teacher and class time (optional)</summary>
        <div className="mt-5 grid gap-5">
        <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
          <Field label="Teacher"><Input name="teacher" autoComplete="off" placeholder="Dr Farooq" /></Field>
          <Field label="Credits"><Input name="credits" type="number" defaultValue="3" min="1" max="6" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <Field label="Class day" className="max-sm:col-span-2">
            <Select name="schedule_day" className="w-full"><option value="">No class yet</option>{DAYS.map(day => <option key={day}>{day}</option>)}</Select>
          </Field>
          <Field label="Time"><Input name="schedule_time" placeholder="10:00 AM" /></Field>
          <Field label="Room"><Input name="schedule_room" placeholder="B-204" /></Field>
        </div>
        </div>
        </details>
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" isLoading={saving}>Add subject</Button>
        </div>
      </form>
    </Modal>
  );
};
