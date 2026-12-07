// The humanizer arms: jialinyyzz/humanizer-GGUF run as its model card says (deviations below).
//
//   node humanize.mjs q3      # humanizer-12b-IQ3_XXS-QAT.gguf (5.59 GB)
//   node humanize.mjs q8      # humanizer-12b-Q8_0.gguf (12.67 GB), the card's recommended file
//
// Card usage (read 2026-12-07): text completion, not chat. Prompt = instr from prompt_format.json,
// a blank line, the draft, then sep. temperature 1.0, top_p 0.95, top_k 0, min_p 0,
// repeat_penalty 1.0, no stop strings. If an English draft comes back with more than a few
// Chinese characters, sample again with the same settings (the card's own advice); every
// resample is recorded.
//
// Input: for a "write" case, the raw arm's sample N (from generations.json); for a "check" case,
// the author's draft, because that is what a user pastes into a humanizer. Sample N gets seed
// 1000 + N; a resample adds 100.
//
// Where this differs from the card: the card's command line has `-ngl 99`, and this machine has
// 8 GB of VRAM, so llama-server picks the offload itself (`--fit`, the default) on the Vulkan
// RTX 5070. The card names no backend; winget's llama.cpp ships Vulkan, not CUDA. The card sets no
// seed; a fixed seed changes nothing about the distribution and makes the run reproducible.
import { spawn, execSync } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const MODELS = 'D:/models/humanizer';
const FILES = { q3: 'humanizer-12b-IQ3_XXS-QAT.gguf', q8: 'humanizer-12b-Q8_0.gguf' };
const quant = process.argv[2];
if (!FILES[quant]) throw new Error('usage: node humanize.mjs q3|q8');

const HERE = new URL('.', import.meta.url);
const OUT = new URL('./humanized.json', HERE);
const SAMPLES = 3;
const MAX_RESAMPLES = 3;
const pf = JSON.parse(readFileSync(`${MODELS}/prompt_format.json`, 'utf8'));
const { cases } = JSON.parse(readFileSync(new URL('./cases.json', HERE), 'utf8'));
const gen = JSON.parse(readFileSync(new URL('./generations.json', HERE), 'utf8'));

const freePort = () => new Promise((res) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
});
const port = await freePort();
const server = spawn('llama-server', ['-m', `${MODELS}/${FILES[quant]}`, '-c', '8192', '-np', '1',
  '--device', 'Vulkan1', '--host', '127.0.0.1', '--port', String(port)], { stdio: ['ignore', 'ignore', 'pipe'] });
let serverLog = '';
server.stderr.on('data', (d) => (serverLog = (serverLog + d).slice(-4000)));
console.log(`llama-server PID ${server.pid} on port ${port} (${FILES[quant]})`);
const stop = () => { try { execSync(`taskkill /T /F /PID ${server.pid}`, { stdio: 'ignore' }); } catch {} };
process.on('exit', stop);

const url = `http://127.0.0.1:${port}`;
for (let i = 0; ; i++) {
  if (server.exitCode !== null) throw new Error(`llama-server exited: ${serverLog}`);
  try { if ((await fetch(`${url}/health`)).ok) break; } catch {}
  if (i > 600) throw new Error('llama-server did not become ready in 10 min');
  await new Promise((r) => setTimeout(r, 1000));
}
const props = await (await fetch(`${url}/props`)).json().catch(() => ({}));

async function humanize(draft, seed) {
  const body = { prompt: `${pf.instr}\n\n${draft.trim()}${pf.sep}`, temperature: 1.0, top_p: 0.95, top_k: 0,
    min_p: 0, repeat_penalty: 1.0, n_predict: 2048, seed };
  const r = await fetch(`${url}/completion`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`completion ${r.status}`);
  return (await r.json()).content.trim();
}
const cjk = (s) => (s.match(/[\u3400-\u9fff]/gu) || []).length;

const data = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { promptFormat: pf, runs: {} };
const save = () => writeFileSync(OUT, `${JSON.stringify(data, null, 2)}\n`);
data.runs[quant] ??= { file: FILES[quant], build: props.build_info ?? null, calls: {} };
const calls = data.runs[quant].calls;

for (const c of cases) {
  for (let n = 1; n <= SAMPLES; n++) {
    const key = `${c.id}#${n}`;
    if (calls[key]) continue;
    const input = c.kind === 'check' ? c.draft : gen.calls[`${c.id}/raw#${n}`]?.text;
    if (!input) { console.log(`SKIP ${key}: no raw#${n} yet`); continue; }
    const tries = [];
    let text;
    for (let t = 0; t <= MAX_RESAMPLES; t++) {
      const seed = 1000 + n + 100 * t;
      const started = Date.now();
      text = await humanize(input, seed);
      tries.push({ seed, cjk: cjk(text), ms: Date.now() - started });
      if (cjk(text) <= 3) break;
    }
    calls[key] = { case: c.id, sample: n, input, text, tries, at: new Date().toISOString() };
    save();
    console.log(`ok ${quant} ${key} (${[...text].length} chars, ${tries.length} tr${tries.length > 1 ? 'ies' : 'y'})`);
  }
}
stop();
console.log('done, server stopped');
