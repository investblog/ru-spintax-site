// The non-Claude judge: codex exec, fresh and ephemeral, in an empty temp directory that holds
// only packet.md and rubric.md. The key and the arm outputs stay out of reach of its cwd, and
// the prompt names no arm and no hypothesis.
//
//   node judge-codex.mjs      # writes judges/codex-gpt-5.6-sol.json
import { execSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MODEL = 'gpt-5.6-sol';
const HERE = new URL('.', import.meta.url);
const dir = mkdtempSync(join(tmpdir(), 'hvf-judge-'));
try {
  copyFileSync(new URL('./judges/packet.md', HERE), join(dir, 'packet.md'));
  copyFileSync(new URL('./judges/rubric.md', HERE), join(dir, 'rubric.md'));
  const prompt = 'Read rubric.md and packet.md in the current directory and follow rubric.md exactly. '
    + 'Use no other file. Your final message must be the JSON object only.';
  execSync(`codex exec --skip-git-repo-check --ephemeral --ignore-rules -s read-only -m ${MODEL} `
    + `-c project_doc_max_bytes=0 -c features.memories=false -C "${dir}" -o out.txt "${prompt}"`,
  { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'], timeout: 30 * 60 * 1000 });
  const raw = readFileSync(join(dir, 'out.txt'), 'utf8');
  const json = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
  writeFileSync(new URL(`./judges/codex-${MODEL}.json`, HERE), `${JSON.stringify(json, null, 2)}\n`);
  console.log(`codex judged ${Object.keys(json).length} cases`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
