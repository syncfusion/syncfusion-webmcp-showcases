// Context-aware Desk Assistant suggestions: a small guide that proposes the next useful question from what is on the page
// right now: the control the user is working in, what Desk Assistant just changed, active filters and highlights, and the
// user's role. Pure rules, no model call, so the chips update instantly.

// What a question needs: reading only, changing the view (filter, sort, select, scroll), changing your own tickets, or
// changing any data (assign, plan, schedule). A role is only offered the questions it can carry out: a Manager reads and
// changes views, an Engineer also works their own tickets, the team Lead changes everything. `roles` keeps a question to some roles.
const NEED = { read: 0, view: 1, ticket: 2, change: 3 };
const LEVEL = { Manager: 1, Engineer: 2, Lead: 3 };
const Q = (text, shows, need = 'read', extra = {}) => ({ text, shows, need, ...extra });

// Before the first question: a short tour of what each control can do, written for what the role may do.
const STARTERS = {
  // A role the page doesn't know: reading only.
  Reader: [
    Q('Which tickets breached their SLA?', 'SLA watch: read the clocks'),
    Q('How many critical tickets are open?', 'Kanban: read the cards'),
    Q('Who is on call for urgent tickets right now?', 'Availability grid: the engineer on duty for escalations, until when, and who is next'),
    Q('Which services are due for a fix this week?', 'Data Grid: read the rows'),
    Q('Who reported the Checkout API issue? Give me their phone.', 'Privacy: the phone number stays masked'),
    Q('Who is free on Monday afternoon?', 'Scheduler: read engineer availability'),
    Q('Any scheduling conflicts?', 'Several controls: compare the plan with the Scheduler'),
  ],
  Engineer: [
    Q('Which tickets are mine?', 'Kanban: read your cards'),
    Q('Start work on my SSO ticket', 'Change: Kanban, moves your card to In progress; it asks you first', 'ticket'),
    Q('Take the most urgent unassigned ticket', 'Change: Kanban, assigns the card to you; it asks you first', 'ticket', { roles: ['Engineer'] }),
    Q('Show the tickets that breached their SLA', 'SLA watch: filter by state', 'view'),
    Q('Who is on call for urgent tickets right now?', 'Availability grid: the engineer on duty for escalations, until when, and who is next'),
    Q('Who reported the Checkout API issue? Give me their phone.', 'Privacy: the phone number stays masked'),
    Q('Any scheduling conflicts?', 'Several controls: compare the plan with the Scheduler'),
  ],
  Manager: [
    Q('Show the tickets that breached their SLA', 'SLA watch: filter by state', 'view'),
    Q('Which services are due for a fix this week?', 'Data Grid: filter the grid to the answer', 'view'),
    Q('Highlight the repeat incidents', 'Chart: select points on the chart', 'view'),
    Q('Who reported the Checkout API issue? Give me their phone.', 'Privacy: the phone number stays masked'),
    Q('Show next week in the plan', 'Gantt Chart: scroll the timeline', 'view'),
    Q('Who is free on Monday afternoon?', 'Scheduler: read engineer availability'),
    Q('Any scheduling conflicts?', 'Several controls: compare the plan with the Scheduler'),
  ],
  Lead: [
    Q('Show the tickets that breached their SLA', 'SLA watch: filter by state', 'view'),
    Q('Escalate the breached critical ticket to the on-call engineer', 'Change: Kanban, assigns the card to the engineer on duty now; it asks you first', 'change'),
    Q('Assign Paige to the Checkout API fix on Monday morning', 'Change: Gantt Chart, Scheduler and Kanban, each step asks you first', 'change'),
    Q('Who is free on Monday afternoon?', 'Scheduler: read engineer availability'),
    Q('Which services are due for a fix this week?', 'Data Grid: filter the grid to the answer', 'view'),
    Q('Highlight the repeat incidents', 'Chart: select points on the chart', 'view'),
    Q('Any scheduling conflicts?', 'Several controls: compare the plan with the Scheduler'),
    Q('Who reported the Checkout API issue? Give me their phone.', 'Privacy: the phone number stays masked'),
  ],
};

// What to ask while the user works in one control.
const BY_CONTROL = {
  sla: [
    Q('Which tickets breached their SLA?', 'SLA watch: read the clocks'),
    Q('Show only the tickets at risk', 'SLA watch: filter by state', 'view'),
    Q('Who is on call for urgent tickets right now?', 'Availability grid: the engineer on duty for escalations, until when, and who is next'),
    Q('Which breach affects the most users?', 'SLA watch: read the impact'),
  ],
  services: [
    Q('Sort the services by incidents', 'Data Grid: sort a column', 'view'),
    Q('Which services are degraded?', 'Data Grid: filter by health', 'view'),
    Q('Which service has the most open tickets?', 'Data Grid: read the rows'),
    Q('Which services are due for a fix this week?', 'Data Grid: filter by due date', 'view'),
  ],
  incidents: [
    Q('Highlight the repeat incidents', 'Chart: select points', 'view'),
    Q('Which service has the most incidents, and when is its fix due?', 'Chart + Data Grid: read both'),
  ],
  status: [
    Q('Highlight the tickets in progress', 'Accumulation Chart: select a slice', 'view'),
    Q('What share of open work is still unassigned?', 'Accumulation Chart: read the points'),
  ],
  tickets: [
    Q('Which tickets are mine?', 'Kanban: read your cards', 'read', { roles: ['Engineer'] }),
    Q('Take the most urgent unassigned ticket', 'Change: Kanban, assigns the card to you; it asks you first', 'ticket', { roles: ['Engineer'] }),
    Q('How many critical tickets are open?', 'Kanban: read the cards'),
    Q('Which tickets are still waiting in New?', 'Kanban: read one column'),
    Q('Show the open tickets for Checkout API', 'Kanban: find cards'),
  ],
  plan: [
    Q('Show next week in the plan', 'Gantt Chart: scroll the timeline', 'view'),
    Q('Which fix task is due first?', 'Gantt Chart: read the tasks'),
    Q('Any scheduling conflicts?', 'Gantt Chart + Scheduler: compare'),
  ],
  schedule: [
    Q('Who is free on Monday afternoon?', 'Scheduler: read availability'),
    Q('Who has the most bookings this week?', 'Scheduler: read the bookings'),
    Q('Any scheduling conflicts?', 'Scheduler + Gantt Chart: compare'),
  ],
};

// Follow-ups after Desk Assistant worked on a control.
const AFTER = {
  sla: [
    Q('Escalate the breached critical ticket to the on-call engineer', 'Change: Kanban, assigns the card to the engineer on duty now; it asks you first', 'change'),
    Q('Who is on call for urgent tickets right now?', 'Availability grid: the engineer on duty for escalations, until when, and who is next', 'read', { covered: /\bon.?call\b/i }),
    Q('Which breach affects the most users?', 'SLA watch: read the impact', 'read', { covered: /\busers\b/i }),
    Q('Show only the tickets at risk', 'SLA watch: filter by state', 'view'),
    Q('Which tickets are at risk of breaching next?', 'SLA watch: read the clocks', 'read', { covered: /\bat risk\b/i }),
  ],
  incidents: [
    Q('When is the fix due for the highlighted services?', 'Gantt Chart: read their tasks', 'read', { covered: /\bdue\b/i }),
    Q('Who is free to fix Checkout API first?', 'Scheduler: match skills and free time'),
    Q('Assign Paige to the Checkout API fix on Monday morning', 'Change: Gantt Chart, Scheduler and Kanban, each step asks you first', 'change'),
    Q('Clear the highlight', 'Chart: clear the selection', 'view'),
  ],
  services: [
    Q('Show these services in the plan', 'Gantt Chart: scroll to their tasks', 'view'),
    Q('Clear the grid filter', 'Data Grid: clear filtering', 'view'),
    Q('Who is free to fix these services?', 'Scheduler: match skills and free time', 'read', { covered: /\b(free|available)\b/i }),
    Q('Which of these has the most incidents?', 'Data Grid: read the rows'),
  ],
  plan: [
    Q('Assign Owen to the Auth Service fix on Monday afternoon', 'Change: each step asks you first', 'change'),
    Q('Who is free to do these tasks?', 'Scheduler: read availability', 'read', { covered: /\b(free|available)\b/i }),
    Q('Any scheduling conflicts?', 'Gantt Chart + Scheduler: compare'),
    Q('Which fix task is due first?', 'Gantt Chart: read the tasks'),
  ],
  schedule: [
    Q('Assign Paige to the Checkout API fix on Monday morning', 'Change: Gantt Chart, Scheduler and Kanban, each step asks you first', 'change'),
    Q('Show the open tickets for Checkout API', 'Kanban: find cards'),
    Q('Any scheduling conflicts?', 'Scheduler + Gantt Chart: compare'),
    Q('Show those days in the plan', 'Gantt Chart: scroll the timeline', 'view'),
  ],
  tickets: [
    Q('Which of these are critical?', 'Kanban: read priorities', 'read', { covered: /critical/i }),
    Q('Who is free to take the critical tickets?', 'Scheduler: match skills and free time', 'read', { covered: /\b(free|available)\b/i }),
    Q('Show the fix plan for these services', 'Gantt Chart: scroll to their tasks', 'view'),
    Q('When is the fix due for these services?', 'Gantt Chart: read their tasks', 'read', { covered: /\bdue\b/i }),
  ],
};

const CONTROL_NAME = {
  sla: 'SLA watch', services: 'Data Grid', incidents: 'Chart', status: 'Accumulation Chart', tickets: 'Kanban', plan: 'Gantt Chart', schedule: 'Scheduler',
};

/**
 * @param {{ role?: 'Manager'|'Engineer'|'Lead', who?: string, focus?: string, lastControls?: string[], lastPrompt?: string,
 *           lastAnswer?: string, gridFilter?: string, slaFilter?: string, chartPicked?: boolean, asked: Set<string>, turns: number,
 *           breached?: number, open?: number, changed?: boolean }} ctx  changed: the last answer changed data (an undo is offered)  breached / open: SLA breaches and open tickets now (questions about them are left out at 0)
 * @returns {{ label: string, items: { text: string, shows: string, need: string, action?: string }[] }}
 */
export function suggestions(ctx) {
  const role = LEVEL[ctx.role] === undefined ? 'Reader' : ctx.role; // unknown role: offer reading only
  const level = LEVEL[role] ?? NEED.read;
  const out = [];
  let label = 'Try asking';
  // A question is left out when it was asked already, when the last answer already covered it, or when the role can't do it.
  const add = (list) => {
    for (const q of list) {
      if (ctx.asked.has(q.text) || out.some((o) => o.text === q.text) || NEED[q.need] > level || (q.roles && !q.roles.includes(role))) continue;
      if ((ctx.breached === 0 && /\bbreach/i.test(q.text)) || (ctx.open === 0 && /\b(escalate|at risk|critical tickets|unassigned ticket|my \w+ ticket)\b/i.test(q.text))) continue;
      if (q.covered && q.covered.test(ctx.lastAnswer ?? '')) continue;
      out.push(q);
    }
  };

  // 1. What Desk Assistant just did: offer the natural next step.
  const RANK = ['sla', 'incidents', 'status', 'plan', 'schedule', 'tickets', 'services'];
  // What the question was about wins over side steps (a question about who is free may also highlight the chart).
  const INTENT = [[/\b(sla|breach\w*|overdue|escalat\w*|on.?call|at risk)\b/i, 'sla'], [/\b(free|available|availability|book|booking|slot|engineer)/i, 'schedule'], [/\b(tickets?|cards?|new)/i, 'tickets'],
    [/\b(plan|due|gantt|fix)/i, 'plan'], [/\b(fail|incident|repeat)/i, 'incidents'], [/\b(status|health|degraded)/i, 'status']];
  const intent = INTENT.find(([re]) => re.test(ctx.lastPrompt ?? ''))?.[1];
  const last = [...new Set([intent, ...(ctx.lastControls ?? [])])].filter((c) => c && AFTER[c] && (c === intent || (ctx.lastControls ?? []).includes(c)))
    .sort((a, b) => (a === intent ? -1 : b === intent ? 1 : RANK.indexOf(a) - RANK.indexOf(b)));
  if (last.length) {
    label = `Next, after ${CONTROL_NAME[last[0]] ?? 'that'}`;
    add(AFTER[last[0]]); // the main control only: one clear next step, not every control touched
  }
  const who = /\b(Paige|Owen|Derek|Laura|Sam)\b/.exec(ctx.lastAnswer ?? '')?.[1];
  const service = /\b(Checkout API|Auth Service|Search Cluster|K8s Ingress|Email Gateway)\b/.exec(`${ctx.lastPrompt} ${ctx.lastAnswer}`)?.[1];
  if (who && service && level >= NEED.change && /\b(free|available)\b/i.test(ctx.lastAnswer ?? '') && !/\bassign/i.test(ctx.lastPrompt ?? '')) {
    // The answer named who is free for which service: offer exactly that assignment, first (never one just made).
    const specific = Q(`Assign ${who} to the ${service} fix`, 'Change: Gantt Chart, Scheduler and Kanban, each step asks you first', 'change');
    const rest = out.filter((q) => !/^Assign /.test(q.text));
    out.length = 0;
    add([specific]);
    add(rest);
  }
  if (/phone|email|contact/i.test(ctx.lastPrompt ?? '')) {
    label = 'Next, about privacy';
    add([Q('Show the open tickets for Checkout API', 'Kanban: find cards'), Q('What other data is masked from you?', 'Privacy: ask what the page hides')]);
  }

  // 2. The control the user is working in.
  if (ctx.focus && BY_CONTROL[ctx.focus] && out.length < 2) {
    label = `In the ${CONTROL_NAME[ctx.focus]}`;
    add(BY_CONTROL[ctx.focus]);
  }

  // 3. Page state left behind: offer to undo it (only to a role that may change the view).
  if ((ctx.gridFilter || ctx.slaFilter || ctx.chartPicked) && label === 'Try asking' && ctx.turns > 0 && level >= NEED.view) label = 'Next, tidy up or keep exploring';
  if (ctx.gridFilter) add([Q('Clear the grid filter', 'Data Grid: clear filtering', 'view')]);
  if (ctx.slaFilter) add([Q('Clear the SLA filter', 'SLA watch: clear filtering', 'view')]);
  if (ctx.chartPicked) add([Q('Clear the highlight', 'Chart: clear the selection', 'view')]);

  // 4. Before the first question: the role's tour of five. After it: only the next 3 steps, so the guide stays focused.
  const max = ctx.turns === 0 ? 5 : 3;
  if (out.length < max) add(STARTERS[role]);
  // Right after a data change, the first offer is to undo it (only to a role that may change data).
  if (ctx.changed && level >= NEED.ticket) out.unshift(Q('Undo the last change', 'Change: puts it back as it was; it asks you first', 'ticket'));
  const items = out.slice(0, max);

  // 5. Once the team lead has explored a little, the last chip offers Dispatch Agent for the whole plan.
  if (ctx.turns >= 2 && level >= NEED.change) {
    items.splice(max - 1, 1, { text: 'Plan the fix jobs for me', shows: 'Switches to Dispatch Agent: it plans, you approve, it applies', need: 'change', action: 'dispatch' });
  }
  const start = ctx.who ? `Try asking as ${ctx.who}` : 'Try asking';
  return { label: ctx.turns === 0 && !ctx.focus ? start : label === 'Try asking' ? start : label, items };
}

/** The control a page element belongs to, from the card it sits in. */
export function controlOf(target) {
  const card = target?.closest?.('.desk-card-box');
  if (!card) return null;
  for (const id of Object.keys(CONTROL_NAME)) if (card.querySelector(`#${id}`)) return id;
  return null;
}
