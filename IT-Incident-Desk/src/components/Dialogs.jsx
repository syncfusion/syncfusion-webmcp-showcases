// Dialog bodies: approvals, the audit log, What the AI saw, and the run summary.

import { useState } from 'react';
import { specOf } from '../webmcp/webmcp.js';
import { DATA, HISTORY } from '../data/state.js';
import { full, statusText } from './text.js';
import { unwrap, when, readable, cardChanges, undoRows, sameForAll, control, verb } from '../ai/trace.js';

export function RunSummary({ summary }) {
  return (
    <div className="desk-summary">
      <div className="desk-summary-head">Run summary</div>
      {summary.rejected && <div className="desk-summary-row bad"><b>✕</b>Plan rejected: nothing was changed.</div>}
      {summary.done.map((d) => <div className="desk-summary-row ok" key={d}><b>✓</b>{d}</div>)}
      {!summary.rejected && summary.nothing && <div className="desk-summary-row"><b>○</b>{summary.readOnly ? 'Nothing changed: this job only read the page.'
        : summary.stopped ? 'Nothing changed: the job stopped before making any change.' : 'No data was changed.'}</div>}
      {summary.stopped && !summary.nothing && <div className="desk-summary-row bad"><b>✕</b>The job stopped before it finished: the changes above were made, the rest was not.</div>}
      {summary.skipped.map((d) => <div className="desk-summary-row skip" key={d}><b>–</b>{d}</div>)}
      {summary.notDone.map((d) => <div className="desk-summary-row bad" key={d}><b>✕</b>{d}</div>)}
    </div>
  );
}
export function AuditBody({ keep, onClose }) {
  const rows = [...HISTORY].reverse().slice(0, 300);
  return (
    <div className="desk-approve desk-trace-view">
      <div className="desk-approve-title">Audit log</div>
      <div className="desk-trace-note">Every tool call on this page, by anyone, newest first: {HISTORY.length} events, {keep ? 'kept in this browser across reloads' : 'since this page was loaded'}. “Reset demo data” clears it.</div>
      <div className="desk-trace-list">
        {rows.length ? (
          <table className="desk-audit desk-audit-all">
            <thead><tr><th>Time</th><th>Who</th><th>Tool</th><th>Route</th><th>Outcome</th></tr></thead>
            <tbody>{rows.map((a) => (
              <tr key={a.eventId}><td>{new Date(a.timestamp).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })}</td>
                <td>{a.userId ?? 'unknown'}</td><td><code>{(a.targets ?? []).join(', ') || a.tool}</code></td><td>{a.transport === 'mcp' ? 'MCP' : 'WebMCP'}</td>
                <td className={a.outcome === 'success' ? 'ok' : 'bad'}>{a.outcome}{a.errorCode ? ` · ${a.errorCode}` : ''}{a.affectedCount != null ? ` · ${a.affectedCount} item(s)` : ''}</td></tr>
            ))}</tbody>
          </table>
        ) : <div className="desk-trace-note">No tool calls yet.</div>}
      </div>
      <div className="desk-approve-actions"><button type="button" className="primary" onClick={onClose}>Close</button></div>
    </div>
  );
}
/** The approval dialog's body: a change in plain words, a plan with its checks, or an undo. */
export function ApprovalBody({ approval, onAnswer }) {
  const who = approval.who;
  if (approval.kind === 'plan') {
    const items = approval.plan.items ?? [];
    const ids = (a) => items.filter((i) => i.action === a).map((i) => i.ticket).filter(Boolean);
    const live = items.filter((i) => i.action !== 'skip');
    const grid = [ids('update').length && `update ${ids('update').join(', ')}`, ids('create').length && `create ${ids('create').join(', ')}`,
      ids('move').length && `move ${ids('move').join(', ')}`,
      ...items.filter((i) => i.action === 'skip').map((i) => `skip ${i.service}${i.ticket ? ` (${i.ticket})` : ''}`)].filter(Boolean).join(' · ');
    const deps = items.filter((i) => i.dependsOn).length;
    return (
      <div className="desk-approve">
        <div className="desk-approve-title">Apply this fix plan?</div>
        <div className="desk-approve-who">Asked by {who.name}'s agent over MCP · runs with {who.name}'s permissions</div>
        <div className="desk-plan-list">{items.map((i) => (
          <div key={i.service} className={`desk-plan-item ${i.action}`}>
            <b>{i.service}</b>
            <span>{i.action === 'skip' ? `skip · ${i.why ?? ''}` : `${i.engineer ?? ''} · ${i.start ? when(i.start).replace(/:00/g, '') : ''}${i.ticket ? ` · ${i.action === 'create' ? 'new ' : ''}${i.ticket}` : ''}`}</span>
          </div>
        ))}</div>
        <table>
          <tbody>
            <tr><td>Data Grid</td><td>{grid || '—'}</td></tr>
            <tr><td>Gantt Chart</td><td>{ids('move').length ? `move ${live.length} task${live.length === 1 ? '' : 's'}` : `schedule ${live.length} tasks`}{deps ? `, ${deps} dependenc${deps === 1 ? 'y' : 'ies'}` : ''}</td></tr>
            <tr><td>Scheduler</td><td>{ids('move').length ? `move ${live.length} booking${live.length === 1 ? '' : 's'}` : `add ${live.length} bookings`}, no overlaps</td></tr>
            <tr><td>Kanban</td><td>{ids('move').length ? 'no card changes' : `move ${ids('update').length} cards to Assigned · add ${ids('create').length} new cards`}</td></tr>
          </tbody>
        </table>
        {approval.checks?.length > 0 && <div className="desk-checks" title={approval.checks.join('\n')}>✓ The page checked this plan: {approval.checks.length} checks passed (engineers free, times in shift, no overlaps, tickets valid)</div>}
        <div className="desk-approve-foot">Nothing changes until you approve. Every step is written to the audit log.</div>
        <div className="desk-approve-actions">
          <button type="button" className="ghost" onClick={() => onAnswer(false)}>Reject</button>
          <button type="button" className="primary" onClick={() => onAnswer(true)}>Approve plan</button>
        </div>
      </div>
    );
  }
  const r = approval.request;
  const cards = /^(updateCard|addCard)$/.test(r.tool) ? cardChanges(r) : [];
  const many = cards.length > 1;
  // An export, copy or print changes nothing on the page: data leaves it, as a file, on the clipboard or on paper.
  const out = specOf(`${r.controlId}_${r.tool}`)?.mutability === 'ExternalExport';
  const title = r.undo ? (r.undo.length === 1 ? 'Undo this change?' : `Undo these ${r.undo.length} changes?`)
    : out ? ({ copy: 'Copy these rows?', print: 'Print this?' }[r.tool] ?? 'Download this file?') : 'Apply this change?';
  return (
    <div className="desk-approve">
      <div className="desk-approve-title">{title}</div>
      <div className="desk-approve-who">Asked as {who?.name} · runs with {who?.name}'s permissions</div>
      <div className="desk-step-head"><b>{control(`${r.controlId}_${r.tool}`)}</b><span>{verb(r.tool)} · {r.affectedCount ?? (r.changes ?? []).length} {r.undo ? 'change' : 'item'}{(r.affectedCount ?? 1) === 1 ? '' : 's'}</span></div>
      <table className="desk-step-fields">
        <tbody>{(r.undo ? undoRows(r.undo) : many ? sameForAll(cards) : readable(r)).map(([k, v], i) => <tr key={`${k}-${i}`}><td>{k}</td><td>{v}</td></tr>)}</tbody>
      </table>
      {many && <CardList cards={cards} />}
      {r.undo && <div className="desk-approve-note">Each control goes back to how it was just before {r.undo.length === 1 ? 'this change' : 'the earliest of these'}.</div>}
      <div className="desk-approve-foot">{out ? 'No data leaves the page until you approve.' : 'Nothing changes until you approve.'} Every step is written to the audit log.</div>
      <div className="desk-approve-actions">
        <button type="button" className="ghost" onClick={() => onAnswer(false)}>Reject</button>
        <button type="button" className="primary" onClick={() => onAnswer(true)}>Approve</button>
      </div>
    </div>
  );
}

export function TraceBody({ trace, onClose }) {
  const [open, setOpen] = useState(() => new Set());
  const toggle = (i) => setOpen((o) => { const n = new Set(o); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  return (
    <div className="desk-approve desk-trace-view">
      <div className="desk-approve-title">What the AI saw</div>
      <div className="desk-trace-note">Every tool call, in order. The model sees only what each tool returns: nothing else from the page reaches it. Masked fields stay masked.</div>
      <div className="desk-trace-tools">
        <button type="button" className="ghost" onClick={() => setOpen(new Set(trace.map((_, i) => i)))}>Expand all</button>
        <button type="button" className="ghost" onClick={() => setOpen(new Set())}>Collapse all</button>
      </div>
      <div className="desk-trace-list">
        {trace.map((e, i) => (
          <div className={`desk-trace-item ${open.has(i) ? 'open' : ''}`} key={i}>
            <div className="desk-trace-head" role="button" tabIndex={0} aria-expanded={open.has(i)}
              onClick={() => toggle(i)} onKeyDown={(k) => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); toggle(i); } }}>
              <span className="desk-caret">{open.has(i) ? '▾' : '▸'}</span><b>{i + 1}. {control(e.name)} · {verb(e.name)}</b><code>{e.name}</code>{e.error ? <span className="bad">failed</span> : <span className="ok">✓</span>}</div>
            {open.has(i) && <>
            <div className="desk-trace-k">AI → page · arguments</div><pre>{full(e.args ?? {})}</pre>
            <div className="desk-trace-k">Page → AI · result</div><pre>{e.error ?? full(unwrap(e.result))}</pre>
            <div className="desk-trace-k">Audit log</div>
            {e.audit?.length ? (
              <table className="desk-audit"><tbody>{e.audit.map((a) => (
                <tr key={a.eventId}><td className={a.outcome === 'success' ? 'ok' : 'bad'}>{a.outcome}{a.errorCode ? ` · ${a.errorCode}` : ''}</td>
                  <td>{new Date(a.timestamp).toLocaleTimeString()} · {a.userId ?? 'unknown'} · {a.transport} · {a.durationMs} ms{a.affectedCount != null ? ` · ${a.affectedCount} item(s)` : ''}</td>
                  <td><code>{(a.targets ?? []).join(', ') || a.tool}</code>{a.approvalId && <code> · approval {a.approvalId.slice(0, 8)}</code>}<code> · event {a.eventId.slice(0, 8)}</code></td></tr>))}
              </tbody></table>
            ) : <div className="desk-trace-note">No audit event (the call did not reach the page pipeline).</div>}
            </>}
          </div>
        ))}
      </div>
      <div className="desk-approve-actions"><button type="button" className="primary" onClick={onClose}>Close</button></div>
    </div>
  );
}

function CardList({ cards }) {
  const late = cards.filter((c) => DATA.sla.find((s) => s.Ticket === c.id)?.State === 'Breached').length;
  const resolving = cards.some((c) => c.diffs.some(([k, , to]) => k === 'Status' && to === 'Resolved'));
  return (
    <>
      <ul className="desk-approve-cards">{cards.map((c) => (
        <li key={c.id}><b>{c.id}</b><span>{c.title}</span>
          <em>{c.diffs.map(([k, from, to]) => `${statusText(from) || '—'} → ${statusText(to)}`).join(' · ')}</em></li>
      ))}</ul>
      {resolving && late > 0 && <div className="desk-approve-warn">{late} of these {late === 1 ? 'is' : 'are'} already past {late === 1 ? 'its' : 'their'} SLA: resolving records {late === 1 ? 'it as a miss' : 'them as misses'}.</div>}
    </>
  );
}
