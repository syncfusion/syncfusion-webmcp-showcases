// Service levels (SLA) for incident tickets: how fast a ticket must get an owner (respond) and be fixed (resolve),
// how much time is left, and what to do next. Pure functions of the tickets and the clock.

// Targets in minutes, by priority.
export const SLA_POLICY = {
  Critical: { respond: 15, resolve: 4 * 60 },
  High: { respond: 60, resolve: 8 * 60 },
  Normal: { respond: 4 * 60, resolve: 3 * 24 * 60 },
};
/** A ticket is at risk when less than this share of its resolve time is left, or when it has waited too long for an owner. */
export const AT_RISK = 0.25;

/** 40 → "40m", 95 → "1h 35m", 3000 → "2d 2h". */
export function fmtMinutes(minutes) {
  const m = Math.round(Math.abs(minutes));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d) return h ? `${d}d ${h}h` : `${d}d`;
  if (h) return mm ? `${h}h ${mm}m` : `${h}h`;
  return `${mm}m`;
}
const targetText = (minutes) => (minutes % 1440 === 0 ? `${minutes / 1440} days` : `${minutes / 60} h`);

// A ticket an agent added has no open time yet: its clock starts when the page first sees it.
const seen = new Map();
const openedOf = (c, now) => {
  if (c.Opened) return new Date(c.Opened);
  if (!seen.has(c.Id)) seen.set(c.Id, now);
  return seen.get(c.Id);
};
const unowned = (c) => !c.Assignee || c.Assignee === 'Unassigned';

/**
 * One ticket's SLA at a moment.
 * @returns {{ opened: Date, due: Date, target: number, left: number, used: number,
 *            state: 'Breached'|'At risk'|'On track'|'Met'|'Missed', responseLate: boolean }}
 */
export function slaOf(c, now) {
  const policy = SLA_POLICY[c.Priority] ?? SLA_POLICY.Normal;
  const opened = openedOf(c, now);
  const due = new Date(opened.getTime() + policy.resolve * 6e4);
  if (c.Status === 'Resolved') {
    const done = c.Resolved ? new Date(c.Resolved) : now;
    return { opened, due, target: policy.resolve, left: 0, used: 1, state: done <= due ? 'Met' : 'Missed', responseLate: false };
  }
  const left = Math.round((due - now) / 6e4);
  const responseLate = unowned(c) && (now - opened) / 6e4 > policy.respond;
  const state = left < 0 ? 'Breached' : left < policy.resolve * AT_RISK || responseLate ? 'At risk' : 'On track';
  return { opened, due, target: policy.resolve, left, used: Math.max(0, 1 - left / policy.resolve), state, responseLate };
}

/** Records when each card reached Resolved (so its SLA is judged at that moment), and forgets it if the card is reopened. */
export function stampResolved(cards, now) {
  for (const c of cards) {
    if (c.Status === 'Resolved' && !c.Resolved) c.Resolved = now;
    else if (c.Status !== 'Resolved' && c.Resolved) delete c.Resolved;
  }
}

/** Who is on call at a moment, and who is next. */
export function onCallAt(rota, now) {
  const i = rota.findIndex((r) => now >= r.from && now < r.to);
  return { now: rota[i] ?? null, next: rota[i + 1] ?? null };
}

const clockText = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
// The next thing to do for one ticket: escalate a breach, give a waiting ticket an owner, or keep an eye on it.
function nextStep(c, s, onCall) {
  if (s.state === 'Breached') return unowned(c) ? `Escalate to ${onCall?.who ?? 'the on-call engineer'} (on call)` : `Chase ${c.Assignee}: past the SLA`;
  if (s.responseLate) return 'Respond: needs an owner';
  if (s.state === 'At risk') return `Watch: due ${clockText(s.due)}`;
  return '';
}

/** The SLA watch: every open ticket with its clock, most urgent first. These rows are what agents read. */
export function slaRows(cards, now, onCall) {
  return cards.filter((c) => c.Status !== 'Resolved').map((c) => {
    const s = slaOf(c, now);
    return {
      Ticket: c.Id, Service: c.Service, Priority: c.Priority, Owner: unowned(c) ? 'Unassigned' : c.Assignee, Status: c.Status,
      State: s.state, Target: targetText(s.target), Opened: s.opened, DueBy: s.due, MinutesLeft: s.left,
      Left: s.left < 0 ? `over by ${fmtMinutes(s.left)}` : `${fmtMinutes(s.left)} left`, Used: Math.round(s.used * 100),
      Impact: c.Impact ?? 0, NextStep: nextStep(c, s, onCall),
    };
  }).sort((a, b) => a.MinutesLeft - b.MinutesLeft);
}

/** Counts for the dashboard. */
export function slaSummary(rows) {
  const n = (state) => rows.filter((r) => r.State === state).length;
  return { breached: n('Breached'), atRisk: n('At risk'), onTrack: n('On track'),
    breaches: rows.filter((r) => r.State === 'Breached'), usersHit: rows.filter((r) => r.State === 'Breached').reduce((sum, r) => sum + r.Impact, 0) };
}

/** Share of tickets that met their SLA, from the last 30 days' history. */
export const compliance = (history) => {
  const total = history.reduce((n, h) => n + h.Tickets, 0);
  return total ? history.reduce((n, h) => n + h.Met, 0) / total : 1;
};
