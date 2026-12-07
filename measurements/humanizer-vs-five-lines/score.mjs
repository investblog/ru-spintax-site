// Unblinds the judges: reads judges/<judge>.json (labels) and judge-key.json (label -> arm) and prints
// the mean rank of each arm per criterion and judge (1 = best of 5), plus write-only and check-only rows.
//
//   node score.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const HERE = new URL('.', import.meta.url);
const key = JSON.parse(readFileSync(new URL('./judge-key.json', HERE), 'utf8'));
const ARMS = ['raw', 'humanizer-q3', 'humanizer-q8', 'five-lines', 'skill'];
const CRIT = ['human', 'useful', 'venue', 'correct', 'overall'];
const judges = readdirSync(new URL('./judges/', HERE)).filter((f) => f.endsWith('.json'));

const out = {};
const firsts = {};
for (const f of judges) {
  const name = f.replace(/\.json$/u, '');
  const v = JSON.parse(readFileSync(new URL(`./judges/${f}`, HERE), 'utf8'));
  for (const [scope, ids] of [['all', Object.keys(key)], ['write', Object.keys(key).filter((i) => i.startsWith('W'))],
    ['check', Object.keys(key).filter((i) => i.startsWith('K'))],
    // K4 was meant as a draft with nothing wrong, but GitHub's 60-day rule applies to public repos
    // only, and the Claude arms added "public". Check results are reported with and without it.
    ['check-noK4', ['K1', 'K2', 'K3']]]) {
    for (const c of CRIT) {
      const sum = Object.fromEntries(ARMS.map((a) => [a, 0]));
      for (const id of ids) {
        const order = v[id]?.[c];
        if (!order || new Set(order).size !== 5) throw new Error(`${name} ${id} ${c}: bad ranking ${JSON.stringify(order)}`);
        order.forEach((label, i) => { sum[key[id][label]] += i + 1; });
        if (c === 'overall' && scope === 'all') { const a = key[id][order[0]]; (firsts[name] ??= {})[a] = (firsts[name][a] || 0) + 1; }
      }
      for (const a of ARMS) ((out[scope] ??= {})[`${name}/${c}`] ??= {})[a] = sum[a] / ids.length;
    }
  }
}

for (const scope of ['all', 'write', 'check', 'check-noK4']) {
  console.log(`\n## ${scope} cases, mean rank (1 = best of 5)`);
  console.log(`${'judge/criterion'.padEnd(22)}${ARMS.map((a) => a.padStart(14)).join('')}`);
  for (const [row, vals] of Object.entries(out[scope])) {
    console.log(`${row.padEnd(22)}${ARMS.map((a) => vals[a].toFixed(2).padStart(14)).join('')}`);
  }
}
const names = judges.map((f) => f.replace(/\.json$/u, ''));
for (const scope of ['all', 'write']) {
  console.log(`\n## ${scope} cases, mean rank across the ${names.length} judges (the article's table)`);
  console.log(`${'criterion'.padEnd(22)}${ARMS.map((a) => a.padStart(14)).join('')}`);
  for (const c of CRIT) {
    const m = (a) => names.reduce((s, n) => s + out[scope][`${n}/${c}`][a], 0) / names.length;
    console.log(`${c.padEnd(22)}${ARMS.map((a) => m(a).toFixed(2).padStart(14)).join('')}`);
  }
}

// On write cases the humanizer rewrote the no-rules text, so the two are a before/after pair.
// (On check cases it rewrote the author's draft instead, so they are not.)
console.log('\n## write cases: on "human", no rules ranked below its own rewrite, cases of 7');
for (const f of judges) {
  const v = JSON.parse(readFileSync(new URL(`./judges/${f}`, HERE), 'utf8'));
  const ids = Object.keys(key).filter((i) => i.startsWith('W'));
  const pos = (id, arm) => v[id].human.indexOf(Object.keys(key[id]).find((l) => key[id][l] === arm));
  const below = (q) => ids.filter((id) => pos(id, 'raw') > pos(id, q)).length;
  console.log(`${f.replace(/\.json$/u, '').padEnd(22)}below q3: ${below('humanizer-q3')}  below q8: ${below('humanizer-q8')}`);
}

console.log('\n## first place overall, count of cases');
for (const [j, f] of Object.entries(firsts)) console.log(j.padEnd(10), ARMS.map((a) => `${a} ${f[a] || 0}`).join('  '));
writeFileSync(new URL('./scored.json', HERE), `${JSON.stringify({ meanRank: out, firstPlace: firsts }, null, 2)}\n`);
