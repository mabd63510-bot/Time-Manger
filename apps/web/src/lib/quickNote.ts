/** A quick note typed on one line becomes its title; more lines become the text under it. */
export function splitQuickNote(text: string): { title: string; body: string } {
  const clean = text.trim();
  const nl = clean.indexOf("\n");
  const first = (nl === -1 ? clean : clean.slice(0, nl)).trim();
  const rest = nl === -1 ? "" : clean.slice(nl + 1).trim();
  if (first.length <= 120) return { title: first, body: rest };
  // a long single line: a short title, the whole line kept in the text
  return { title: `${first.slice(0, 117).trimEnd()}…`, body: clean };
}
