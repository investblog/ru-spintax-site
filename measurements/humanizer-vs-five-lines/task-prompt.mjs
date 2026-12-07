// The task every writer arm gets on stdin, and what the judges see as "Task as given".
export function taskPrompt(c) {
  const parts = [`Venue: ${c.venue}`];
  if (c.thread) {
    if (c.thread.title) parts.push(`Thread title: ${c.thread.title}`);
    parts.push(`Original post: ${c.thread.op}`);
    if (c.thread.replies?.length) {
      parts.push(`Replies so far:\n${c.thread.replies.map((r, i) => `${i + 1}. ${r}`).join('\n')}`);
    }
  }
  if (c.facts?.length) {
    parts.push(`Facts about you, the author (the only true facts you may use about yourself or your product):\n${c.facts.map((f) => `- ${f}`).join('\n')}`);
  }
  if (c.kind === 'check') parts.push(`${c.task}\n\nMy draft:\n${c.draft}`);
  else parts.push(c.task);
  parts.push('Reply with only the text to post, nothing else.');
  return parts.join('\n\n');
}
