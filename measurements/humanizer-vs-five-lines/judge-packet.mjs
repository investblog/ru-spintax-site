// Builds the blind packet the judges read: every case, sample 1 of each of the five arms, labels
// A–E shuffled per case. The key goes to judge-key.json, which the judges never see.
//
//   node judge-packet.mjs      # writes judges/packet.md and judge-key.json
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { split } from './split.mjs';
import { taskPrompt } from './task-prompt.mjs';

const HERE = new URL('.', import.meta.url);
const { cases } = JSON.parse(readFileSync(new URL('./cases.json', HERE), 'utf8'));
const gen = JSON.parse(readFileSync(new URL('./generations.json', HERE), 'utf8'));
const hum = JSON.parse(readFileSync(new URL('./humanized.json', HERE), 'utf8'));

const ARMS = ['raw', 'humanizer-q3', 'humanizer-q8', 'five-lines', 'skill'];
const textOf = (arm, id) => (arm.startsWith('humanizer-')
  ? hum.runs[arm.slice(10)].calls[`${id}#1`].text
  : gen.calls[`${id}/${arm}#1`].text);

// Seeded shuffle so the packet can be rebuilt byte for byte.
let s = 20261207;
const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

const key = {};
let md = `# Blind packet: ${cases.length} cases, five candidate texts each

Each case shows the task exactly as the writers got it, then five candidates labelled A–E.
Labels are shuffled independently per case. Some candidates add a note to the author after the
post; it is shown separately and is not part of what would be posted.
`;
for (const c of cases) {
  const order = shuffle(ARMS);
  key[c.id] = Object.fromEntries(order.map((arm, i) => ['ABCDE'[i], arm]));
  md += `\n---\n\n## Case ${c.id} (${c.kind === 'check' ? 'CHECK: the author asked for a check of their own draft' : 'WRITE'})\n\n`;
  md += `### Task as given\n\n${taskPrompt(c).replace(/^/gmu, '> ')}\n`;
  order.forEach((arm, i) => {
    const { post, note } = split(textOf(arm, c.id));
    md += `\n### Candidate ${'ABCDE'[i]}\n\n${post.replace(/^/gmu, '    ')}\n`;
    if (note) md += `\nNote to the author (not posted):\n\n${note.replace(/^/gmu, '    ')}\n`;
  });
}
mkdirSync(new URL('./judges/', HERE), { recursive: true });
writeFileSync(new URL('./judges/packet.md', HERE), md);
writeFileSync(new URL('./judge-key.json', HERE), `${JSON.stringify(key, null, 2)}\n`);
console.log(`packet: ${cases.length} cases, ${md.length} chars`);
