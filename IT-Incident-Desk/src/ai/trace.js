// What the AI saw: each tool call's trace, its approval text in plain words, and the run summary.

import { ENGINEERS } from '../data/data.js';
import { baseName, specOf } from '../webmcp/webmcp.js';
import { pendingCall } from '../components/followScroll.js';
import { DATA, AUDIT, TRACES } from '../data/state.js';
import { timeOf, traceSub, statusText, words } from '../components/text.js';

export const isChange = (s) => s.name !== 'propose_plan' && specOf(s.name)?.mutability === 'DataMutation';
// ---- Trace: every tool the AI called, what it sent and what the page sent back -----------------------------------
export function traced(tools, trace) {
  return tools.map((t) => ({ ...t, call: async (args) => {
    const entry = { name: t.name, args, result: null, error: null, audit: [] };
    trace.push(entry);
    const from = AUDIT.length;
    try { entry.result = await t.call(args); return entry.result; } catch (e) { entry.error = e.message; throw e; } finally {
      // Audit events are delivered just after the call settles.
      setTimeout(() => { entry.audit = AUDIT.slice(from).filter((a) => !a.tool || entry.name.endsWith(`_${baseName(a.tool)}`) || a.tool === entry.name); }, 50);
    }
  } }));
}
export function traceHtml(trace) {
  if (!trace.length) return '<div class="desk-trace-none">No tools called: this answer did not read the page.</div>';
  TRACES.push(trace);
  return `<div class="desk-trace-link desk-trace-${TRACES.length - 1}" role="button" tabindex="0"><span class="desk-trace-what"><span class="desk-trace-title">See how the Desk Assistant got this answer</span><span class="desk-trace-sub">${traceSub(trace)}</span></span><span class="desk-trace-cta">View details</span></div>`;
}

// A tool result is { text: "<json>", isError }: show the JSON itself, indented.
export function unwrap(r) {
  try { return r && typeof r.text === 'string' ? JSON.parse(r.text) : r; } catch { return r?.text ?? r; }
}

// ---- Approval dialog: the change as plain rows (field → value), not JSON -------------------------------------------
const LABEL = { StartDate: 'Start', EndDate: 'End', StartTime: 'Start', EndTime: 'End', Location: 'Engineer', TaskID: 'Task', taskId: 'Task', Id: 'Ticket', Ticket: 'Ticket', Subject: 'Booking' };
const SKIP = /^(tool|fields|taskIds|keyField|primaryKey|signal)$/;
export function when(v) {
  const d = new Date(v);
  return d.toLocaleString('en-US', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}
export function show(k, v) {
  if (v == null || v === '') return null;
  if (typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v)) return when(v);
  if (k === 'taskId' || k === 'TaskID') return DATA.tasks.find((t) => String(t.TaskID) === String(v))?.TaskName ?? String(v);
  if (k === 'Location') return ENGINEERS.find((t) => t.Id.toLowerCase() === String(v).toLowerCase())?.Text ?? v;
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'object') return null;
  return String(v);
}
export function readable(r) {
  const call = pendingCall.name?.endsWith(`_${r.tool}`) ? pendingCall.args : null;
  // The values the agent asked to write; without them (an outside MCP agent), the preview the control made.
  let src = { ...(call ?? (r.changes ?? [])[0] ?? {}) };
  // Without the call's values (only the control's masked preview), name the task and the fields it would change.
  if (!call && Array.isArray(src.taskIds)) src.taskId = src.taskIds.join(', ');
  if (!call && Array.isArray(src.fields) && typeof src.fields[0] === 'string') src.Fields = src.fields.join(', ');
  // Tools pass values as { fields: [{ field, value }] } (Gantt), one object (Scheduler) or a list of records (Kanban).
  if (Array.isArray(src.fields) && src.fields[0]?.field) src = { ...src, ...Object.fromEntries(src.fields.map((f) => [f.field, f.value])) };
  for (const [k, v] of Object.entries(src)) {
    if (Array.isArray(v) && v[0] && typeof v[0] === 'object' && !v[0].field) src = { ...src, ...v[0] };
    else if (v && typeof v === 'object' && !Array.isArray(v)) src = { ...src, ...v };
    if (v && typeof v === 'object') delete src[k];
  }
  const rows = Object.entries(src).filter(([k]) => !SKIP.test(k)).map(([k, v]) => [LABEL[k] ?? k.replace(/([a-z])([A-Z])/g, '$1 $2'), show(k, v)]).filter(([, v]) => v);
  return rows.length ? rows.slice(0, 8) : [['Change', `${verb(r.tool)} · ${r.affectedCount ?? 1} item(s)`]];
}

/** Every card a Kanban change touches, with what changes on it (from the agent's call, or the control's preview). */
export function cardChanges(r) {
  const call = pendingCall.name?.endsWith(`_${r.tool}`) ? pendingCall.args : null;
  const list = call?.cards?.length
    ? call.cards.map((c) => ({ before: DATA.cards.find((d) => d.Id === c.Id) ?? {}, after: c }))
    : (r.changes ?? []).filter((c) => c.after || c.before);
  return list.map(({ before = {}, after = {} }) => ({
    id: after.Id ?? before.Id,
    title: before.Title ?? after.Title ?? '',
    diffs: Object.keys(after).filter((k) => k !== 'Id' && !SKIP.test(k) && String(after[k] ?? '') !== String(before[k] ?? '')).map((k) => [k, before[k], after[k]]),
  }));
}
export const undoRows = (changes) => changes.map((c) => [`${c.who} · ${timeOf(c.at)}`,
  c.plan ? `Dispatch Agent plan: ${c.plan}` : c.items.map((i) => `${control(`${i.controlId}_${i.tool}`)} · ${verb(i.tool)} · ${i.affectedCount} item${i.affectedCount === 1 ? '' : 's'}`).join(', ')]);
/** The rows a change to many cards has in common: how many, and each field that becomes the same value on all of them. */
export function sameForAll(cards) {
  const fields = [...new Set(cards.flatMap((c) => c.diffs.map(([k]) => k)))];
  return [['Tickets', `${cards.length} tickets, listed below`], ...fields.map((k) => {
    const to = new Set(cards.map((c) => String(c.diffs.find(([f]) => f === k)?.[2] ?? '')));
    return [LABEL[k] ?? k, to.size === 1 ? statusText([...to][0]) : 'different per ticket'];
  })];
}
const CONTROL = { desk: 'Page', page: 'Page', services: 'Data Grid', sla: 'SLA watch', roster: 'Availability grid', tickets: 'Kanban', incidents: 'Chart', status: 'Accumulation Chart', plan: 'Gantt Chart', schedule: 'Scheduler' };
export function control(name) { return CONTROL[String(name).split('_')[0]] ?? String(name).split('_')[0]; }
export function verb(name) {
  const v = baseName(name);
  return ({ filterByColumn: 'filter', clearFiltering: 'clear filter', selectPoints: 'highlight', selectRows: 'select', scrollToDate: 'scroll to week', scrollToTask: 'scroll to task', search: 'search', sortByColumn: 'sort', navigateDate: 'go to date', createTask: 'add task', updateTask: 'schedule task', createEvent: 'book', updateEvent: 'move booking', updateCard: 'update', addCard: 'add card', getCards: 'read cards', getFilteredRecords: 'read', getCurrentViewRecords: 'read', getSeriesData: 'read points', getPoints: 'read', getProjectTasks: 'read tasks', manageTaskDependencies: 'link tasks', undoLastChange: 'undo', searchTools: 'find tools', getSelectedRecords: 'read selected rows', exportGrid: 'export', copy: 'copy', print: 'print', getInfo: 'read setup' })[v]
    ?? (v.startsWith('get') ? `read ${words(v.slice(3))}` : words(v)); // any other tool: its name in words (groupByColumn: group by column)
}
export function describe(s, all) {
  const v = baseName(s.name), ctl = s.name.split('_')[0], a = s.args ?? {};
  const state = s.status === 'error' ? 'error' : s.name === 'propose_plan' ? (s.status === 'running' ? 'wait' : 'done') : s.status === 'running' ? 'todo' : 'done';
  const icon = { error: '✕', wait: '…', todo: '○', done: '✓' }[state];
  if (s.name === 'propose_plan') return { state, icon, text: s.status === 'running' ? 'Waiting for your approval' : String(s.result).startsWith('approved') ? 'Approved by you' : 'Rejected: nothing changed', tool: 'One dialog for all changes' };
  const card = (a.cards ?? [])[0] ?? {};
  const field = (n) => (a.fields ?? []).find((f) => f.field === n)?.value;
  const text = ({
    'services:getFilteredRecords': 'Read services and due dates', 'services:getCurrentViewRecords': 'Read services and due dates',
    'incidents:getSeriesData': 'Read repeat incidents',
    'tickets:getCards': all.indexOf(s) > all.findIndex((x) => x.name === 'propose_plan') && all.some((x) => x.name === 'propose_plan') ? 'Read back the board' : 'Read open tickets',
    'sla:getFilteredRecords': 'Read the SLA timers', 'sla:getCurrentViewRecords': 'Read the SLA timers',
    'roster:getFilteredRecords': 'Matched skills and free slots', 'roster:getCurrentViewRecords': 'Matched skills and free slots',
    'plan:getProjectTasks': 'Read the fix plan', 'plan:updateTask': `Scheduled ${field('TaskName') ?? `task ${a.key ?? a.taskId ?? ''}`}${field('Engineer') ? ` · ${field('Engineer')}` : ''}`,
    'schedule:createEvent': `Booked ${a.eventObj?.Location ?? ''} · ${a.eventObj?.Subject ?? ''}`, 'schedule:updateEvent': `Moved ${a.eventObj?.Subject ?? 'booking'}`,
    'tickets:updateCard': `${card.Id ?? 'Card'} → ${card.Status ?? 'updated'}${card.Assignee ? ` · ${card.Assignee}` : ''}`, 'tickets:addCard': `Added ${card.Id ?? 'card'}${card.Assignee ? ` · ${card.Assignee}` : ''}`,
  })[`${ctl}:${v}`] ?? (v === 'getInfo' ? `Checked the ${control(s.name)} setup` : verb(s.name).replace(/^./, (c) => c.toUpperCase()));
  return { state, icon, text, tool: s.status === 'error' ? String(s.result).slice(0, 120) : `${control(s.name)} · ${verb(s.name)}` };
}

// ---- Dispatch Agent run summary: what changed, and what did not ---------------------------------------------------------
const VIEW_ONLY = /^(get|search|scrollTo|navigateDate|filterByColumn|clearFiltering|sortByColumn|clearSorting|selectPoints|selectRows|clearSelection)/;
export function summarize(trace, skips, outcome, stopped = false) {
  const changes = trace.filter((e) => !VIEW_ONLY.test(baseName(e.name)));
  const failed = (e) => !!e.error || e.result?.isError === true;
  const ok = changes.filter((e) => !failed(e));
  const n = (v) => ok.filter((e) => baseName(e.name) === v).length;
  const words = (k, one, many) => (k ? `${k} ${k === 1 ? one : many}` : null);
  const done = [
    words(n('updateTask'), 'Gantt task scheduled', 'Gantt tasks scheduled'),
    words(n('createEvent'), 'Scheduler booking made', 'Scheduler bookings made'),
    words(n('updateEvent'), 'Scheduler booking moved', 'Scheduler bookings moved'),
    words(n('updateCard'), 'Kanban card updated', 'Kanban cards updated'),
    words(n('addCard'), 'Kanban card added', 'Kanban cards added'),
  ].filter(Boolean);
  const reason = (e) => String(e.error ?? e.result?.text ?? 'failed').split('\n')[0].slice(0, 110);
  const notDone = changes.filter(failed).map((e) => `${control(e.name)} · ${verb(e.name)}: ${reason(e)}`);
  // Skips were part of the approved plan: shown as decisions, not as failures.
  const skipped = outcome === 'approved' ? skips.map((i) => `${i.service} skipped${i.why ? `: ${i.why.replace(/\.$/, '')}` : ''}`) : [];
  return { done, notDone, skipped, rejected: outcome === 'rejected', nothing: !ok.length, stopped, readOnly: !stopped && !changes.length && outcome === 'none' };
}
