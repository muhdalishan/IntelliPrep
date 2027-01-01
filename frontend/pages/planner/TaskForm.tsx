import React, { useId, useState } from 'react';
import { Button, Field, Input, Modal, Select } from '../../components/UIComponents';
import { SubjectSummary } from '../../hooks/useAllSubjects';
import { TaskTag } from '../../types';
import { STAGES, Status } from './stages';
import { withDraft } from './tags';
import { TagPicker } from './TagPicker';
import { NewTask, PlannerTask } from './usePlannerTasks';
import { read, remember } from './words';

/** The pop-up that creates a task, or changes one. `onSave` resolves to whether it was saved. */
export const TaskForm: React.FC<{
  subjects: SubjectSummary[];
  used: TaskTag[];
  task?: PlannerTask;
  /** Where a new task starts. */
  subjectId?: string;
  status?: Status;
  onSave: (task: NewTask) => Promise<boolean>;
  onClose: () => void;
}> = ({ subjects, used, task, subjectId, status = 'todo', onSave, onClose }) => {
  const form = useId();
  const [title, setTitle] = useState(task?.title ?? '');
  const [subject, setSubject] = useState(() => {
    const wanted = task?.subjectId ?? subjectId ?? read('ip_task_subject', '');
    return subjects.some(s => s.id === wanted) ? wanted : subjects[0].id;
  });
  const [stage, setStage] = useState<Status>(task?.status ?? status);
  const [tags, setTags] = useState<TaskTag[]>(task?.tags ?? []);
  const [draft, setDraft] = useState<TaskTag>({ name: '', color: 'orange' });
  const [saving, setSaving] = useState(false);
  const groups = subjects.find(s => s.id === subject)?.sharedIn ?? [];

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    const saved = await onSave({ subjectId: subject, title: title.trim(), status: stage, tags: withDraft(used, tags, draft) });
    setSaving(false);
    if (!saved) return; // what was typed stays, to try again
    if (!task) remember('ip_task_subject', subject);
    onClose();
  };

  return (
    <Modal title={task ? 'Edit task' : 'Create task'} onClose={onClose} footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button type="submit" form={form} isLoading={saving} disabled={!title.trim()}>{task ? 'Save' : 'Create task'}</Button>
    </>}>
      <form id={form} onSubmit={save} className="grid gap-5">
        <Field label="Task"><Input value={title} onChange={e => setTitle(e.target.value)} maxLength={200} autoComplete="off" placeholder="For example, redo past paper 2024" /></Field>
        <div className="grid gap-5 sm:grid-cols-2">
          {/* A task stays with the subject it was made for. */}
          <Field label="Subject">
            <Select value={subject} disabled={Boolean(task)} onChange={e => setSubject(e.target.value)} className="w-full">
              {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Column">
            <Select value={stage} onChange={e => setStage(e.target.value as Status)} className="w-full">
              {STAGES.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
            </Select>
          </Field>
        </div>
        {groups.length > 0 && <p className="-mt-2 text-[15px] text-muted">Everyone in {groups.join(', ')} can see this task</p>}
        <TagPicker used={used} picked={tags} onChange={setTags} draft={draft} onDraft={setDraft} />
      </form>
    </Modal>
  );
};
