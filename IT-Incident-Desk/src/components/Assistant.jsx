// The assistant panel: header status, welcome, job box, Dispatch Agent run feed and the composer.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ROLE_NAME } from '../data/data.js';
import { routeState, mayUse } from '../webmcp/webmcp.js';
import { JOBS } from '../ai/prompts.js';
import { NEED_ICON, useCountUp, Icon } from './Icon.jsx';
import { isChange, control, verb, describe } from '../ai/trace.js';
import { clockText, msText, ago, traceSub } from './text.js';
import { RunSummary } from './Dialogs.jsx';

export const ROLE_TEXT = {
  Engineer: 'Works their own tickets: starts, resolves and takes them',
  Lead: 'Assigns, plans and schedules: each change asks you first',
  Manager: 'Oversees SLAs and the team: reads and changes views',
};
// The job box: the job and Run. While a job runs and after it, it folds to two lines (Edit opens it again), so the run's steps
// have the room; open, it offers two more jobs for the role.
export function JobBox({ user, job, onJob, open, busy, onEdit, onRun }) {
  return (
    <div className={`desk-job${open ? '' : ' folded'}`}>
      <div className="desk-job-head"><span>JOB FROM {user.name.toUpperCase()}</span>
        {!open && !busy && <button type="button" className="desk-job-edit" onClick={onEdit}><Icon name="pencil" size={12} />Edit</button>}
        <button type="button" className="desk-job-run" disabled={busy} onClick={onRun}>{busy ? <><span className="desk-spin" />Running</> : 'Run'}</button></div>
      {open ? (
        <>
          <textarea value={job} onChange={(e) => onJob(e.target.value)} rows={3} aria-label="Job for the Dispatch Agent" />
          <JobIdeas role={user.roles[0]} job={job} disabled={busy} onPick={onJob} />
        </>
      ) : <p className="desk-job-text" title={job}>{job}</p>}
    </div>
  );
}
// ---- The Dispatch Agent's run feed ----------------------------------------------------------------------------------------
// The phases of a job, by role: the team lead's plan is approved once, then applied; an engineer's ticket changes each ask
// first; a manager's jobs only read.
const PHASES = { Lead: ['Read', 'Approve', 'Apply', 'Report'], Engineer: ['Read', 'Change', 'Report'], Manager: ['Read', 'Report'] };
const STEP_ICON = { services: 'table', sla: 'clock', roster: 'people', tickets: 'board', incidents: 'bars', status: 'pie', plan: 'timeline', schedule: 'calendar', page: 'spark', desk: 'spark' };
// Where a job is: the phase it is in (its index), from the steps so far.
function phaseAt(role, steps) {
  if (role === 'Lead') {
    const ask = steps.find((s) => s.name === 'propose_plan');
    if (!ask) return 0;
    if (ask.status === 'running') return 1;
    return String(ask.result).startsWith('approved') ? 2 : 3;
  }
  if (role === 'Engineer') return steps.some(isChange) ? 1 : 0;
  return 0;
}
// The run feed: a status header that stays on top (what the agent is doing, the time, the job's phases), then every step as it
// happens, the answer, the summary, the details and the plan's counts. While a job runs it follows the newest step; once the person
// scrolls up to read, it stops following and offers "Latest step" until they come back down.
export function RunFeed({ role, steps, busy, wait, text, summary, trace, runAt, onTrace }) {
  const feed = useRef(null), answer = useRef(null);
  const follow = useRef(true), touched = useRef(0);
  const [away, setAway] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => { if (!busy) return undefined; const t = setInterval(() => setTick((n) => n + 1), 1000); return () => clearInterval(t); }, [busy]);
  const failed = /^Error/.test(text);
  const ran = busy || steps.length > 0 || !!text;
  const names = PHASES[role] ?? PHASES.Manager;
  const at = phaseAt(role, steps);
  // A finished job marks the phases it went through; one it did not need (no change made, no plan asked for) shows as skipped.
  const ask = steps.find((s) => s.name === 'propose_plan');
  const changed = steps.some((s) => isChange(s) && s.status === 'done');
  const happened = { Read: true, Report: true, Change: changed, Approve: !!ask, Apply: changed };
  const phase = (i) => (!ran ? '' : busy ? (i < at ? 'done' : i === at ? 'now' : '') : failed ? (i < at ? 'done' : i === at ? 'error' : '')
    : happened[names[i]] ? 'done' : 'skip');
  const last = steps[steps.length - 1];
  const asking = busy && last?.name === 'propose_plan' && last.status === 'running';
  const changes = steps.filter((s) => isChange(s) && s.status === 'done').length;
  const status = !ran ? 'Ready when you are'
    : busy && wait > 0 ? `AI service busy · trying again in ${wait} s`
    : asking ? 'Waiting for your approval'
      : busy ? (last?.status === 'running' ? describe(last, steps).text : steps.length ? 'Deciding the next step' : 'Reading the job')
        : failed ? `Stopped: ${text.replace(/^Error:\s*/, '')}` : 'Done';
  const tone = !ran ? 'idle' : asking || (busy && wait > 0) ? 'ask' : busy ? 'busy' : failed ? 'bad' : 'ok';
  const elapsed = runAt ? (runAt.end || Date.now()) - runAt.start : 0;
  const plan = ask?.args;
  const items = Array.isArray(plan?.items) ? plan.items : [];
  const conflicts = steps.filter((s) => s.status === 'error' && /overlap|conflict/i.test(s.result ?? '')).length;
  // Scroll to the newest step (or, once the job ends, to its answer), unless the person scrolled up to read.
  const toLatest = (smooth = true) => {
    const el = feed.current; if (!el) return;
    // The answer goes just under the status header, which stays on top of the feed.
    const head = el.querySelector('.desk-run-head')?.offsetHeight ?? 0;
    const end = !busy && answer.current ? Math.max(0, answer.current.offsetTop - head - 8) : el.scrollHeight;
    el.scrollTo({ top: end, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  };
  useEffect(() => { if (busy) { follow.current = true; setAway(false); } }, [busy]);
  useLayoutEffect(() => { if (follow.current) toLatest(); }, [steps.length, last?.status, text]); // eslint-disable-line react-hooks/exhaustive-deps
  // A scroll is the person's when it follows their wheel, touch, scroll key or scrollbar drag in the feed; the feed's own
  // scrolls never stop the following. Back at the end, it follows again.
  const touch = () => { touched.current = Date.now(); };
  const onKey = (e) => { if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) touch(); };
  const onPointer = (e) => { if (e.offsetX > e.currentTarget.clientWidth) touch(); }; // on the scrollbar
  const onScroll = () => {
    const el = feed.current;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 40) { follow.current = true; setAway(false); return; }
    if (Date.now() - touched.current < 1000) { follow.current = false; setAway(true); }
  };
  return (
    <div className="desk-run" ref={feed} onScroll={onScroll} onWheel={touch} onTouchMove={touch} onKeyDown={onKey} onPointerDown={onPointer} aria-label="Dispatch Agent run">
      <div className={`desk-run-head ${tone}`}>
        <div className="desk-run-status" aria-live="polite">
          {tone === 'busy' ? <span className="desk-spin" /> : <i className="desk-run-dot" />}
          <b title={status}>{status}</b>
          {ran && <span className="desk-run-meta">{steps.length} {steps.length === 1 ? 'call' : 'calls'}{changes ? ` · ${changes} ${changes === 1 ? 'change' : 'changes'}` : ''} · {clockText(elapsed)}</span>}
        </div>
        <ol className="desk-phases" aria-label="Job phases">
          {names.map((n, i) => {
            const st = phase(i);
            return (
              <li key={n} className={st} title={st === 'skip' ? `${n}: not needed, nothing was ${n === 'Approve' ? 'proposed' : 'changed'}` : undefined}>
                <span className="desk-ph-node" aria-hidden="true">{st === 'done' ? '✓' : st === 'error' ? '✕' : st === 'now' || st === 'skip' ? '' : i + 1}</span>
                <span className="desk-ph-label">{n}{st === 'skip' && <span className="desk-sr"> (not needed)</span>}</span>
              </li>
            );
          })}
        </ol>
      </div>
      {!ran && (
        <div className="desk-run-empty">
          <Icon name="arrow" size={18} />
          <span><b>Steps appear here as the Dispatch Agent works</b><small>Every step is a tool call on this page, over MCP, with {role === 'Lead' ? 'one approval for the whole plan' : role === 'Engineer' ? 'an approval for each ticket change' : 'nothing changed: your role reads'}.</small></span>
        </div>
      )}
      {steps.length > 0 && (
        <ol className="desk-steps">
          {steps.map((s, i) => {
            const d = describe(s, steps);
            const kind = s.name === 'propose_plan' ? 'ask' : isChange(s) ? 'change' : 'read';
            return (
              <li key={i} className={`${d.state} ${kind}`}>
                <b className="desk-step-mark">{s.status === 'running' && s.name !== 'propose_plan' ? <span className="desk-spin" /> : d.icon}</b>
                <span className="desk-step-body"><span>{d.text}</span>
                  <small><Icon name={s.name === 'propose_plan' ? 'shield' : STEP_ICON[s.name.split('_')[0]] ?? 'spark'} size={11} />{d.tool}</small></span>
                <em className="desk-step-time">{msText(s.ms)}</em>
              </li>
            );
          })}
        </ol>
      )}
      {text && (
        <div ref={answer} className={`desk-run-answer${failed ? ' error' : ''}`}>
          <b>{failed ? '✕' : '✓'}</b><span>{failed ? 'The job stopped before it finished.' : text}{failed && <small>{text.replace(/^Error:\s*/, '')}</small>}</span>
        </div>
      )}
      {summary && <RunSummary summary={summary} />}
      {trace.length > 0 && !busy && (
        <div className="desk-trace-link" role="button" tabIndex={0} onClick={onTrace}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTrace(); } }}>
          <span className="desk-trace-what"><span className="desk-trace-title">See how the Dispatch Agent did this</span><span className="desk-trace-sub">{traceSub(trace)}</span></span><span className="desk-trace-cta">View details</span>
        </div>
      )}
      {plan && (
        <div className="desk-stats">
          <div><b>{items.filter((i) => i.action === 'update').length} reused</b>existing tickets</div>
          <div><b>{items.filter((i) => i.action === 'skip').length} skipped</b>already covered</div>
          <div><b>{conflicts}</b>conflicts</div>
        </div>
      )}
      {away && busy && <button type="button" className="desk-run-jump" onClick={() => { follow.current = true; setAway(false); toLatest(); }}><Icon name="chevron" size={13} />Latest step</button>}
    </div>
  );
}
// Two more jobs for the signed-in person's role, under the job box: a click puts the job in the box, Run starts it.
// They are the role's jobs other than the one in the box (after an own job is typed: the role's two suggestions).
function JobIdeas({ role, job, disabled, onPick }) {
  const others = JOBS[role].filter((j) => j.text !== job.trim());
  return (
    <div className="desk-job-ideas">
      <div className="desk-guide-label">Or try</div>
      <div className="desk-suggest">{(others.length === JOBS[role].length ? others.slice(1) : others).map((j) => (
        <button key={j.label} type="button" disabled={disabled} className={`need-${j.need}`} onClick={() => onPick(j.text)}
          title={`${j.text}${j.need === 'read' ? '' : '\nEach change asks you first.'}`}>
          <span className="desk-need" aria-hidden="true"><Icon name={NEED_ICON[j.need]} size={13} /></span>{j.label}</button>
      ))}</div>
    </div>
  );
}
export function RoleLine({ user }) {
  const role = user.roles[0];
  return (
    <div className={`desk-role ${role.toLowerCase()}`}>
      <span className="desk-avatar" style={{ background: user.color }}>{user.initials}</span>
      <span><b>{user.name}</b> · {ROLE_NAME[role]}</span><small>{ROLE_TEXT[role]}</small>
    </div>
  );
}
// What Desk Assistant may do for each role, in the welcome card.
const WELCOME_ROLE = {
  Engineer: ['Works your tickets', 'Starts, resolves and takes tickets; each change asks you first. Assigning others is the Team lead\'s'],
  Lead: ['Asks before every change', 'You approve each step before it runs'],
  Manager: ['Changes views, not data', 'Filters, highlights and scrolls; ticket changes are the team\'s'],
};
// The header's status tiles: the assistant's route (a button: it opens the route's details), its tools, and what the signed-in
// person's role allows. Numbers ease to their new value.
export function HeadStatus({ auto, user, tools }) {
  const live = useCountUp(tools.browser), all = useCountUp(tools.total), mine = useCountUp(tools.mine), job = useCountUp(tools.job), mcp = useCountUp(tools.mcp);
  const [open, setOpen] = useState(false);
  const [, setTick] = useState(0);
  const box = useRef(null);
  // The route's state can change without a click (the server goes away), and the panel's times move on: look again every 5 s.
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 5000); return () => clearInterval(t); }, []);
  useEffect(() => { setOpen(false); }, [auto]);
  // The details panel closes like the account menu: a click or focus outside it, or Escape (focus goes back to the tile).
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('.desk-hs-btn')?.focus(); } };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('focusin', away);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('focusin', away); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const pct = (n) => `${tools.total ? Math.round((n / tools.total) * 1000) / 10 : 0}%`;
  const r = routeState();
  const ok = auto ? r.mcp.connected : r.webmcp.native;
  // Without WebMCP in the browser, the tools run on the page's stand-in: the Desk Assistant works as usual, so it is not a problem.
  const state = auto ? (ok ? 'Connected' : 'Not connected') : (ok ? 'Connected' : 'Ready · in this page');
  const both = 'WebMCP tools live in this browser, for the Desk Assistant and WebMCP browser extensions. MCP server tools serve '
    + 'external MCP clients and the Dispatch Agent. Both reach the same 259 control tools, with the same checks: role, field policy, approval, audit.';
  const details = auto ? {
    title: 'MCP server',
    rows: [
      ['Endpoint', <code key="e">{r.mcp.endpoint}</code>],
      ['Last connected', ago(r.mcp.since)],
      ['Last tool call', ago(r.mcp.lastCall)],
      [`Tools for ${user.name}`, `${tools.mcp}: the server lists only what ${user.name}'s role may call`],
      ['Dispatch Agent uses', `${tools.job} of them, the read and change tools${mayUse('plan_updateTask', user.roles) ? ', plus propose_plan' : ''}`],
      ['Tool discovery', 'Not needed: the agent\'s tools fit in one AI request'],
    ],
  } : {
    title: 'WebMCP in this browser',
    rows: [
      ['Registered on', ok ? 'document.modelContext' : 'the page\'s stand-in: this browser has no WebMCP'],
      ['In the browser now', `${tools.browser}: ${Math.max(0, tools.browser - 3)} control tools, page_searchTools, desk_undoLastChange, desk_showPerson`],
      ['All tools', `${tools.total}, every tool of the page's 8 controls`],
      [`Tools for ${user.name}`, `${tools.mine}`],
      ['Tool discovery', `On: 50 at a time; page_searchTools finds the others, only ${user.name}'s`],
      ['Last tool call', ago(r.webmcp.lastCall)],
    ],
  };
  const route = (
    <li className={`desk-hs route${ok ? '' : auto ? ' off' : ' local'}`}>
      <button type="button" className="desk-hs-btn" aria-haspopup="dialog" aria-expanded={open} aria-controls="desk-hs-pop" onClick={() => setOpen((o) => !o)}>
        <span className="desk-hs-icon"><Icon name={auto ? 'arrow' : 'globe'} /></span>
        <span><b>{auto ? 'MCP server' : 'WebMCP'}<i className="desk-hs-dot" /></b><small>{auto ? `${state} · /mcp` : ok ? 'Connected · this browser' : state}</small></span>
        <span className="desk-hs-caret"><Icon name="chevron" size={14} /></span>
      </button>
    </li>
  );
  return (
    <div className="desk-hs-wrap" ref={box}>
      {auto ? (
        <ul className="desk-hstatus" aria-label="Dispatch Agent status">
          {route}
          <li className="desk-hs" title={`The Dispatch Agent acts as ${user.name}: it may do what ${user.name}'s role allows, and nothing more.`}>
            <span className="desk-hs-icon role"><Icon name="shield" /></span><span><b>{user.name}</b><small>{user.label}</small></span></li>
          <li className="desk-hs desk-hs-job" title={`The MCP server lists ${tools.mcp} tools for ${user.name}. A Dispatch Agent job takes the ${tools.job} read and change tools; view tools and exports stay with the person.`}>
            <b className="desk-hs-num">{job}</b><span><b>tools available</b><small>of {mcp} on the server</small></span></li>
        </ul>
      ) : (
        <ul className="desk-hstatus" aria-label="Desk Assistant status">
          {route}
          <li className="desk-hs desk-hs-tools" title={`All ${tools.total} tools of this page's 8 controls are on. The browser holds ${tools.browser} at a time: 50 control tools, page_searchTools, which finds the others when the AI needs one, and the page's undo and show-person tools.`}>
            <b className="desk-hs-num">{live}</b><span><b>live now</b><small>of {all} tools</small></span>
            <span className="desk-hs-meter" aria-hidden="true"><i className="mine" style={{ width: pct(tools.mine) }} /><i className="live" style={{ width: pct(tools.browser) }} /></span></li>
          <li className="desk-hs" title={`${user.name}'s role (${user.label}) may use ${tools.mine} of the ${tools.total} tools. A search finds only those, and the page refuses the others.`}>
            <span className="desk-hs-icon role"><Icon name="shield" /></span><span><b>{`${mine} for ${user.name}`}</b><small>{user.label}</small></span></li>
        </ul>
      )}
      {open && (
        <div className="desk-hs-pop" id="desk-hs-pop" role="dialog" aria-label={details.title}>
          <div className="desk-hs-pop-head"><b>{details.title}</b><span className={`desk-hs-pill${ok ? '' : ' off'}`}><i />{state}</span></div>
          <dl>{details.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <p>{both}</p>
        </div>
      )}
    </div>
  );
}
export function Welcome({ user, tools }) {
  return (
    <div className="desk-welcome">
      <div className="desk-welcome-orb"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" aria-hidden="true"><path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" /></svg></div>
      <h4>Hi {user.name}, ask me about this desk</h4>
      <p>I see the same live data you do, through {tools ? `the ${tools} AI tools your role may use here` : "this page's AI tools"}, and nothing more.</p>
      <ul>
        <li><span><Icon name="eye" /></span><div><b>Reads the live page</b><small>Grid, charts, Kanban, Gantt and Scheduler</small></div></li>
        <li><span><Icon name="shield" /></span><div><b>{WELCOME_ROLE[user.roles[0]][0]}</b><small>{WELCOME_ROLE[user.roles[0]][1]}</small></div></li>
        <li><span><Icon name="lock" /></span><div><b>Private data stays masked</b><small>Reporter phone numbers never reach the AI</small></div></li>
      </ul>
    </div>
  );
}
/** Under the chat: the suggested questions and the Ask box. */
export function Composer({ onAsk, onDispatch, guide, live, wait }) {
  const [text, setText] = useState('');
  const busy = !!live;
  const send = (t) => { if (busy || !t.trim()) return; onAsk(t); setText(''); };
  return (
    <div className="desk-composer">
      {busy ? (
        <div className="desk-working" aria-live="polite">
          <div className="desk-guide-label"><span className="desk-spin" />Desk Assistant is working · {wait > 0 ? `AI service busy, trying again in ${wait} s` : live.length ? `step ${live.length}` : 'reading your question'}</div>
          <div className="desk-live-steps">{live.slice(-4).map((s, i) => (
            <span key={`${s.name}-${i}`} className={s.status === 'running' ? 'run' : s.status === 'error' ? 'bad' : 'ok'}>
              {s.status === 'running' ? '…' : s.status === 'error' ? '✕' : '✓'} {control(s.name)} · {verb(s.name)}
            </span>
          ))}</div>
        </div>
      ) : (
        <>
          <div className="desk-guide-label">{guide.label}</div>
          <div className="desk-suggest" key={guide.label}>{guide.items.map((s) => (
            <button key={s.text} type="button" title={s.shows} className={`${s.action ? 'desk-go' : ''} need-${s.need ?? 'read'}`}
              onClick={() => (s.action === 'dispatch' ? onDispatch() : send(s.text))}>
              <span className="desk-need" aria-hidden="true"><Icon name={s.action ? 'arrow' : NEED_ICON[s.need] ?? 'eye'} size={13} /></span>{s.text}</button>
          ))}</div>
        </>
      )}
      <label className="desk-input">
        <span className="desk-sr">Ask Desk Assistant</span>
        <input placeholder={busy ? 'Working on your last question…' : 'Ask the Desk Assistant…'} value={text} disabled={busy}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') send(text); }} />
        <button type="button" disabled={busy || !text.trim()} onClick={() => send(text)}>Ask</button>
      </label>
    </div>
  );
}
