// The dashboard: greeting, KPI cards, SLA panel and their small charts.

import { ON_CALL, SLA_HISTORY } from '../data/data.js';
import { onCallAt, compliance, fmtMinutes, SLA_POLICY } from '../data/sla.js';
import { DAY } from '../ai/prompts.js';
import { useCountUp, Icon, Avatar } from './Icon.jsx';
import { timeOf } from './text.js';

// The page's opening: what needs attention now, in one sentence, beside the health of every service.
export function Hero({ user, board, health, services, sla, now, onAsk, busy }) {
  const degraded = services.filter((s) => s.Health === 'Degraded');
  const toPlan = board.fixes - board.scheduled;
  const onCall = onCallAt(ON_CALL, now).now;
  const owners = board.criticalUnassigned;
  return (
    <section className="desk-hero">
      <div className="desk-hero-text">
        <span className="desk-hero-kicker"><i /><span>Live · Thu, Dec 10 · {timeOf(now)}{onCall && <> · <span className="desk-hint" title="On call: the engineer on duty for urgent tickets and escalations in this shift. Not the same as free: an engineer can be free and not on call.">On call: {onCall.who}</span></>}</span></span>
        <h2>Good morning, {user.name}. {sla.breached
          ? <><em>{sla.breached} {sla.breached === 1 ? 'ticket has' : 'tickets have'} breached {sla.breached === 1 ? 'its' : 'their'} SLA</em>{owners ? `, and ${owners} critical ${owners === 1 ? 'issue needs' : 'issues need'} an owner.` : '.'}</>
          : owners ? <><em>{owners} critical {owners === 1 ? 'issue needs' : 'issues need'}</em> an owner.</> : sla.atRisk + sla.onTrack ? <em>Every open ticket is within its SLA.</em> : <em>No open tickets: everything is resolved.</em>}</h2>
        <p>{sla.usersHit ? `${sla.usersHit.toLocaleString('en-US')} users hit by breaches · ` : ''}{sla.atRisk} at risk · {degraded.length} services degraded · {toPlan ? `${toPlan} of ${board.fixes} fixes to schedule` : board.fixes ? `all ${board.fixes} fixes scheduled` : 'no fix tasks'}</p>
        <div className="desk-hero-actions">
          {sla.breaches.slice(0, 3).map((r) => <span key={r.Ticket} className="desk-hero-chip"><i />{r.Ticket} · {r.Service} · {r.Left}</span>)}
          <button type="button" disabled={busy} onClick={() => onAsk('What should we fix first, and why?')}><Icon name="spark" size={14} />Ask Desk Assistant what to fix first</button>
        </div>
      </div>
      <Gauge health={health} total={services.length} />
    </section>
  );
}
// Last 30 days of service levels, with the on-call engineer: who acts on an escalation right now.
export function SlaPanel({ now }) {
  const { now: onCall, next } = onCallAt(ON_CALL, now);
  const met = compliance(SLA_HISTORY);
  return (
    <div className="desk-slap">
      <div className="desk-slap-top">
        <div className="desk-slap-score"><b>{(met * 100).toFixed(1)}%</b><span>met their SLA in the last 30 days</span></div>
        {onCall && (
          <div className="desk-oncall" title="On call: the engineer on duty for urgent tickets and escalations in this shift. Not the same as free: an engineer can be free and not on call.">
            <span className="desk-oncall-face"><Avatar name={onCall.who} /><i title="On duty" /></span>
            <span className="desk-oncall-text"><small>On call now · takes urgent tickets</small><b>{onCall.who}</b><small>until {timeOf(onCall.to)}{next ? ` · then ${next.who}` : ''}</small></span>
          </div>
        )}
      </div>
      <table className="desk-slap-table">
        <thead><tr><th>Last 30 days</th><th>Target (respond · fix)</th><th>Met</th><th>Avg response</th><th>Avg fix</th></tr></thead>
        <tbody>{SLA_HISTORY.map((h) => {
          const p = SLA_POLICY[h.Priority];
          return (
            <tr key={h.Priority}>
              <td><em className={`desk-pri ${h.Priority === 'Critical' ? 'crit' : h.Priority === 'High' ? 'high' : 'norm'}`}>{h.Priority}</em></td>
              <td>{fmtMinutes(p.respond)} · {fmtMinutes(p.resolve)}</td>
              <td><span className="desk-met"><i><i style={{ width: `${(h.Met / h.Tickets) * 100}%` }} /></i>{h.Met}/{h.Tickets}</span></td>
              <td className={h.Mtta > p.respond ? 'late' : ''}>{fmtMinutes(h.Mtta)}</td>
              <td className={h.Mttr > p.resolve ? 'late' : ''}>{fmtMinutes(h.Mttr)}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}
// Health of every service as a ring: healthy, watch and degraded, with the healthy share in the middle.
function Gauge({ health, total }) {
  const r = 46, c = 2 * Math.PI * r, gap = 3;
  const parts = [['Healthy', '#22C55E'], ['Watch', '#F5B544'], ['Degraded', '#EF4444']];
  let at = 0;
  return (
    <div className="desk-gauge" role="img" aria-label={`${health.Healthy} healthy, ${health.Watch} watch, ${health.Degraded} degraded of ${total} services`}>
      <svg viewBox="0 0 120 120" width="132" height="132" aria-hidden="true">
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,.06)" strokeWidth="12" />
        {parts.map(([k, color]) => {
          const len = total ? (health[k] / total) * c : 0;
          const el = <circle key={k} cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="12" strokeLinecap="butt"
            strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={-at} transform="rotate(-90 60 60)" />;
          at += len;
          return el;
        })}
      </svg>
      <div className="desk-gauge-center"><b>{total ? Math.round((health.Healthy / total) * 100) : 100}%</b><span>healthy</span></div>
      <ul>{parts.map(([k, color]) => <li key={k}><i style={{ background: color }} />{k}<b>{health[k]}</b></li>)}</ul>
    </div>
  );
}
// A bar split by share, each part labelled in its title (tooltip) and in the line under it.
export function Segments({ parts }) {
  const sum = parts.reduce((n, p) => n + p.n, 0) || 1;
  return (
    <div className="desk-seg" role="img" aria-label={parts.map((p) => `${p.n} ${p.label}`).join(', ')}>
      {parts.filter((p) => p.n).map((p) => <i key={p.label} title={`${p.n} ${p.label}`} style={{ flexGrow: p.n / sum, background: p.color }} />)}
    </div>
  );
}
// The critical tickets, each as its owner (or an open seat).
export function Owners({ cards }) {
  return (
    <div className="desk-owners">
      {cards.map((c) => (c.who && c.who !== 'Unassigned'
        ? <span key={c.id} title={`${c.id} · ${c.who}`}><Avatar name={c.who} /></span>
        : <span key={c.id} className="open" title={`${c.id} · no owner yet`}>?</span>))}
    </div>
  );
}
// The fix week: one cell per day, a dot per fix; a filled dot has an engineer.
export function Week({ days }) {
  return (
    <div className="desk-week">
      {days.map((d) => (
        <span key={d.day} title={d.tasks.map((t) => `${t.name}${t.engineer ? ` · ${t.engineer}` : ' · not scheduled'}`).join('\n')}>
          <small>{DAY[new Date(2026, 11, d.day).getDay()]}</small>
          <em>{d.tasks.map((t) => <i key={t.name} className={t.engineer ? 'on' : t.risk ? 'risk' : ''} />)}</em>
        </span>
      ))}
    </div>
  );
}
// Gradients for the bar chart (the chart's points use them by id).
export function GradientDefs() {
  return (
    <svg className="desk-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="desk-g-amber" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#B45309" /><stop offset="1" stopColor="#FBBF24" /></linearGradient>
        <linearGradient id="desk-g-blue" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#1D4ED8" /><stop offset="1" stopColor="#38BDF8" /></linearGradient>
      </defs>
    </svg>
  );
}
export function Kpi({ icon, label, value, badge, tone, viz, foot }) {
  const shown = useCountUp(value);
  return (
    <div className={`desk-kpi ${tone}`}>
      <div className="desk-kpi-top"><span className="desk-kpi-icon"><Icon name={icon} /></span><span className="desk-kpi-label">{label}</span></div>
      <div className="desk-kpi-value"><b>{shown}</b><span className={`desk-badge ${tone}`}>{badge}</span></div>
      <div className="desk-kpi-viz">{viz}</div>
      <small>{foot}</small>
    </div>
  );
}
