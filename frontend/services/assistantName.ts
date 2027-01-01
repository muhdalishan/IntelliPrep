// What the assistant is called: Ollie, unless the student gave it a name of their own.

const KEY = 'nova_name';
export const ASSISTANT = 'Ollie';

/** Every browser once saved the old name, Nova, without the student choosing it. */
export const assistantName = () => {
  const saved = localStorage.getItem(KEY)?.trim();
  return !saved || saved === 'Nova' ? ASSISTANT : saved;
};
export const saveAssistantName = (name: string) => localStorage.setItem(KEY, name);
