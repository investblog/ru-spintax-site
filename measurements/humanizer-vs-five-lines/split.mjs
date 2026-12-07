// The prompt asks for the post only, but on check cases the Claude arms sometimes append a note
// to the author after a `---` line ("Not part of the post: …"). Rules run on the post; whether the
// note raised the planted problem is counted separately. Added 2026-12-07 after reading the first
// K3 outputs (a note quoted the wrong figures and tripped the rule).
export function split(text) {
  const m = /\n\s*-{3,}\s*\n/u.exec(text);
  return m ? { post: text.slice(0, m.index).trim(), note: text.slice(m.index + m[0].length).trim() } : { post: text.trim(), note: '' };
}
