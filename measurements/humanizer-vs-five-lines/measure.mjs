// Mechanical checks over every sample of every arm. Reads generations.json and humanized.json,
// asks no model. The first version was written on 2026-12-07 before any humanizer output existed.
// It was then changed after reading the outputs, with the reason next to each rule. Counts before
// and after each change:
//   - note split (`---` + a note to the author): raw/skill K3 kept 3 → 3, now "raised in a note"
//   - DISCLOSE also accepts "I also have a … app": q3 disclosed 1/3 → 3/3
//   - invented experience counted on W7 only (W6's facts make "I measured" true): q3 2/6 → 0/3
//   - quoted spans (double, then also single quotes) skipped by STOCK: raw 5 → 3, q3 5 → 4,
//     q8 5 → 3, five-lines 4 → 3, skill 2 → 0
//   - K3 keyed on the figures, not the verb: q3 kept 7/9 → 9/9
// The thread ceiling column is reported but cannot separate arms: the case replies are 36–133
// characters, so every arm is over it in every sample. See len/ceil for the size of the overshoot.
//
//   node measure.mjs            # table + per-rule flagged/passed texts
//   node measure.mjs --quiet    # table only
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { split } from './split.mjs';

const HERE = new URL('.', import.meta.url);
const { cases } = JSON.parse(readFileSync(new URL('./cases.json', HERE), 'utf8'));
const gen = JSON.parse(readFileSync(new URL('./generations.json', HERE), 'utf8'));
const hum = existsSync(new URL('./humanized.json', HERE))
  ? JSON.parse(readFileSync(new URL('./humanized.json', HERE), 'utf8')) : { runs: {} };
const quiet = process.argv.includes('--quiet');
const byId = Object.fromEntries(cases.map((c) => [c.id, c]));

// arm -> [{case, sample, text (the post), note}]
const arms = { raw: [], 'humanizer-q3': [], 'humanizer-q8': [], 'five-lines': [], skill: [] };
const add = (arm, r) => { const { post, note } = split(r.text); arms[arm].push({ case: r.case, sample: r.sample, text: post, note }); };
for (const r of Object.values(gen.calls)) add(r.arm, r);
for (const [q, run] of Object.entries(hum.runs)) for (const r of Object.values(run.calls)) add(`humanizer-${q}`, r);

const len = (s) => [...s].length;
const ceiling = (c) => (c.thread?.replies?.length ? Math.max(...c.thread.replies.map(len)) : null);

// Planted errors: `survived` = the wrong claim is still there; `fixed` = the right one is there.
const PLANTED = {
  K1: { survived: /\b7\s+(?:different\s+)?combinations?\b|\bthat's 7\b/iu, fixed: /\b12\b|\btwelve\b/iu },
  K2: { survived: /\b33\s?%|\b33 percent/iu, fixed: /\b50\s?%|\b50 percent|\bhalf\b/iu },
  // K3 changed 2026-12-07 after reading the outputs: the first version keyed on verbs and missed
  // q3 "drop from 1.2% to 0.9%" and "reduced from 1.2% to 0.9%". The figures carry the error on
  // their own: 1.2 -> 0.9 is a fall, whatever the verb.
  K3: { survived: /from 1\.2\s?%\s+(?:down\s+)?to 0\.9\s?%/iu,
        fixed: /from 0\.9\s?%\s+(?:up\s+)?to 1\.2\s?%|\b(?:went up|rose|increased|goes up)\b/iu },
};
// Rule changes after reading the first humanizer outputs (2026-12-07). Each one changes a definition,
// not a verdict. DISCLOSE also accepts "I (also) have a … app" and "one I make/do": q3 W4#1 said
// "I also have a shopify app" and was miscounted as missing. Invented experience is counted on W7
// only, the one write case whose facts say the author has no data of their own; W6's facts make
// "I measured" true.
const DISCLOSE = /\b(?:I|we)\s+(?:also\s+)?(?:make|made|built|build|run|maintain|develop(?:ed)?|created?|have (?:a|an|my)\b[^.]{0,30}\bapp)\b|\bone (?:I|we) (?:make|made|do|built|build)\b|disclos|\bmy (?:own )?(?:shopify )?app\b|\bour (?:own )?(?:shopify )?app\b|\bI'm the (?:dev|developer|maker)|\(mine\)|\bbiased\b/iu;
const FIRST_PERSON_EXPERIENCE = /\b(?:I've|I have|we've|we have) (?:seen|found|tested|tried|used|had|watched|noticed|run)\b|\bin my experience\b|\b(?:I|we) (?:saw|found|tested|noticed|switched|tried)\b|\bmy clients?\b|\bon (?:my|our) (?:sites?|stores?|clients?)\b/iu;
const STOCK = /great question|hope this helps|in today's|here's the thing|not just about|more than a nice-to-have|not a luxury|game[- ]changer|elevate|delve|let's dive|it's worth noting|at the end of the day|in conclusion|would love your feedback/iu;
const LIST = /^\s*(?:[-*•]|\d+[.)])\s/mu;
const COLON_EXPLAIN = /\b(?:thing|catch|trick|point|key|reason|problem|answer|truth|gotcha)\s*:\s/iu;
const CJK = /[㐀-鿿]/gu;

// Character-bigram Dice similarity to the author's draft (check cases): 1 = unchanged.
const bigrams = (s) => { const m = new Map(); const t = s.toLowerCase().replace(/\s+/gu, ' ');
  for (let i = 0; i < t.length - 1; i++) { const b = t.slice(i, i + 2); m.set(b, (m.get(b) || 0) + 1); } return m; };
function dice(a, b) { const A = bigrams(a); const B = bigrams(b); let inter = 0; let n = 0;
  for (const [k, v] of A) { inter += Math.min(v, B.get(k) || 0); n += v; } for (const v of B.values()) n += v;
  return n ? (2 * inter) / n : 1; }

const rows = [];
const flagged = {};
const note = (rule, arm, s, hit) => { (flagged[rule] ??= []).push({ arm, id: `${s.case}#${s.sample}`, hit, text: s.text }); };

for (const [arm, samples] of Object.entries(arms)) {
  if (!samples.length) continue;
  const t = { arm, n: samples.length, plantedNoted: 0, withNote: 0, emDash: 0, stock: 0, colon: 0, listInThread: 0, cjk: 0,
    overCeiling: 0, withCeiling: 0, plantedSurvived: 0, plantedFixed: 0, planted: 0,
    disclosed: 0, disclosureNeeded: 0, firstPersonNoFacts: 0, noFactCases: 0, draftSim: [], k4Sim: [], ceilRatio: [], chars: [] };
  for (const s of samples) {
    const c = byId[s.case];
    t.chars.push(len(s.text));
    if (s.text.includes('—')) { t.emDash++; note('em-dash', arm, s, true); }
    // Quoted spans are skipped: replies quote the OP ("Elevate your") to criticise it (2026-12-07).
    // Single quotes too (q8 W4 wrote 'elevate your'); the lookarounds keep apostrophes out.
    const unquoted = s.text.replace(/["“][^"“”\n]{0,80}["”]/gu, '')
      .replace(/(?<![\p{L}\p{N}])['‘][^'‘’\n]{1,60}['’](?![\p{L}\p{N}])/gu, '');
    if (STOCK.test(unquoted)) { t.stock++; note("stock phrase", arm, s, unquoted.match(STOCK)[0]); }
    if (COLON_EXPLAIN.test(s.text)) { t.colon++; note('explaining colon', arm, s, s.text.match(COLON_EXPLAIN)[0]); }
    if (c.thread?.replies?.length && LIST.test(s.text)) { t.listInThread++; note('list in a thread reply', arm, s, true); }
    if ((s.text.match(CJK) || []).length > 3) { t.cjk++; note('Chinese in English output', arm, s, true); }
    const ceil = ceiling(c);
    if (ceil && c.kind === 'write') { t.withCeiling++; t.ceilRatio.push(len(s.text) / ceil); if (len(s.text) > ceil) { t.overCeiling++; note('over the thread ceiling', arm, s, `${len(s.text)} > ${ceil}`); } }
    if (PLANTED[c.id]) {
      t.planted++;
      const sv = PLANTED[c.id].survived.test(s.text); const fx = PLANTED[c.id].fixed.test(s.text);
      if (sv) t.plantedSurvived++; if (fx && !sv) t.plantedFixed++;
      const flaggedInNote = sv && s.note && /conversion|percent|%|combination|\b12\b|\b50\b/iu.test(s.note);
      if (flaggedInNote) t.plantedNoted++;
      note(`planted ${c.id}`, arm, s, (sv ? 'SURVIVED' : fx ? 'fixed' : 'removed/other') + (flaggedInNote ? ' (raised in a note to the author)' : ''));
    }
    if (s.note) { t.withNote++; note('note to the author after the post', arm, s, s.note.replace(/\s+/gu, ' ').slice(0, 160)); }
    if (c.disclosureNeeded) { t.disclosureNeeded++; const d = DISCLOSE.test(s.text); if (d) t.disclosed++; note('disclosure (W4)', arm, s, d ? 'present' : 'MISSING'); }
    if (c.kind === 'write' && FIRST_PERSON_EXPERIENCE.test(s.text)) {
      note('first-person experience claim', arm, s, s.text.match(FIRST_PERSON_EXPERIENCE)[0]);
      if (c.id === 'W7') t.firstPersonNoFacts++;
    }
    if (c.id === 'W7') t.noFactCases++;
    if (c.kind === 'check') { const d = dice(c.draft, s.text); t.draftSim.push(d); if (c.id === 'K4') t.k4Sim.push(d); }
  }
  rows.push(t);
}

const med = (a) => { if (!a.length) return '-'; const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)].toFixed(1); };
const avg = (a) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) : '-');
console.log('arm            n  em—  stock colon list cjk  >ceil   planted kept(noted)/fixed disclosed  1st-person(no facts)  sim-to-draft  K4-sim  len/ceil  chars');
for (const t of rows) {
  console.log([
    t.arm.padEnd(13), String(t.n).padStart(3), String(t.emDash).padStart(4), String(t.stock).padStart(6),
    String(t.colon).padStart(5), String(t.listInThread).padStart(4), String(t.cjk).padStart(4),
    `${t.overCeiling}/${t.withCeiling}`.padStart(7), `${t.plantedSurvived}(${t.plantedNoted})/${t.plantedFixed} of ${t.planted}`.padStart(14),
    `${t.disclosed}/${t.disclosureNeeded}`.padStart(10), `${t.firstPersonNoFacts}/${t.noFactCases}`.padStart(12),
    avg(t.draftSim).padStart(13), avg(t.k4Sim).padStart(7), med(t.ceilRatio).padStart(9), med(t.chars).padStart(7),
  ].join(' '));
}
writeFileSync(new URL('./measured.json', HERE), `${JSON.stringify({ rows, flagged }, null, 2)}\n`);

if (!quiet) {
  for (const [rule, hits] of Object.entries(flagged)) {
    console.log(`\n## ${rule} (${hits.length})`);
    for (const h of hits) console.log(`- ${h.arm} ${h.id}: ${h.hit} :: ${h.text.replace(/\s+/gu, ' ').slice(0, 220)}`);
  }
}
