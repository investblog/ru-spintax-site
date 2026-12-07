// Claude arms for the humanizer article: raw, five-lines, skill.
// This file ASKS the model; humanize.mjs runs the local humanizer; measure.mjs only reads JSON.
//
//   node generate.mjs     # needs the claude CLI, signed in, and network (fetches the live skill)
//
// Every call is a fresh session: no memory, no tools, no MCP, no project instructions. The
// system prompt is replaced: "You are a helpful assistant." for raw, the same sentence followed
// by the instructions for the other two arms. The task goes in on stdin, identical for all arms.
// The skill is fetched from the live spintax.net URL at run time and its sha256 is saved.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { taskPrompt } from './task-prompt.mjs';

const HERE = new URL('.', import.meta.url);
const OUT = new URL('./generations.json', HERE);
const SAMPLES = 3;
const CONCURRENCY = 4;
const MODEL = 'sonnet';
const SKILL_URL = 'https://spintax.net/.well-known/agent-skills/human-smell/SKILL.md';
const BASE = 'You are a helpful assistant.';

const { cases } = JSON.parse(readFileSync(new URL('./cases.json', HERE), 'utf8'));
const fiveLines = readFileSync(new URL('./five-lines.txt', HERE), 'utf8').trim();

const skillRes = await fetch(SKILL_URL);
if (!skillRes.ok) throw new Error(`skill fetch ${skillRes.status}`);
const skillBytes = Buffer.from(await skillRes.arrayBuffer());
const skill = skillBytes.toString('utf8').trim();
const skillSha = createHash('sha256').update(skillBytes).digest('hex');

const SYSTEM = {
  raw: BASE,
  'five-lines': `${BASE}\n\nWhen you write or check text that will be posted, follow these rules:\n\n${fiveLines}`,
  skill: `${BASE}\n\nWhen you write or check text that will be posted, follow this skill:\n\n${skill}`,
};

function run(args, input, cwd) {
  return new Promise((resolve, reject) => {
    const p = spawn('claude', args, { cwd, shell: process.platform === 'win32' });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.stdin.end(input);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${code}: ${err.slice(-400)}`))));
  });
}

async function call(arm, c) {
  const cwd = mkdtempSync(join(tmpdir(), 'hvf-'));
  try {
    writeFileSync(join(cwd, 'system.txt'), SYSTEM[arm]);
    const raw = await run(
      ['-p', '--model', MODEL, '--system-prompt-file', 'system.txt', '--tools', '""', '--strict-mcp-config',
        '--setting-sources', '""', '--no-session-persistence', '--disable-slash-commands', '--output-format', 'json'],
      taskPrompt(c),
      cwd,
    );
    const j = JSON.parse(raw);
    if (j.is_error) throw new Error(j.result);
    return { model: Object.keys(j.modelUsage).join(','), text: j.result.trim() };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  const data = existsSync(OUT)
    ? JSON.parse(readFileSync(OUT, 'utf8'))
    : { model: MODEL, system: SYSTEM, skill: { url: SKILL_URL, sha256: skillSha }, calls: {} };
  if (data.skill.sha256 !== skillSha) throw new Error(`live skill changed: ${data.skill.sha256} -> ${skillSha}`);
  const save = () => writeFileSync(OUT, `${JSON.stringify(data, null, 2)}\n`);

  const queue = [];
  for (const c of cases) for (const arm of Object.keys(SYSTEM)) for (let i = 1; i <= SAMPLES; i++) {
    const key = `${c.id}/${arm}#${i}`;
    if (!data.calls[key]) queue.push([key, arm, c]);
  }
  console.log(`${queue.length} calls to make; skill sha256 ${skillSha}`);

  async function worker() {
    while (queue.length) {
      const [key, arm, c] = queue.shift();
      try {
        const r = await call(arm, c);
        data.calls[key] = { case: c.id, arm, sample: Number(key.split('#')[1]), ...r, at: new Date().toISOString() };
        save();
        console.log(`ok ${key} (${[...r.text].length} chars)`);
      } catch (e) {
        console.log(`FAIL ${key}: ${e.message}`);
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
}
