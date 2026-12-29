// One full answer from Nova: streamed text, then what it did, its source, an offer and follow-ups.
const reply = `A **deadlock** is when processes wait on each other in a circle, so none can move.

1. Mutual exclusion
2. Hold and wait
3. No preemption
4. Circular wait

Break any one and it can't happen. Numbering resources breaks the last:

\`\`\`python
lock(printer)  # always 1 first
lock(scanner)  # then 2
\`\`\``;
const line = value => JSON.stringify(value) + '\n';
const result = {
  reply,
  actions: [], skipped: [],
  suggestions: [{ reason: 'You asked about this twice', action: { type: 'add_task', title: 'Practise deadlock questions', body: '', due: null, subject_id: null, section: null } }],
  sources: [{ filename: 'Deadlocks handout.pdf', page_start: 4, page_end: 4, quote: 'All four conditions must hold at the same time.' }],
  follow_ups: ['Quiz me on this', "Show the Banker's algorithm"],
};
module.exports = { routes: {
  'POST /assistant/command/stream': () => line({ type: 'delta', text: reply }) + line({ type: 'done', result }),
  'POST /voice/transcribe': { text: 'What is a deadlock?' },
} };
