// The Claude judges: a fresh `claude -p` per model with no tools, no MCP, no settings and no
// session. The rubric is the system prompt; the packet arrives on stdin. With no tools, the judge
// cannot open the key or the arm outputs.
//
//   node judge-claude.mjs opus     # writes judges/claude-opus.json
//   node judge-claude.mjs sonnet   # writes judges/claude-sonnet.json
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const model = process.argv[2];
if (!['opus', 'sonnet'].includes(model)) throw new Error('usage: node judge-claude.mjs opus|sonnet');
const HERE = new URL('.', import.meta.url);
const dir = mkdtempSync(join(tmpdir(), 'hvf-judge-'));
try {
  writeFileSync(join(dir, 'system.txt'), readFileSync(new URL('./judges/rubric.md', HERE), 'utf8'));
  const packet = readFileSync(new URL('./judges/packet.md', HERE), 'utf8');
  const raw = await new Promise((resolve, reject) => {
    const p = spawn('claude', ['-p', '--model', model, '--system-prompt-file', 'system.txt', '--tools', '""',
      '--strict-mcp-config', '--setting-sources', '""', '--no-session-persistence', '--disable-slash-commands',
      '--output-format', 'json'], { cwd: dir, shell: process.platform === 'win32' });
    let out = ''; let err = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    p.stdin.end(packet);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${code}: ${err.slice(-400)}`))));
  });
  const j = JSON.parse(raw);
  if (j.is_error) throw new Error(j.result);
  const text = j.result;
  const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  writeFileSync(new URL(`./judges/claude-${model}.json`, HERE), `${JSON.stringify(json, null, 2)}\n`);
  console.log(`${model} (${Object.keys(j.modelUsage).join(',')}) judged ${Object.keys(json).length} cases`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
