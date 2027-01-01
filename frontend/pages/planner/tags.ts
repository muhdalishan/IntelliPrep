import { KanbanTask, TagColor, TaskTag } from '../../types';

// Tags on tasks: a word and a colour. The ones a student has used are offered again next time.

export const MOST_TAGS = 5;
export const TAG_COLORS: { id: TagColor; label: string; hex: string }[] = [
  { id: 'orange', label: 'Orange', hex: '#f97b4f' },
  { id: 'yellow', label: 'Yellow', hex: '#e3b011' },
  { id: 'green', label: 'Green', hex: '#3fae68' },
  { id: 'teal', label: 'Teal', hex: '#22a6a6' },
  { id: 'blue', label: 'Blue', hex: '#4b8bf5' },
  { id: 'violet', label: 'Violet', hex: '#9a75ea' },
  { id: 'pink', label: 'Pink', hex: '#e667a4' },
  { id: 'grey', label: 'Grey', hex: '#8b8f98' },
];
const STARTERS: TaskTag[] = [{ name: 'Exam', color: 'orange' }, { name: 'Homework', color: 'blue' }, { name: 'Reading', color: 'green' }];

export const hexOf = (color: TagColor) => (TAG_COLORS.find(c => c.id === color) ?? TAG_COLORS[7]).hex;
export const sameTag = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Every tag in use, each once, in order of name. */
export const tagsIn = (tasks: KanbanTask[]): TaskTag[] => {
  const found = new Map<string, TaskTag>();
  for (const tag of tasks.flatMap(t => t.tags ?? [])) if (!found.has(tag.name.toLowerCase())) found.set(tag.name.toLowerCase(), tag);
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
};

/** The chosen tags plus one typed but not added yet. A tag that already exists keeps its colour, so it looks the same on every task. */
export const withDraft = (used: TaskTag[], picked: TaskTag[], draft: TaskTag): TaskTag[] => {
  const name = draft.name.trim();
  if (!name || picked.length >= MOST_TAGS || picked.some(p => sameTag(p.name, name))) return picked;
  return [...picked, tagChoices(used, picked).find(c => sameTag(c.name, name)) ?? { name, color: draft.color }];
};

/** The tags to choose from: the student's own, then a few to start with. */
export const tagChoices = (used: TaskTag[], picked: TaskTag[]): TaskTag[] =>
  [...used, ...picked, ...STARTERS].filter((tag, i, all) => all.findIndex(t => sameTag(t.name, tag.name)) === i);
