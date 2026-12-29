import type { SharedResource } from '../../services/groupService';

const safeName = (title: string) => title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'shared';

const saveText = (filename: string, text: string, type: string) => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const csvCell = (value: string) => `"${value.replace(/"/g, '""')}"`;

/** Downloads a shared quiz, deck or summary as a file (documents download as their own file). */
export const downloadResource = (resource: SharedResource) => {
  const name = safeName(resource.title);
  if (resource.kind === 'summary') {
    saveText(`${name}.md`, `# ${resource.title}\n\n${resource.content}\n`, 'text/markdown');
  } else if (resource.kind === 'deck') {
    // CSV opens in Excel and imports into Anki or Quizlet.
    const rows = ['Front,Back', ...resource.cards.map(c => `${csvCell(c.front)},${csvCell(c.back)}`)];
    saveText(`${name}.csv`, `\ufeff${rows.join('\r\n')}\r\n`, 'text/csv');
  } else if (resource.kind === 'quiz') {
    const letters = 'ABCD';
    const body = resource.questions.map((q, i) => [
      `${i + 1}. ${q.question}`,
      ...q.options.map((o, j) => `   ${letters[j]}) ${o}`),
      `   Answer: ${letters[q.correct_index]}. ${q.explanation}`,
    ].join('\n')).join('\n\n');
    saveText(`${name}.txt`, `${resource.title}\n${'='.repeat(resource.title.length)}\n\n${body}\n`, 'text/plain');
  }
};
