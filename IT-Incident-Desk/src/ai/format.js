// Desk Assistant answers as people read them: escaped first, then light formatting (bold, lists, ticket ids, priorities),
// and the data's raw values written as words ("InProgress" -> "In progress").
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const WORDS = [[/\bInProgress\b/g, 'In progress']];

/** Model text -> safe HTML for the AI AssistView. */
export function formatAnswer(text) {
  let s = String(text ?? '').trim();
  for (const [re, to] of WORDS) s = s.replace(re, to);
  const inline = (line) => esc(line)
    .replace(/\b(INC-\d{3,5})\b/g, '<span class="desk-ref">$1</span>')
    .replace(/\b(Critical|High)\b(?=[\s,).;:*]|$)/g, (m) => `<span class="desk-pri ${m === 'Critical' ? 'crit' : 'high'}">${m}</span>`)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(•{3,}[•\s\d-]*•)/g, '<span class="desk-masked">$1</span>');
  const out = [];
  let list = null;
  for (const raw of s.split(/\n+/)) {
    const m = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(raw);
    if (m) { (list ??= []).push(`<li>${inline(m[1])}</li>`); continue; }
    if (list) { out.push(`<ul>${list.join('')}</ul>`); list = null; }
    if (raw.trim()) out.push(`<p>${inline(raw)}</p>`);
  }
  if (list) out.push(`<ul>${list.join('')}</ul>`);
  return out.join('');
}
