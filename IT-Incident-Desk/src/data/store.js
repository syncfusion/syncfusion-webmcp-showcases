// Each page load starts from the seed data. With "Keep work after reload" on (account menu), the board, the plan,
// the bookings and the audit log are kept in this browser (localStorage) instead. "Reset demo data" clears them now.
const STATE = 'incident-desk:state:v1';
const AUDIT = 'incident-desk:audit:v1';
const KEEP = 'incident-desk:keep:v1';
const AUDIT_MAX = 500;
const DATES = new Set(['StartDate', 'EndDate', 'StartTime', 'EndTime', 'LastChange', 'NextDue', 'Opened', 'Resolved']);
const revive = (k, v) => (DATES.has(k) && typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v) : v);

const read = (key) => {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw, revive) : null; } catch { return null; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
};

/** The saved { cards, tasks, events, savedAt }, or null on a first visit. */
export const loadState = () => read(STATE);
export const saveState = (state) => write(STATE, { ...state, savedAt: Date.now() });

/** Every audit event of earlier visits, oldest first. */
export const loadAudit = () => read(AUDIT) ?? [];
export const saveAudit = (events) => write(AUDIT, events.slice(-AUDIT_MAX));

export function resetAll() {
  try { localStorage.removeItem(STATE); localStorage.removeItem(AUDIT); } catch { /* storage unavailable: nothing saved */ }
}

/** Whether a reload keeps the work ("Keep work after reload" in the account menu); off by default. */
export const keepWork = () => {
  try { return localStorage.getItem(KEEP) === '1'; } catch { return false; }
};
export const setKeepWork = (on) => {
  try { if (on) localStorage.setItem(KEEP, '1'); else localStorage.removeItem(KEEP); } catch { /* storage unavailable: nothing kept */ }
};

// Without "Keep work after reload", this page load starts from the seed data.
if (!keepWork()) resetAll();
