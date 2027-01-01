// One full answer from Ollie: streamed text, then what it did, its source, an offer and follow-ups.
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
// A live talk never reaches OpenAI here: LIVE=broke is a day with no budget left, LIVE=paused a paused account.
const refusal = { broke: [429, 'That’s all the AI for today. It resets at midnight.'], paused: [403, 'AI is paused on your account. Contact your IntelliPrep admin.'] }[process.env.LIVE];
module.exports = { routes: {
  'POST /live/sessions': refusal ? { __status: refusal[0], json: { detail: refusal[1] } } : { id: 'live-1', sdp: 'v=0', model: 'gpt-realtime-mini', max_seconds: 600 },
  'POST /live/sessions/*/usage': { left: .6, end: false, reason: null },
  'POST /live/sessions/*/notes': { passages: [{ text: 'All four conditions must hold at the same time.', source: 'Deadlocks handout.pdf, p. 4' }] },
  'POST /live/sessions/*/end': { seconds: 42, cost_usd: .01 },
  'POST /assistant/command/stream': () => line({ type: 'delta', text: reply }) + line({ type: 'done', result }),
  'POST /voice/transcribe': { text: 'What is a deadlock?' },
} };
