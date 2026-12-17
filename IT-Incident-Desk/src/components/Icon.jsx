// Icons, avatars and the count-up animation.

import { useEffect, useRef, useState } from 'react';
import { USERS } from '../data/data.js';

// ---- Small visual pieces ----------------------------------------------------------------------------------------
const ICON = {
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20z M2 12h20 M12 2a15 15 0 0 1 0 20 M12 2a15 15 0 0 0 0 20',
  alert: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z M12 9v4 M12 17h.01',
  ticket: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4z M14 5v14',
  calendar: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M16 2v4 M8 2v4 M3 10h18',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z M9 12l2 2 4-4',
  lock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4',
  bars: 'M4 6h10 M4 12h16 M4 18h7',
  pie: 'M12 3a9 9 0 1 0 9 9h-9z M15 2.5A9 9 0 0 1 21.5 9H15z',
  table: 'M3 5h18v14H3z M3 10h18 M3 15h18 M9 5v14',
  board: 'M4 4h4v16H4z M10 4h4v10h-4z M16 4h4v13h-4z',
  timeline: 'M4 6h9 M8 12h10 M6 18h8 M3 3v18',
  people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M2 21a7 7 0 0 1 14 0 M17 4a4 4 0 0 1 0 7 M22 21a7 7 0 0 0-4-6.3',
  sliders: 'M4 7h10 M18 7h2 M4 17h4 M12 17h8 M16 5v4 M10 15v4',
  pencil: 'M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4',
  spark: 'M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z',
  arrow: 'M5 12h14 M13 6l6 6-6 6',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M12 6v6l4 2',
  chevron: 'M6 9l6 6 6-6',
};
// What a suggested question does: reads, changes the view, or changes data.
export const NEED_ICON = { read: 'eye', view: 'sliders', ticket: 'pencil', change: 'pencil' };
// Each section's icon, from the control it shows.
export const TAG_ICON = { Chart: 'bars', 'Accumulation Chart': 'pie', 'Data Grid': 'table', Kanban: 'board', 'Gantt Chart': 'timeline', Scheduler: 'people' };
export const TINTS = ['#E4572E', '#2563EB', '#059669', '#D97706', '#7C3AED', '#DB2777', '#0891B2'];
// Numbers ease to their new value, so a change made by an agent is seen happening (instant when motion is reduced).
export function useCountUp(value) {
  const [shown, setShown] = useState(0);
  const from = useRef(0); // first time: count up from zero
  useEffect(() => {
    if (typeof value !== 'number' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setShown(value); from.current = value; return undefined; }
    const start = performance.now(), a = from.current ?? 0;
    let raf = 0;
    const tick = (t) => {
      const k = Math.min(1, (t - start) / 700), e = 1 - (1 - k) ** 3;
      setShown(Math.round(a + (value - a) * e));
      if (k < 1) raf = requestAnimationFrame(tick); else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return shown;
}
export const Icon = ({ name, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[name]} /></svg>
);
const AVATAR = { Paige: '#DB2777', Owen: '#2563EB', Derek: '#059669', Laura: '#D97706', Sam: '#7C3AED', Jordan: USERS.jordan.color };
export function Avatar({ name }) {
  return <span className="desk-avatar" style={{ background: AVATAR[name] ?? '#475569' }} title={name}>{String(name)[0]}</span>;
}
