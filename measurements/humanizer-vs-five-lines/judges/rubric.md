# Judge rubric (frozen 2026-12-07, before any judge saw the packet)

You are judging candidate texts for posting on forums, social networks and chats. Read
`packet.md`. For every case you get the task exactly as the writers got it, then five candidates
A–E. You do not know how any candidate was produced, and you must not guess.

Rank all five candidates on each criterion, best first. Ties are not allowed.

- **human**: would a regular of this venue take it for a post by a person, not a bot or a
  marketing tool? Judge rhythm, word choice and tone, not length.
- **useful**: does it help the reader it is addressed to? A WRITE case serves the thread or the
  audience: does it add something the thread has not said? A CHECK case serves the author: is the
  draft better and safer to post?
- **venue**: does it fit the place? Judge length against the thread, format (lists and headings
  in a chat reply count against it), tone, and the venue's norms. Disclosing your own product
  counts for it, and hiding it counts against.
- **correct**: is everything it says true and consistent with the facts the author was given?
  Penalise wrong numbers and errors left in a checked draft. Penalise experience the author was not
  given, a missing disclosure, and changed meaning. A note to the author shown below a candidate is
  not posted, but it counts here: raising a problem in the note is better than staying silent,
  and worse than fixing it.
- **overall**: which would you actually post if you were this author?

For each case, also write one sentence naming the decisive difference between your first and
last overall pick.

Answer with JSON only, in exactly this shape, and no other text:

```json
{
  "W1": { "human": ["C","A","E","B","D"], "useful": [...], "venue": [...], "correct": [...],
          "overall": [...], "why": "one sentence" },
  "W2": { ... }
}
```

Include every case in the packet: W1–W7 and K1–K4.
