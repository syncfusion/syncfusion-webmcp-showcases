// Small text helpers for times, durations and tool results.

export const clockText = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const msText = (ms) => (ms == null ? '' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
// When something last happened, in words: "just now", "4 min ago", "not yet".
export const ago = (t) => {
  if (!t) return 'not yet';
  const s = Math.round((Date.now() - t) / 1000);
  return s < 10 ? 'just now' : s < 60 ? `${s} s ago` : s < 3600 ? `${Math.floor(s / 60)} min ago` : `${Math.floor(s / 3600)} h ago`;
};
export const timeOf = (d) => new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
// Shown in full: people should see everything the model sent and received.
export const full = (v) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2) ?? '');
// The line under "See how … got this answer": what the details dialog holds.
export const traceSub = (trace) => `${trace.length} tool call${trace.length === 1 ? '' : 's'} · the data sent and returned · audit log`;
export const statusText = (v) => (v === 'InProgress' ? 'In progress' : v);
/** A tool name in words: groupByColumn → "group by column". */
export const words = (v) => v.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
