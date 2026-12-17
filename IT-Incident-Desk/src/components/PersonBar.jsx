// "Show work for": one engineer's work across the page, or everyone's. An engineer sees only their own (locked).

import { ENGINEERS } from '../data/data.js';
import { Icon, Avatar } from './Icon.jsx';

export function PersonBar({ person, me, work, onPick, locked }) {
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  return (
    <div className="desk-people">
      <div className="desk-people-pick" role="group" aria-label="Show work for">
        <span className="desk-people-label"><Icon name="people" size={14} />{locked ? 'Your work' : 'Show work for'}</span>
        {!locked && <button type="button" aria-pressed={!person} onClick={() => onPick('')}>Everyone</button>}
        {ENGINEERS.filter((e) => !locked || e.Id === person).map((e) => (
          <button key={e.Id} type="button" aria-pressed={person === e.Id} title={`${e.Id} · ${e.Skill}`} disabled={locked} onClick={() => onPick(person === e.Id ? '' : e.Id)}>
            <Avatar name={e.Id} />{e.Id}{me.name === e.Id && <small>you</small>}
          </button>
        ))}
      </div>
      {work && (
        <div className="desk-people-sum" aria-live="polite">
          <b>{work.person}{me.name === work.person ? ' (you)' : ''}</b>
          <span>{count(work.open.length, 'open ticket')}{work.inProgress ? ` · ${work.inProgress} in progress` : ''}</span>
          <span className={work.breached ? 'bad' : work.atRisk ? 'warn' : ''}>SLA {work.breached} breached · {work.atRisk} at risk</span>
          <span>{count(work.fixTasks.length, 'fix task')}</span>
          <span>{count(work.bookings, 'booking')} Mon–Thu</span>
          {work.onCall && <span className="ok">On call now</span>}
        </div>
      )}
    </div>
  );
}
