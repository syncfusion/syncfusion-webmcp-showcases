// Follow the AI: before a tool call runs, bring its control into view and light it up, so people watching see
// which Syncfusion control the agent is working on. Reads get a short glance; changes get a longer look.
const CARD_OF = { services: 'services', incidents: 'incidents', status: 'status', tickets: 'tickets', plan: 'plan', schedule: 'schedule' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const isRead = (tool) => /^(get|search)/.test(tool);

let current = null;

/** The agent call in progress (from any agent: Desk Assistant, a browser agent or an MCP client), so the approval dialog can show the values it would write. */
export const pendingCall = { name: null, args: null };

function cardFor(control) {
  const id = CARD_OF[control];
  const el = id && document.getElementById(id);
  return el?.closest('.desk-card-box') ?? null;
}

function inView(card) {
  const body = document.querySelector('.desk-body');
  if (!body) return true;
  const b = body.getBoundingClientRect(), r = card.getBoundingClientRect();
  return r.top >= b.top + 8 && r.bottom <= b.bottom - 8;
}

/**
 * Light up the control a tool belongs to, and wait long enough for people to see it.
 * @param {string} name full tool name, e.g. services_filterByColumn
 * @param {{ who: string, label: string }} tag what the badge says
 */
export async function spotlight(name, tag) {
  const control = String(name).split('_')[0];
  const tool = String(name).replace(/^.*_/, '');
  const card = cardFor(control);
  if (!card) return;
  if (current && current !== card) current.classList.remove('desk-spot', 'desk-spot-read');
  current = card;
  card.dataset.spot = `${tag.who} · ${tag.label}`;
  card.classList.toggle('desk-spot-read', isRead(tool));
  card.classList.add('desk-spot');
  if (!inView(card)) {
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await wait(650);
  }
  await wait(isRead(tool) ? 250 : 550);
}

/** After the call: keep the glow a moment on changes, so the result registers. */
export async function release(name) {
  const tool = String(name).replace(/^.*_/, '');
  await wait(isRead(tool) ? 150 : 700);
}

/** At the end of a run: clear the glow and bring the assistant panel back into view where it is below the board. */
export function settle() {
  current?.classList.remove('desk-spot', 'desk-spot-read');
  current = null;
  const side = document.querySelector('.desk-side');
  if (side && getComputedStyle(side).position !== 'sticky') side.scrollIntoView({ behavior: 'smooth', block: 'end' });
}

/** Wrap agent tools so each call follows the spotlight. */
export function followed(tools, who, labelOf) {
  return tools.map((t) => ({
    ...t,
    call: async (args) => {
      await spotlight(t.name, { who, label: labelOf(t.name) });
      pendingCall.name = t.name; pendingCall.args = args;
      try { return await t.call(args); } finally { pendingCall.name = null; pendingCall.args = null; await release(t.name); }
    },
  }));
}
