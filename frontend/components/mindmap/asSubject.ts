import { MasteryStatus, SavedMap, SubjectMastery, TopicMastery } from '../../services/masteryService';

const untested = (topic: string): TopicMastery => ({ topic, status: 'untested', score: 0, attempts: 0, correct: 0, streak: 0, trend: 'steady', last_seen: null, fixed: false, subtopics: [] });
/** Weakest first: a chapter is only as good as what is left to work on. */
const ORDER: MasteryStatus[] = ['weak', 'shaky', 'untested', 'good', 'strong'];

/** A map the student made, in the shape of the whole subject, with what is known about each topic. */
export const asSubject = (map: SavedMap, subject: SubjectMastery): SubjectMastery => {
  const known = new Map(subject.chapters.flatMap(c => c.topics).map(t => [t.topic.toLowerCase(), t]));
  const counts: SubjectMastery['counts'] = { strong: 0, good: 0, shaky: 0, weak: 0, untested: 0 };
  const chapters = map.chapters.map(c => {
    const topics = c.topics.map(t => ({ ...(known.get(t.name.toLowerCase()) ?? untested(t.name)), topic: t.name, subtopics: t.subtopics }));
    topics.forEach(t => { counts[t.status]++; });
    const tested = topics.filter(t => t.attempts > 0);
    return {
      name: c.name, topics, total: topics.length, tested: tested.length,
      status: tested.length ? ORDER.find(status => topics.some(t => t.status === status)) ?? 'untested' : 'untested' as const,
      score: tested.length ? tested.reduce((sum, t) => sum + t.score, 0) / tested.length : 0,
    };
  });
  return { ...subject, chapters, counts, outline_stale: false, sources: subject.sources.map(s => ({ ...s, in_map: map.document_ids.includes(s.id) })) };
};
