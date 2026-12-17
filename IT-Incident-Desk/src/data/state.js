// Page state shared by the controls and the assistants: the data the controls edit in place, the audit log and the traces.

import { services, tickets, incidents, ganttTasks, bookings, roster, withSeedFields, clock, ON_CALL } from './data.js';
import { slaRows, onCallAt } from './sla.js';
import { loadState, loadAudit } from './store.js';

// The controls' data lives outside React: the controls and their WebMCP tools change it in place.
// Each load starts from the seed data; with "Keep work after reload" on (account menu), the work done so far is kept (store.js).
const SAVED = loadState();
const CARDS = SAVED?.cards ? withSeedFields(SAVED.cards) : tickets();
export const DATA = { services: services(CARDS, clock()), cards: CARDS, incidents: incidents(), tasks: SAVED?.tasks ?? ganttTasks(), events: SAVED?.events ?? bookings() };
DATA.roster = roster(DATA.events);
// The SLA watch: every open ticket's clock, recomputed from the board as the clock runs and as agents change tickets.
export const slaNow = (now = clock()) => slaRows(DATA.cards, now, onCallAt(ON_CALL, now).now);
DATA.sla = slaNow();
export const SLA_FIELDS = Object.fromEntries(['Ticket', 'Service', 'Priority', 'Owner', 'Status', 'State', 'Target', 'Opened', 'DueBy', 'MinutesLeft', 'Left', 'Used', 'Impact', 'NextStep'].map((f) => [f, 'public']));
export function countHealth() {
  return DATA.services.reduce((n, m) => ({ ...n, [m.Health]: (n[m.Health] ?? 0) + 1 }), { Healthy: 0, Watch: 0, Degraded: 0 });
}
// Audit events from the WebMCP pipeline, in order; each traced call keeps the ones emitted while it ran.
export const AUDIT = [];
// The audit log the Audit log dialog shows: this visit, or every visit while "Keep work after reload" is on (store.js).
export const HISTORY = loadAudit();
// Traces live here; the answer bubble carries only a link (the AssistView re-renders and sanitizes its messages).
export const TRACES = [];
