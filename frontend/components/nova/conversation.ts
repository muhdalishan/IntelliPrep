// What happens in a live talk with Ollie, without the browser or React: OpenAI's events go in,
// and what to send back comes out. The server never answers by itself (create_response is off), so
// what the student points at can be added after their words and before the answer is asked for.

export type Mode = 'listening' | 'thinking' | 'speaking';

export interface Moment {
  mode: Mode;
  /** The student is talking right now. */
  heard: boolean;
  /** What Ollie is saying, as far as it has been written. */
  caption: string;
  /** When Ollie's voice started, so the caption can keep pace with it. */
  since: number;
  /** An answer didn't come; cleared when the student next speaks. */
  failed: boolean;
}

/** One part of a message: words, or a picture of what is pointed at. */
export type Part = { type: 'input_text'; text: string } | { type: 'input_image'; image_url: string; detail: 'low' };

interface OutputItem { type: string; name?: string; call_id?: string; arguments?: string }
export interface LiveEvent {
  type: string;
  delta?: string;
  response?: { id?: string; status?: string; usage?: unknown; output?: OutputItem[] };
  error?: { code?: string | null; message?: string; event_id?: string | null };
}

interface Wiring {
  send: (event: object) => void;
  /** The student started talking: note what they point at. */
  onSpeech: () => void;
  /** They finished: what they point at, or null if Ollie already knows. */
  pointed: () => Part[] | null;
  /** Looks in the student's notes. Resolves with text for Ollie, also when it fails. */
  search: (query: string) => Promise<string>;
  onUsage: (responseId: string | null, usage: unknown) => void;
  onAnswer: (text: string) => void;
  onProblem: (message: string) => void;
  onChange: (moment: Moment) => void;
}

export const QUIET: Moment = { mode: 'listening', heard: false, caption: '', since: 0, failed: false };

const queryOf = (args: string | undefined): string => {
  try {
    const query: unknown = JSON.parse(args ?? '').query;
    return typeof query === 'string' ? query.trim() : '';
  } catch {
    return '';
  }
};

/** Shows that an answer stopped in the middle of a sentence. */
const cutOff = (text: string) => text.trim().replace(/(?<![.!?])$/, '…');

export const createConversation = (wire: Wiring) => {
  let heard = false;
  /** Something was said (or looked up) that has no answer yet. */
  let owed = false;
  /** From asking for an answer until response.done: OpenAI allows one at a time. */
  let answering = false;
  let playing = false;
  let interrupted = false;
  let searches = 0;
  let asked = 0;
  let caption = '';
  let since = 0;
  let failed = false;
  let over = false;

  const show = () => wire.onChange({
    mode: playing && !heard ? 'speaking' : !heard && (answering || owed || searches) ? 'thinking' : 'listening', heard, caption, since, failed,
  });

  const answer = () => {
    if (!owed || answering || heard || searches) return;
    owed = false;
    answering = true;
    interrupted = false;
    caption = '';
    wire.send({ type: 'response.create', event_id: `ask_${++asked}` });
  };

  const lookUp = async ({ name, call_id, arguments: args }: OutputItem) => {
    searches += 1;
    const query = name === 'search_notes' ? queryOf(args) : '';
    // Always waits, so every search in an answer is counted before the first one is over.
    const output = await (query ? wire.search(query) : Promise.resolve(JSON.stringify({ error: 'Nothing to search for' })));
    if (over) return;
    searches -= 1;
    owed = true;
    wire.send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id, output } });
    answer();
    show();
  };

  const finished = ({ id, status, usage, output }: NonNullable<LiveEvent['response']>) => {
    answering = false;
    wire.onUsage(id ?? null, usage ?? null);
    if (caption.trim()) wire.onAnswer(interrupted ? cutOff(caption) : caption.trim());
    failed = status === 'failed';
    if (status === 'completed') output?.filter(item => item.type === 'function_call').forEach(item => { void lookUp(item); });
    answer();
  };

  const receive = (event: LiveEvent) => {
    if (over) return;
    switch (event.type) {
      case 'input_audio_buffer.speech_started':
        heard = true;
        failed = false;
        wire.onSpeech();
        // Talking over Ollie stops it. The server does this too, but not for an answer asked for a moment ago.
        if (answering) { interrupted = true; wire.send({ type: 'response.cancel' }); }
        if (answering || playing) wire.send({ type: 'output_audio_buffer.clear' });
        break;
      case 'input_audio_buffer.committed': {
        heard = false;
        owed = true;
        const content = wire.pointed();
        if (content) wire.send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content } });
        answer();
        break;
      }
      case 'response.output_audio_transcript.delta':
        caption += event.delta ?? '';
        break;
      case 'output_audio_buffer.started':
        playing = true;
        since = Date.now();
        break;
      case 'output_audio_buffer.stopped':
      case 'output_audio_buffer.cleared':
        playing = false;
        break;
      case 'response.done':
        finished(event.response ?? {});
        break;
      case 'error': {
        const { code, message, event_id } = event.error ?? {};
        if (code === 'response_cancel_not_active') return;
        if (event_id === `ask_${asked}`) {
          // Another answer is still being finished: ask again when it is done.
          if (code === 'conversation_already_has_active_response') owed = true;
          else { answering = false; failed = true; }
        }
        wire.onProblem(message ?? 'Unknown live error');
        break;
      }
      default:
        return;
    }
    show();
  };

  /** Ends the talk; an answer cut off half way is still kept. */
  const close = () => {
    if (over) return;
    over = true;
    if (answering && caption.trim()) wire.onAnswer(cutOff(caption));
  };

  return { receive, close };
};

const LINE = 46;
const LETTERS_A_SECOND = 15;

/** The line of the caption being said about now: the words arrive well before the voice does. */
export const captionLine = (caption: string, seconds: number): string => {
  const lines: string[] = [];
  for (const word of caption.split(/\s+/).filter(Boolean)) {
    const last = lines.length - 1;
    if (last >= 0 && lines[last].length + word.length < LINE) lines[last] += ` ${word}`;
    else lines.push(word);
  }
  let said = seconds * LETTERS_A_SECOND;
  return lines.find(line => (said -= line.length + 1) < 0) ?? lines[lines.length - 1] ?? '';
};
