import React, { useId, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button, Field, IconButton, Input, Modal, Row, Select } from '../../components/UIComponents';
import { formatDue } from '../../services/studyStore';
import { Subject } from '../../types';

type Schedule = NonNullable<Subject['schedule']>;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const AddClass: React.FC<{ onAdd: (item: Schedule[number]) => void; onClose: () => void }> = ({ onAdd, onClose }) => {
  const form = useId();
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    onAdd({ day: String(data.get('schedule_day')), time: String(data.get('schedule_time')).trim(), room: String(data.get('schedule_room')).trim(), type: 'Lecture' });
    onClose();
  };
  return (
    <Modal title="Add a class" onClose={onClose} footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button type="submit" form={form}>Save class</Button>
    </>}>
      <form id={form} onSubmit={submit} className="grid gap-5">
        <Field label="Day"><Select name="schedule_day" className="w-full">{DAYS.map(day => <option key={day}>{day}</option>)}</Select></Field>
        <Field label="Time"><Input name="schedule_time" required maxLength={60} placeholder="10:00 to 11:30" /></Field>
        <Field label="Room"><Input name="schedule_room" maxLength={60} placeholder="B-204" /></Field>
      </form>
    </Modal>
  );
};

/** The exam date, who teaches it, and this subject's classes. */
export const Timetable: React.FC<{
  examDate?: string;
  schedule: Schedule;
  /** The teacher and credits, in one line. */
  about?: string;
  onExamDate?: (date: string) => void;
  onSchedule?: (schedule: Schedule) => void;
}> = ({ examDate, schedule, about, onExamDate, onSchedule }) => {
  const [adding, setAdding] = useState(false);
  return (
    <div className="max-w-[640px]">
      {about && <p className="text-[15px] text-muted">{about}</p>}
      <div>
        <Row title={onExamDate ? <label htmlFor="exam-date">Exam</label> : 'Exam'} className="flex-nowrap [&>div:first-child]:basis-0">
          {onExamDate
            ? <Input id="exam-date" type="date" key={examDate} defaultValue={examDate?.slice(0, 10) ?? ''} className="w-[190px] bg-panel" onBlur={e => { if (e.target.value !== (examDate?.slice(0, 10) ?? '')) onExamDate(e.target.value); }} />
            : <span className="text-muted">{examDate ? formatDue(examDate.slice(0, 10)) : 'No date yet'}</span>}
        </Row>
        {schedule.map((item, i) => (
          <Row key={i} title={item.day} note={[item.type, item.room].filter(Boolean).join(', ')} className="flex-nowrap [&>div:first-child]:basis-0">
            <span className="tabular-nums">{item.time}</span>
            {onSchedule && <IconButton size="sm" icon={X} label={`Remove ${item.day} class`} className="-mr-2" onClick={() => onSchedule(schedule.filter((_, other) => other !== i))} />}
          </Row>
        ))}
      </div>
      {onSchedule && <Button variant="ghost" size="sm" icon={Plus} className="-ml-3.5" onClick={() => setAdding(true)}>Add a class</Button>}
      {adding && onSchedule && <AddClass onAdd={item => onSchedule([...schedule, item])} onClose={() => setAdding(false)} />}
    </div>
  );
};
