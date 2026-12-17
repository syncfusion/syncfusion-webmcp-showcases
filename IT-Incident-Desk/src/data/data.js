// IT Incident Desk seed data: a global service desk (US, EU, APAC teams), Thu 10 Dec 2026. The fix week is Mon 14 – Thu 17 Dec.
import { slaOf } from './sla.js';
export const TODAY = new Date(2026, 11, 10);
export const at = (day, hour) => new Date(2026, 11, day, Math.floor(hour), Math.round((hour % 1) * 60));
const noon = (y, m, d) => new Date(y, m, d, 12);
// The demo's clock starts at 9:30 AM on Thu 10 Dec 2026 and then runs in real time, so the SLA timers count down.
export const DEMO_START = new Date(2026, 11, 10, 9, 30);
const LOADED = Date.now();
export const clock = () => new Date(DEMO_START.getTime() + (Date.now() - LOADED));
const ago = (hours) => new Date(DEMO_START.getTime() - Math.round(hours * 60) * 6e4);

// The incident team. The engineer works their own tickets, the team lead assigns, plans and schedules, the manager oversees.
export const USERS = {
  jordan: { userId: 'jordan', name: 'Jordan', role: 'support engineer', label: 'Support engineer', roles: ['Engineer'], initials: 'JO', color: '#4F46E5' },
  morgan: { userId: 'morgan', name: 'Morgan', role: 'incident team lead', label: 'Team lead', roles: ['Lead'], initials: 'MO', color: '#0EA5A4' },
  alex: { userId: 'alex', name: 'Alex', role: 'service desk manager', label: 'Service desk manager', roles: ['Manager'], initials: 'AL', color: '#E4572E' },
};
/** How each role is shown to people. */
export const ROLE_NAME = { Engineer: 'Engineer', Lead: 'Team lead', Manager: 'Manager' };

// 42 services in the catalog. Five have a fix window due next week. ReporterPhone is personal data:
// it is not shown in the grid, and an AI only ever sees it masked. Numbers use fictional 555 ranges.
const DUE = [
  { Service: 'Checkout API', LastChange: noon(2026, 8, 2), NextDue: noon(2026, 11, 14), Incidents30d: 5, ReportedBy: 'J. Carter', ReporterPhone: '+1 415 555 0142' },
  { Service: 'Auth Service', LastChange: noon(2026, 8, 20), NextDue: noon(2026, 11, 15), Incidents30d: 4, ReportedBy: 'A. Miller', ReporterPhone: '+1 617 555 0188' },
  { Service: 'Search Cluster', LastChange: noon(2026, 9, 8), NextDue: noon(2026, 11, 16), Incidents30d: 2, ReportedBy: 'K. Turner', ReporterPhone: '+1 415 555 0120' },
  { Service: 'K8s Ingress', LastChange: noon(2026, 9, 30), NextDue: noon(2026, 11, 17), Incidents30d: 1, ReportedBy: 'K. Turner', ReporterPhone: '+1 415 555 0120' },
  { Service: 'Email Gateway', LastChange: noon(2026, 10, 12), NextDue: noon(2026, 11, 17), Incidents30d: 1, ReportedBy: 'S. Brooks', ReporterPhone: '+1 212 555 0119' },
];
const KINDS = ['Billing API', 'Orders DB', 'CDN Edge', 'Payments Queue', 'VPN Gateway', 'HR Portal', 'Data Lake', 'Mobile Backend', 'Wiki', 'Chat Service'];
const REPORTERS = [['S. Brooks', '+1 212 555 0119'], ['L. Reed', '+1 312 555 0134'], ['K. Turner', '+1 415 555 0120'], ['A. Miller', '+1 617 555 0188']];
/** A service's open tickets on the board, as the catalog shows them: "2 critical", "1 in progress", "3 open" or "None". */
export function openTicketsText(cards, service) {
  const open = cards.filter((c) => c.Service === service && c.Status !== 'Resolved');
  if (!open.length) return 'None';
  const critical = open.filter((c) => c.Priority === 'Critical').length;
  if (critical) return `${critical} critical`;
  return open.every((c) => c.Status === 'InProgress') ? `${open.length} in progress` : `${open.length} open`;
}
/**
 * A service's health follows its open tickets, as a status page does: Degraded while it has an open Critical ticket,
 * Watch while it has an open High ticket or one past its SLA, Healthy otherwise. Resolving the tickets heals it.
 */
export function healthOf(cards, service, now = DEMO_START) {
  const open = cards.filter((c) => c.Service === service && c.Status !== 'Resolved');
  if (open.some((c) => c.Priority === 'Critical')) return 'Degraded';
  if (open.some((c) => c.Priority === 'High' || slaOf(c, now).state === 'Breached')) return 'Watch';
  return 'Healthy';
}
export const services = (cards = tickets(), now = DEMO_START) => {
  const rest = [];
  for (let i = 0; rest.length < 37; i += 1) {
    const [by, phone] = REPORTERS[i % REPORTERS.length];
    rest.push({
      Service: `${KINDS[i % KINDS.length]} ${['US', 'EU', 'APAC', 'Global'][Math.floor(i / KINDS.length)]}`,
      LastChange: noon(2026, 9 + (i % 3), 1 + ((i * 7) % 27)), NextDue: noon(2027, i % 3, 4 + ((i * 5) % 24)),
      Incidents30d: 0, ReportedBy: by, ReporterPhone: phone,
    });
  }
  return [...DUE, ...rest].map((s) => ({ ...s, Health: healthOf(cards, s.Service, now), OpenTickets: openTicketsText(cards, s.Service) }));
};
export const SERVICE_FIELDS = {
  Service: 'public', LastChange: 'public', NextDue: 'public', Health: 'public', Incidents30d: 'public', OpenTickets: 'public',
  ReportedBy: 'public', ReporterPhone: 'pii',
};

// 38 tickets on the board: New 12, Assigned 11, In progress 9, Resolved 6. Four open ones are critical.
// Each has the time it was opened (its SLA clock), the users affected (Impact), and when resolved, the time it was resolved.
const card = (Id, Title, Status, Priority = 'Normal', Assignee = 'Unassigned', extra = {}) => ({ Id, Title, Service: Title.split(' · ')[0], Status, Priority, Assignee, ...extra });
const FILL = ['Billing API US · 502 errors', 'Orders DB US · slow queries', 'CDN Edge US · cache misses', 'Payments Queue US · backlog', 'VPN Gateway US · drops',
  'HR Portal US · login loop', 'Data Lake US · job failed', 'Mobile Backend US · timeouts', 'Wiki US · search broken', 'Chat Service US · lag',
  'Billing API EU · tax rounding', 'Orders DB EU · replica lag', 'CDN Edge EU · TLS warning', 'Payments Queue EU · retries', 'VPN Gateway EU · cert expiry',
  'HR Portal EU · SSO error', 'Data Lake EU · storage quota', 'Mobile Backend EU · push delay', 'Wiki EU · edit conflict', 'Chat Service EU · file upload',
  'Billing API APAC · invoices', 'Orders DB APAC · failover test', 'CDN Edge APAC · purge', 'Payments Queue APAC · dead letters', 'VPN Gateway APAC · MFA',
  'HR Portal APAC · locale', 'Data Lake APAC · schema drift', 'Mobile Backend APAC · crash spike', 'Wiki APAC · permissions', 'Chat Service APAC · bots',
  'Billing API Global · webhooks', 'Orders DB Global · backups'];
let fill = 0;
// First-line tickets (sign-in and locale problems) sit with Jordan, the support engineer.
const FIRST_LINE = new Set(['HR Portal EU · SSO error', 'HR Portal APAC · locale']);
const filler = (status, n, spec) => Array.from({ length: n }, (_, k) => {
  const { prio = 'Normal', ...extra } = spec(k);
  const title = FILL[fill++];
  const owner = status === 'New' ? 'Unassigned' : FIRST_LINE.has(title) ? 'Jordan' : ['Owen', 'Laura', 'Sam', 'Paige', 'Derek'][fill % 5];
  return card(`INC-${2100 + fill - 1}`, title, status, prio, owner, extra);
});
const users = (k) => 40 + ((k * 137) % 560);
// Hours since each Assigned ticket was opened (3-day target): one breached (VPN Gateway EU), one close to it.
const ASSIGNED_AGE = [18, 22, 27, 31, 84, 40, 44, 48, 52, 61];
const PROGRESS_AGE = [1.5, 3.5, 26, 33, 39, 45, 50];
export const tickets = () => {
  fill = 0;
  return [
    card('INC-2198', 'Checkout API · payment timeouts', 'New', 'Critical', 'Unassigned', { Opened: ago(2.42), Impact: 12400 }),
    card('INC-2201', 'Auth Service · token refresh failures', 'New', 'Critical', 'Unassigned', { Opened: ago(4.67), Impact: 8200 }),
    ...filler('New', 10, (k) => ({ Opened: ago((20 + k * 17) / 60), Impact: users(k) })),
    card('INC-2210', 'K8s Ingress · 502s after node upgrade', 'Assigned', 'High', 'Derek', { Opened: ago(7.5), Impact: 2300 }),
    ...filler('Assigned', 10, (k) => ({ Opened: ago(ASSIGNED_AGE[k]), Impact: users(k + 3) })),
    card('INC-2189', 'Search Cluster · index lag', 'InProgress', 'High', 'Owen', { Opened: ago(20.5), Impact: 950 }),
    card('INC-2192', 'CDN Edge US · origin errors', 'InProgress', 'Normal', 'Laura', { Opened: ago(30), Impact: 640 }),
    ...filler('InProgress', 7, (k) => ({ prio: k < 2 ? 'Critical' : 'Normal', Opened: ago(PROGRESS_AGE[k]), Impact: k < 2 ? [3100, 1900][k] : users(k + 7) })),
    card('INC-2180', 'Email Gateway · bounce spike', 'Resolved', 'Normal', 'Sam', { Opened: ago(40), Resolved: ago(6), Impact: 310 }),
    ...filler('Resolved', 5, (k) => ({ Opened: ago(30 + k * 8), Resolved: ago(2 + k * 5), Impact: users(k + 11) })),
  ];
};
export const KANBAN_FIELDS = { Id: 'public', Title: 'public', Service: 'public', Status: 'public', Priority: 'public', Assignee: 'public',
  Opened: 'public', Resolved: 'public', Impact: 'public' };
/** The seed's SLA fields for tickets saved before they existed (open time, users affected, resolved time). */
export const withSeedFields = (saved) => {
  const seed = new Map(tickets().map((c) => [c.Id, c]));
  return saved.map((c) => ({ Opened: seed.get(c.Id)?.Opened, Resolved: seed.get(c.Id)?.Resolved, Impact: seed.get(c.Id)?.Impact, ...c }));
};

// On call: who answers escalations, in 8-hour turns around the demo's morning.
export const ON_CALL = [
  { who: 'Laura', from: at(9, 16), to: at(10, 8) },
  { who: 'Owen', from: at(10, 8), to: at(10, 16) },
  { who: 'Derek', from: at(10, 16), to: at(11, 8) },
];
// The last 30 days of service levels, by priority: tickets, how many met their SLA, mean minutes to acknowledge and to resolve.
export const SLA_HISTORY = [
  { Priority: 'Critical', Tickets: 9, Met: 7, Mtta: 11, Mttr: 205 },
  { Priority: 'High', Tickets: 21, Met: 19, Mtta: 34, Mttr: 372 },
  { Priority: 'Normal', Tickets: 64, Met: 62, Mtta: 96, Mttr: 1980 },
];
// Lane colours for the status donut, checked for colour-blind separation on the dark card in ring order.
export const LANES = [
  { keyField: 'New', headerText: 'New', color: '#E76624' },
  { keyField: 'Assigned', headerText: 'Assigned', color: '#338CED' },
  { keyField: 'InProgress', headerText: 'In progress', color: '#D28E05' },
  { keyField: 'Resolved', headerText: 'Resolved', color: '#00A888', legend: 'Resolved this week' },
];

// Incidents in the last 30 days, for the five services with a fix due next week.
export const incidents = () => DUE.map((m) => ({ service: m.Service, incidents: m.Incidents30d, color: m.Incidents30d >= 4 ? '#F5B544' : '#3B82F6' }));

// Gantt: one fix task per service, on its due day. Dispatch Agent schedules them (Engineer, Ticket, times).
export const ganttTasks = () => [
  { TaskID: 1, TaskName: 'Checkout API · database failover fix', StartDate: at(14, 0), EndDate: at(15, 0), Risk: true, Engineer: '', Ticket: '' },
  { TaskID: 2, TaskName: 'Auth Service · load balancer fix', StartDate: at(15, 0), EndDate: at(16, 0), Risk: true, Engineer: '', Ticket: '' },
  { TaskID: 3, TaskName: 'Search Cluster · reindex', StartDate: at(16, 0), EndDate: at(17, 0), Risk: false, Engineer: '', Ticket: '' },
  { TaskID: 4, TaskName: 'K8s Ingress · config rollout', StartDate: at(17, 0), EndDate: at(18, 0), Risk: false, Engineer: '', Ticket: '' },
  { TaskID: 5, TaskName: 'Email Gateway · TLS certificate rotation', StartDate: at(17, 0), EndDate: at(18, 0), Risk: false, Engineer: '', Ticket: '' },
];

// Engineers: Scheduler resources. The event's Location slot is mapped to the engineer, so the Scheduler tools
// (createEvent / updateEvent take Subject, StartTime, EndTime, Location...) place a job on an engineer's row.
export const ENGINEERS = [
  { Id: 'Paige', Text: 'Paige · database', Skill: 'Database' },
  { Id: 'Owen', Text: 'Owen · networking', Skill: 'Networking' },
  { Id: 'Derek', Text: 'Derek · Kubernetes', Skill: 'Kubernetes' },
  { Id: 'Laura', Text: 'Laura · security', Skill: 'Security' },
  { Id: 'Sam', Text: 'Sam · general', Skill: 'General' },
  { Id: 'Jordan', Text: 'Jordan · service desk', Skill: 'Service desk' },
];
let eid = 100;
const ev = (eng, subject, day, s, endDay, e, kind = 'busy') => ({ Id: ++eid, Subject: subject, StartTime: at(day, s), EndTime: at(endDay, e), Engineer: eng, Kind: kind });
export const bookings = () => {
  eid = 100;
  return [
    ev('Paige', 'Training', 14, 13, 14, 16),
    ev('Owen', 'INC-2189 Search Cluster', 14, 8, 14, 12),
    ev('Owen', 'INC-2189 Search Cluster', 15, 8, 15, 12),
    ev('Derek', 'INC-2210 K8s Ingress repair', 14, 8, 14, 13),
    ev('Derek', 'INC-2210 K8s Ingress repair', 15, 8, 15, 16),
    ev('Derek', 'INC-2210 K8s Ingress repair', 16, 8, 16, 12),
    ev('Laura', 'INC-2192 CDN Edge US', 14, 8, 14, 12),
    ev('Laura', 'Security audit', 14, 12, 16, 16),
    ev('Sam', 'Data center migration · US-East', 14, 8, 17, 16, 'project'),
  ];
};
export const ROSTER_FIELDS = { Engineer: 'public', Skill: 'public', OnCall: 'public', Mon: 'public', Tue: 'public', Wed: 'public', Thu: 'public' };
const hourText = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric' });
const dayText = (d) => d.toLocaleDateString('en-US', { weekday: 'short' });
const onCallText = (id) => ON_CALL.filter((r) => r.who === id).map((r) => `${dayText(r.from)} ${hourText(r.from)} – ${dayText(r.to)} ${hourText(r.to)}`).join(', ');

/** The availability roster (one row per engineer), recomputed from the Scheduler's events; agents read it. */
export function roster(events) {
  const days = { Mon: 14, Tue: 15, Wed: 16, Thu: 17 };
  return ENGINEERS.map((t) => {
    const mine = events.filter((e) => e.Engineer === t.Id);
    return { Engineer: t.Id, Skill: t.Skill, OnCall: onCallText(t.Id), ...Object.fromEntries(Object.entries(days).map(([k, d]) => [k, freeText(mine, d)])) };
  });
}

/** Free hours per day (8 AM – 4 PM shift) from an engineer's Scheduler events. */
export function freeText(events, day) {
  let free = [[8, 16]];
  for (const e of events) {
    const s = new Date(e.StartTime), en = new Date(e.EndTime);
    const ds = new Date(2026, 11, day, 0), de = new Date(2026, 11, day, 23, 59);
    if (en <= ds || s >= de) continue;
    const a = s < ds ? 8 : s.getHours() + s.getMinutes() / 60, b = en > de ? 16 : en.getHours() + en.getMinutes() / 60;
    free = free.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [[x, Math.max(x, a)], [Math.min(y, b), y]].filter(([p, q]) => q - p > 0.01)));
  }
  const h = (v) => { const hh = Math.floor(v), m = Math.round((v - hh) * 60); const ap = hh >= 12 ? 'PM' : 'AM'; return `${((hh + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''} ${ap}`; };
  return free.length ? free.map(([x, y]) => `${h(x)}–${h(y)}`).join(', ') : 'Fully booked';
}
