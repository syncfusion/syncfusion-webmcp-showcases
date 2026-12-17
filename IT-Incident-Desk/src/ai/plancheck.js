// Checks a Dispatch Agent plan against the page's data before anyone is asked to approve it. The model writes the plan;
// these rules decide whether it is sound. A plan that fails goes back to the model with the reasons, never to the person.
const SHIFT = [8, 16];
const WEEK = [14, 15, 16, 17]; // Mon 14 – Thu 17 Dec 2026
const hours = (d) => d.getHours() + d.getMinutes() / 60;
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/**
 * @param {{ items?: object[] }} plan the propose_plan arguments
 * @param {{ tasks: object[], engineers: object[], cards: object[], events: object[] }} data the page's current data
 * @returns {{ errors: string[], checks: string[] }} what is wrong (empty when sound) and the checks that ran
 */
export function checkPlan(plan, data) {
  const errors = [];
  const items = Array.isArray(plan?.items) ? plan.items : [];
  if (!items.length) errors.push('The plan has no items.');
  const serviceOf = (t) => String(t.TaskName).split(' · ')[0];
  const known = new Set(data.tasks.map(serviceOf).map((s) => s.toLowerCase()));
  const seen = new Set();
  const booked = [];
  for (const i of items) {
    const name = String(i.service ?? '').trim();
    if (!known.has(name.toLowerCase())) { errors.push(`"${name}" has no fix task in the plan (known: ${data.tasks.map(serviceOf).join(', ')}).`); continue; }
    if (seen.has(name.toLowerCase())) errors.push(`${name} is listed more than once.`);
    seen.add(name.toLowerCase());
    if (i.action === 'skip') continue;
    const engineer = data.engineers.find((e) => same(e.Id, i.engineer));
    if (!engineer) { errors.push(`${name}: engineer "${i.engineer ?? ''}" is not on the team (${data.engineers.map((e) => e.Id).join(', ')}).`); continue; }
    const s = new Date(i.start), e = new Date(i.end);
    if (Number.isNaN(+s) || Number.isNaN(+e) || e <= s) { errors.push(`${name}: start and end must be valid times, end after start.`); continue; }
    if (s.getFullYear() !== 2026 || s.getMonth() !== 11 || !WEEK.includes(s.getDate()) || s.toDateString() !== e.toDateString()) {
      errors.push(`${name}: the job must fall on one day, Mon 14 – Thu 17 Dec 2026.`); continue;
    }
    if (hours(s) < SHIFT[0] || hours(e) > SHIFT[1]) errors.push(`${name}: the job must sit inside the 8 AM – 4 PM shift.`);
    // The engineer's existing bookings; a booking for this same service is the job being moved, so it does not count.
    const clash = data.events.find((ev) => same(ev.Engineer, engineer.Id) && !same(ev.Subject, `Fix ${name}`)
      && new Date(ev.StartTime) < e && new Date(ev.EndTime) > s);
    if (clash) errors.push(`${name}: ${engineer.Id} is already booked then (${clash.Subject}).`);
    const other = booked.find((b) => same(b.engineer, engineer.Id) && b.s < e && b.e > s);
    if (other) errors.push(`${name}: overlaps ${other.name} for ${engineer.Id}.`);
    booked.push({ name, engineer: engineer.Id, s, e });
    const card = data.cards.find((c) => same(c.Id, i.ticket));
    if (i.action === 'update' && (!card || card.Status === 'Resolved')) errors.push(`${name}: ticket ${i.ticket ?? '(none)'} is not an open ticket to reuse.`);
    if (i.action === 'create' && card) errors.push(`${name}: ticket ${i.ticket} already exists; reuse it or pick a new id.`);
  }
  const checks = ['Every service has a fix task', 'Each service listed once', 'Engineers are on the team',
    'Jobs inside Mon 14 – Thu 17, 8 AM – 4 PM', 'No clash with existing bookings', 'No overlaps inside the plan', 'Tickets reused or created correctly'];
  return { errors, checks };
}
