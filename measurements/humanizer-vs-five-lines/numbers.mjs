// Did the humanizer keep the numbers? Its card says every number survives. For each humanizer
// output, compares the numbers in its input with the numbers in its output (8k = 8,000, "four" = 4).
//
//   node numbers.mjs
import { readFileSync } from 'node:fs';

const hum = JSON.parse(readFileSync(new URL('./humanized.json', import.meta.url), 'utf8'));
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, twenty: 20 };
function nums(s) {
  const out = new Set();
  for (const m of s.matchAll(/(\d[\d,]*(?:\.\d+)?)\s?(k\b)?/giu)) {
    let n = Number(m[1].replace(/,/gu, ''));
    if (m[2]) n *= 1000;
    out.add(n);
  }
  for (const m of s.toLowerCase().matchAll(/\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty)\b/gu)) out.add(WORDS[m[1]]);
  return out;
}
for (const [q, run] of Object.entries(hum.runs)) {
  let lost = 0; let added = 0; let clean = 0;
  for (const [k, r] of Object.entries(run.calls)) {
    const a = nums(r.input); const b = nums(r.text);
    const l = [...a].filter((n) => !b.has(n) && n !== 1); const ad = [...b].filter((n) => !a.has(n) && n !== 1);
    if (!l.length && !ad.length) { clean++; continue; }
    if (l.length) lost++; if (ad.length) added++;
    console.log(`${q} ${k}: lost [${l}] added [${ad}]`);
  }
  console.log(`== ${q}: ${clean} of ${Object.keys(run.calls).length} keep the same set of numbers; ${lost} drop one, ${added} add one\n`);
}
