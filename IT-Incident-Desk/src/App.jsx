import { useEffect, useMemo, useRef, useState } from 'react';
import {
  GridComponent, ColumnsDirective, ColumnDirective, Inject as GridInject, Filter, Sort, Selection, Group, Search, Reorder, Resize, ColumnChooser, ExcelExport, PdfExport, Edit,
} from '@syncfusion/ej2-react-grids';
import { KanbanComponent, ColumnsDirective as LanesDirective, ColumnDirective as LaneDirective } from '@syncfusion/ej2-react-kanban';
import {
  ChartComponent, SeriesCollectionDirective, SeriesDirective, Inject as ChartInject, BarSeries, Category, Selection as ChartSelection, StripLine, ChartAnnotation, AccumulationChartComponent, AccumulationSeriesCollectionDirective, AccumulationSeriesDirective, PieSeries, AccumulationSelection,
} from '@syncfusion/ej2-react-charts';
import {
  GanttComponent, ColumnsDirective as GanttColumns, ColumnDirective as GanttColumn, Inject as GanttInject, Edit as GanttEdit, Selection as GanttSelection, Filter as GanttFilter, Sort as GanttSort,
} from '@syncfusion/ej2-react-gantt';
import {
  ScheduleComponent, ViewsDirective, ViewDirective, ResourcesDirective, ResourceDirective, Inject as ScheduleInject, TimelineViews,
} from '@syncfusion/ej2-react-schedule';
import { AIAssistViewComponent } from '@syncfusion/ej2-react-interactive-chat';
import { DialogComponent } from '@syncfusion/ej2-react-popups';
import { useWebMcp } from '@syncfusion/ej2-react-webmcp';
import { Query, Predicate } from '@syncfusion/ej2-data';
import { USERS, ROLE_NAME, LANES, ENGINEERS, roster, clock, openTicketsText, healthOf, ON_CALL, SLA_HISTORY, TODAY } from './data/data.js';
import { slaOf, slaSummary, onCallAt, compliance, stampResolved } from './data/sla.js';
import {
  setUser, currentUser, ui, ownViewOf, approvedPlan, connectBridge, deskAssistantTools, dispatchAgentTools, baseName, toolStats, mayUse,
} from './webmcp/webmcp.js';
import { runAgent, loadConfig } from './ai/agent.js';
import { followed, settle } from './components/followScroll.js';
import { suggestions, controlOf } from './ai/suggest.js';
import { esc, formatAnswer } from './ai/format.js';
import { saveState, saveAudit, resetAll, keepWork, setKeepWork } from './data/store.js';
import { checkPlan } from './ai/plancheck.js';
import { DATA, slaNow, countHealth, AUDIT, HISTORY, TRACES } from './data/state.js';
import { readBoardFrom, MCP } from './webmcp/controls.js';
import { PROPOSE_PLAN, DAY, jobFor, DESK_ASSISTANT_SYSTEM, ROLE_NOTE, DISPATCH_AGENT_SYSTEM, AGENT_ROLE } from './ai/prompts.js';
import { TINTS, Icon, Avatar } from './components/Icon.jsx';
import { ROLE_TEXT, JobBox, RunFeed, RoleLine, HeadStatus, Welcome, Composer } from './components/Assistant.jsx';
import { Hero, SlaPanel, Segments, Owners, Week, GradientDefs, Kpi } from './components/Dashboard.jsx';
import { timeOf } from './components/text.js';
import { AuditBody, ApprovalBody, TraceBody } from './components/Dialogs.jsx';
import { PersonBar } from './components/PersonBar.jsx';
import { Head } from './components/SectionHead.jsx';
import { traced, traceHtml, control, verb, summarize } from './ai/trace.js';

// The grid features the Grid's AI tools use: grouping (no drop area, so the grid looks the same until grouped), search,
// column reorder, resize and chooser, and export. The SLA watch is computed from the tickets, so only the service catalog edits.
const GRID_FEATURES = { allowGrouping: true, groupSettings: { showDropArea: false }, allowReordering: true, allowResizing: true,
  showColumnChooser: true, allowExcelExport: true, allowPdfExport: true };
const GRID_MODULES = [Filter, Sort, Selection, Group, Search, Reorder, Resize, ColumnChooser, ExcelExport, PdfExport];
// The card dialog's fields: people edit them, and the Kanban WebMCP tools accept them.
const KANBAN_DIALOG = { fields: [
  { key: 'Id', text: 'Ticket', type: 'TextBox' }, { key: 'Title', text: 'Title', type: 'TextBox' },
  { key: 'Service', text: 'Service', type: 'TextBox' }, { key: 'Status', text: 'Status', type: 'DropDown' },
  { key: 'Priority', text: 'Priority', type: 'TextBox' }, { key: 'Assignee', text: 'Assignee', type: 'TextBox' },
] };
const INC_MAX = Math.max(...DATA.incidents.map((f) => f.incidents));
const SPLIT = 250;
// The slot width is set from the card's width at run time (see the Gantt effect); these are the starting values.
// Every tier setting is stated in both views: the Gantt merges new settings into old ones, so a count left out
// would keep the other view's value (12-hour steps would turn into 12-day steps).
const TIMELINE_DAYS = { timelineUnitSize: 97, topTier: { unit: 'None', count: 1, format: '' }, bottomTier: { unit: 'Day', count: 1, format: 'EEE d' } };
const TIMELINE_WEEK = { timelineUnitSize: 80, topTier: { unit: 'Day', count: 1, format: 'EEE d' }, bottomTier: { unit: 'Hour', count: 12, format: 'a' } };
const NARROW = 600; // below this card width the task column shrinks and the timeline scrolls sideways
const splitFor = (width) => (width && width < NARROW ? 140 : SPLIT);
const roleNote = (u) => `The person asking is ${u.name}, ${ROLE_NOTE[u.roles[0]]}`;
// Put in the conversation where another person took over, so the model does not answer the new person with the old one's role.
const switchNote = (from, to) => `The person changed: messages from here are from ${to.name} (role ${ROLE_NAME[to.roles[0]]}), not ${from.name} (role ${ROLE_NAME[from.roles[0]]}). `
  + `Go by ${to.name}'s role. A change refused for ${from.name}'s role may be allowed now: try it again rather than repeat an earlier refusal.`;

export function App() {
  // The controls (declared first: the board counts below read the Gantt and Kanban as they are now).
  const grid = useRef(null), kanban = useRef(null), chart = useRef(null), donut = useRef(null);
  readBoardFrom(() => kanban.current?.kanbanData ?? DATA.cards); // what the engineer rule checks: the board as it is now
  const gantt = useRef(null), schedule = useRef(null), rosterGrid = useRef(null), assist = useRef(null), slaGrid = useRef(null);
  const [mode, setMode] = useState('assistant');
  const [userKey, setUserKey] = useState('alex');
  const [menu, setMenu] = useState(false);
  const [config, setConfig] = useState({});
  const [board, setBoard] = useState(() => boardCounts());
  const [approval, setApproval] = useState(null);
  const [traceView, setTraceView] = useState(null);
  const [keep, setKeep] = useState(keepWork);
  useEffect(() => {
    const open = (e) => { const m = e.target.closest?.('.desk-trace-link')?.className.match(/desk-trace-(\d+)/); if (m) setTraceView(TRACES[+m[1]]); };
    const key = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('.desk-trace-link')) { e.preventDefault(); open(e); } };
    document.addEventListener('click', open);
    document.addEventListener('keydown', key);
    // The AssistView drops tabindex from message markup: make each new trace link focusable once it is shown.
    const mo = new MutationObserver(() => document.querySelectorAll('.desk-trace-link:not([tabindex])').forEach((l) => { l.tabIndex = 0; l.setAttribute('role', 'button'); }));
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { document.removeEventListener('click', open); document.removeEventListener('keydown', key); mo.disconnect(); };
  }, []);
  // The account menu closes like any menu: a click or focus outside it, or Escape (focus goes back to the avatar).
  const account = useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    const away = (e) => { if (!account.current?.contains(e.target)) setMenu(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setMenu(false); account.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('focusin', away);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('focusin', away); document.removeEventListener('keydown', onKey); };
  }, [menu]);
  // The narrow-screen "Ask Desk Assistant ↓" button hides while the assistant is already on screen.
  const [sideInView, setSideInView] = useState(false);
  useEffect(() => {
    const side = document.querySelector('.desk-side');
    if (!side) return undefined;
    const io = new IntersectionObserver(([e]) => setSideInView(e.isIntersecting), { threshold: 0.2 });
    io.observe(side);
    return () => io.disconnect();
  }, []);
  const [steps, setSteps] = useState([]);
  const [started, setStarted] = useState(false);          // Desk Assistant: hides the welcome card once the first question is asked
  const [askWait, setAskWait] = useState(0); // seconds until a busy AI service is tried again
  const [live, setLive] = useState(null);                 // Desk Assistant: the tool calls of the turn in progress
  const [auditOpen, setAuditOpen] = useState(false);
  const [toolCount, setToolCount] = useState({ total: 0, mine: 0, browser: 0, mcp: 0, job: 0 });
  const [summary, setSummary] = useState(null);           // Dispatch Agent: what the run changed and what it did not
  const [autoTrace, setAutoTrace] = useState([]);
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoText, setAutoText] = useState('');
  const [autoWait, setAutoWait] = useState(0); // seconds until a busy AI service is tried again
  const [job, setJob] = useState(() => jobFor(USERS.alex));
  const [jobOpen, setJobOpen] = useState(true); // the job box folds to two lines once a job runs, so the steps get the room
  const [runAt, setRunAt] = useState(null);       // when the last job started and ended
  const [plan, setPlan] = useState(null);
  const [gridFilter, setGridFilter] = useState('');
  const [chartPicked, setChartPicked] = useState(false);
  const [slaFilter, setSlaFilter] = useState('');
  // "Show work for": one engineer's work across the page, or everyone's (''). The ref is what the controls' callbacks read.
  const [person, setPerson] = useState('');
  const personRef = useRef('');
  const [now, setNow] = useState(() => clock());
  const [sla, setSla] = useState(() => slaSummary(DATA.sla));
  const [ganttWidth, setGanttWidth] = useState(0);
  // Desk Assistant guide: what the user works in and what the Desk Assistant just did decide the suggested questions.
  const [focus, setFocus] = useState(null);
  const [lastTurn, setLastTurn] = useState({ controls: [], prompt: '', answer: '' });
  const [asked, setAsked] = useState(() => new Set());
  const [turns, setTurns] = useState(0);
  const ganttBox = useRef(null);
  useEffect(() => {
    // The tool counts in the header: what browser WebMCP holds now, every tool on the page, and what the person's role may use.
    const t = setInterval(() => setToolCount((c) => { const n = toolStats(); return ["total", "mine", "browser", "mcp", "job"].every((k) => n[k] === c[k]) ? c : n; }), 1000);
    return () => clearInterval(t);
  }, []);
  // The demo clock runs: every 30 s the SLA timers move on, so a ticket can slip from on track to at risk to breached.
  useEffect(() => {
    const t = setInterval(() => refreshSla(), 30000);
    return () => clearInterval(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The Gantt's days (or half-days) share the card's width exactly, so no extra days or scrollbar appear.
  useEffect(() => {
    const box = ganttBox.current;
    if (!box) return undefined;
    const ro = new ResizeObserver(([e]) => setGanttWidth(Math.floor(e.contentRect.width)));
    ro.observe(box);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    // Fit the Gantt to its card (days on Desk Assistant, half-days on Dispatch Agent), measured from what is really on screen:
    // the task column is pinned first, then the slot width is taken from the chart pane that is left, and the
    // Gantt is redrawn so the header, grid lines and bars all use the same width.
    if (!ganttWidth) return undefined;
    const timer = setTimeout(() => {
      const g = gantt.current;
      const el = document.getElementById('plan');
      if (!g || !el) return;
      const slots = mode === 'dispatch' ? 8 : 7;
      const split = `${splitFor(ganttWidth)}px`;
      // Fit, redraw, then check against the pane actually on screen; refit if a late layout changed it.
      const fit = (tries) => {
        g.setSplitterPosition(split, 'position');
        const pane = el.querySelector('.e-gantt-chart-pane')?.clientWidth || (ganttWidth - splitFor(ganttWidth));
        const unit = ganttWidth < NARROW ? 64 : Math.max(40, Math.floor((pane - 2) / slots));
        if (g.timelineSettings.timelineUnitSize !== unit || tries === 2) { g.timelineSettings.timelineUnitSize = unit; g.refresh(); }
        setTimeout(() => {
          g.setSplitterPosition(split, 'position');
          g.scrollToDate?.(new Date(2026, 11, mode === 'dispatch' ? 14 : 11));
          const now = el.querySelector('.e-gantt-chart-pane')?.clientWidth ?? pane;
          if (tries > 0 && ganttWidth >= NARROW && Math.abs(Math.floor((now - 2) / slots) - g.timelineSettings.timelineUnitSize) > 1) fit(tries - 1);
        }, 120);
      };
      fit(2);
    }, 250);
    return () => clearTimeout(timer);
  }, [ganttWidth, mode]);
  const shownMode = useRef(mode);
  useEffect(() => {
    // On a mode switch only (never on first load, while WebMCP registers the controls):
    // redraw the Scheduler with the new mode's view (the Gantt is fitted and redrawn by the effect above).
    if (shownMode.current === mode) return undefined;
    shownMode.current = mode;
    const timer = setTimeout(() => schedule.current?.refresh(), 0);
    return () => clearTimeout(timer);
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  // "Show work for", applied to each control: the SLA watch gets the engineer's rows and the Scheduler the engineer's row,
  // through their own APIs. The Kanban's filter (its query) would also narrow the data its tools and the saved work read, so
  // the board keeps every card and hides the others as they render. The Gantt dims the other fix tasks: a filter on its
  // hidden Engineer column does not clear again, and hidden rows would misplace its dependency lines.
  // A mode switch redraws the Gantt and the Scheduler: the engineer is applied to them again.
  const shownFor = useRef('');
  // A grid query that keeps the rows whose field is one of the values (none, when there are no values).
  const oneOf = (field, values) => new Query().where(values.length
    ? values.map((v) => new Predicate(field, 'equal', v)).reduce((all, p) => all.or(p))
    : new Predicate(field, 'equal', '\u0000'));
  // The services an engineer's tickets are on: what the service catalog shows in their view.
  const ownServices = (p) => [...new Set((kanban.current?.kanbanData ?? DATA.cards).filter((c) => c.Assignee === p).map((c) => c.Service))];
  useEffect(() => {
    personRef.current = person;
    const was = shownFor.current;
    shownFor.current = person;
    if (!person && !was) return undefined;
    const timer = setTimeout(() => {
      if (person !== was) {
        // The service catalog and the availability grid filter with their own query, so their data stays whole for edits and saved work.
        // The services are read before the board refreshes: during its refresh the Kanban's data is briefly empty.
        if (grid.current) grid.current.query = person ? oneOf('Service', ownServices(person)) : new Query();
        if (rosterGrid.current) rosterGrid.current.query = person ? oneOf('Engineer', [person]) : new Query();
        if (slaGrid.current) slaGrid.current.dataSource = slaShown();
        kanban.current?.refresh();
      }
      document.querySelectorAll('#plan [data-engineer]').forEach((el) => el.classList.toggle('desk-dim', dimmed(el.dataset.engineer)));
      const sc = schedule.current, rows = person ? ENGINEERS.filter((e) => e.Id === person) : ENGINEERS;
      const ids = (list) => (list ?? []).map((e) => e.Id).join();
      if (sc?.resources?.[0] && ids(sc.resources[0].dataSource) !== ids(rows)) sc.resources[0].dataSource = rows;
    }, 300);
    return () => clearTimeout(timer);
  }, [person, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const assistantHistory = useRef([]);
  const lastAsker = useRef(null);  // the person whose message the model saw last
  const switchDue = useRef(null);  // a switch made while the Desk Assistant was answering: its divider waits for the answer
  const user = USERS[userKey];

  // The dashboard's numbers for a set of cards and fix tasks: the whole desk by default, or one engineer's (see `view` below).
  function boardCounts(cards = DATA.cards, only = '') {
    const lanes = LANES.map((l) => ({ ...l, n: cards.filter((c) => c.Status === l.keyField).length }));
    // Every number on the dashboard comes from the data, so it changes as the agents change the board.
    const open = cards.filter((c) => c.Status !== 'Resolved');
    const critical = open.filter((c) => c.Priority === 'Critical');
    const tasks = (gantt.current?.flatData?.map((r) => r.taskData) ?? DATA.tasks).filter((t) => !only || t.Engineer === only);
    // The fix week, day by day: each fix task on its day, and whether an engineer has it.
    const week = [14, 15, 16, 17].map((d) => ({ day: d, tasks: tasks.filter((t) => new Date(t.StartDate).getDate() === d).map((t) => ({ name: t.TaskName, engineer: t.Engineer, risk: t.Risk })) }));
    return { lanes, total: open.length, critical: critical.length, criticalUnassigned: critical.filter((c) => c.Assignee === 'Unassigned').length,
      criticalCards: critical.map((c) => ({ id: c.Id, who: c.Assignee, title: c.Title })), week,
      fresh: open.filter((c) => c.Status === 'New').length, progress: open.filter((c) => c.Status === 'InProgress').length,
      assigned: open.filter((c) => c.Status === 'Assigned').length, scheduled: tasks.filter((t) => t.Engineer).length, fixes: tasks.length };
  }
  // Keep the work: the board, the plan and the bookings as the controls hold them now.
  const persistTimer = useRef(0);
  const persist = () => {
    clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      const cards = kanban.current?.kanbanData ?? DATA.cards;
      const tasks = gantt.current?.flatData?.map((r) => r.taskData) ?? DATA.tasks;
      const events = schedule.current?.eventSettings.dataSource ?? DATA.events;
      saveState({ cards, tasks: tasks.map(({ TaskID, TaskName, StartDate, EndDate, Duration, Risk, Engineer, Ticket, Predecessor }) => ({ TaskID, TaskName, StartDate, EndDate, Duration, Risk, Engineer, Ticket, Predecessor })), events });
    }, 300);
  };
  const resetDemo = () => { resetAll(); window.location.reload(); };
  // Turning "Keep work after reload" on saves the work done so far at once, so the next reload has it.
  const toggleKeep = () => {
    const on = !keep;
    setKeepWork(on);
    setKeep(on);
    if (on) { persist(); saveAudit(HISTORY); }
  };
  // Another engineer's fix task is dimmed while "Show work for" picks one engineer: its name and its bar, both the page's own
  // templates (marked data-engineer). A class on the Gantt's own row elements can stop it from redrawing its rows.
  // A card the board shows: every card, or one engineer's.
  const cardShown = (card) => !personRef.current || card?.Assignee === personRef.current;
  const dimmed = (engineer) => !!personRef.current && (engineer || '') !== personRef.current;
  // The SLA watch's rows: every open ticket's, or one engineer's while "Show work for" picks them.
  const slaShown = () => (personRef.current ? DATA.sla.filter((r) => r.Owner === personRef.current) : DATA.sla);
  const refreshSla = () => {
    const t = clock();
    stampResolved(DATA.cards, t);
    if (kanban.current?.kanbanData && kanban.current.kanbanData !== DATA.cards) stampResolved(kanban.current.kanbanData, t);
    DATA.sla = slaNow(t);
    if (slaGrid.current) slaGrid.current.dataSource = slaShown();
    setNow(t);
    setSla(slaSummary(DATA.sla));
    syncServices(t);
  };
  // The catalog follows the board: each service's open tickets, and its health (which those tickets set).
  const syncServices = (now = clock()) => {
    let changed = false;
    for (const s of DATA.services) {
      const text = openTicketsText(DATA.cards, s.Service), h = healthOf(DATA.cards, s.Service, now);
      if (s.OpenTickets !== text || s.Health !== h) { s.OpenTickets = text; s.Health = h; changed = true; }
    }
    if (!changed) return;
    grid.current?.refresh();
    setHealth(countHealth());
  };
  const refreshBoard = () => { setBoard(boardCounts()); refreshSla(); persist(); };
  // One engineer's work, read from the controls as they are now: what the "Show work for" bar and desk_showPerson report.
  const workOf = (p) => {
    const open = (kanban.current?.kanbanData ?? DATA.cards).filter((c) => c.Assignee === p && c.Status !== 'Resolved');
    const timers = DATA.sla.filter((r) => r.Owner === p);
    const tasks = (gantt.current?.flatData?.map((r) => r.taskData) ?? DATA.tasks).filter((t) => t.Engineer === p);
    const events = (schedule.current?.eventSettings.dataSource ?? DATA.events).filter((e) => e.Engineer === p);
    return { person: p, open: open.map((c) => c.Id), inProgress: open.filter((c) => c.Status === 'InProgress').length,
      breached: timers.filter((r) => r.State === 'Breached').length, atRisk: timers.filter((r) => r.State === 'At risk').length,
      fixTasks: tasks.map((t) => t.TaskName), bookings: events.length, onCall: onCallAt(ON_CALL, clock()).now?.who === p };
  };
  // Told to the Desk Assistant each turn while one engineer's work is shown: some reads then return only their rows.
  const shownNote = () => (personRef.current ? `\nThe page shows only ${personRef.current}'s work now ("Show work for"): the SLA watch, service catalog and `
    + `availability reads return only ${personRef.current}'s rows; tickets_getCards and the other reads return everyone's. ${personRef.current === ownViewOf(currentUser()) ? 'This is the engineer\'s own view: it stays on them.' : 'For everyone\'s rows, call desk_showPerson with Everyone first.'}` : '');
  const refreshRoster = () => {
    persist();
    DATA.roster = roster(schedule.current?.eventSettings.dataSource ?? DATA.events);
    if (rosterGrid.current) rosterGrid.current.dataSource = DATA.roster;
  };

  // ---- WebMCP: each control registers while it is mounted (useWebMcp), on both routes ---------------------------
  useWebMcp(grid, MCP.services);
  useWebMcp(kanban, MCP.tickets);
  useWebMcp(chart, MCP.incidents);
  useWebMcp(donut, MCP.status);
  useWebMcp(gantt, MCP.plan);
  useWebMcp(schedule, MCP.schedule);
  useWebMcp(rosterGrid, MCP.roster);
  useWebMcp(slaGrid, MCP.sla);

  // ---- WebMCP: approval dialog and MCP relay ----------------------------------------------------------------------
  ui.approve = (request, who) => new Promise((resolve) => setApproval({ kind: 'call', request, who, resolve }));
  ui.showPerson = (p) => { personRef.current = p; setPerson(p); return p ? workOf(p) : null; };
  useEffect(() => { loadConfig().then(setConfig); connectBridge(); }, []);
  // Each person sees the view their role works in: an engineer only their own work (the bar stays on them), the manager and
  // the team lead everyone's, with the bar to look at one engineer.
  useEffect(() => { setUser(userKey); ui.showPerson(ownViewOf(USERS[userKey])); }, [userKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Desk Assistant: browser WebMCP tools, answered in the AI AssistView -------------------------------------------------
  const onPrompt = async (args) => {
    const started = performance.now();
    answering.current = true;
    try {
      // Desk Assistant has every tool; each data change opens the approval dialog first (Dispatch Agent asks once, for its whole plan).
      const trace = [];
      // Read again before each step: page_searchTools adds the tools it finds, and they are callable at the next step.
      const tools = () => traced(followed(deskAssistantTools(), 'Desk Assistant', (n) => `${control(n)} · ${verb(n)}`), trace);
      const me = currentUser();
      if (lastAsker.current && lastAsker.current !== me && assistantHistory.current.length) assistantHistory.current.push({ role: 'system', content: switchNote(lastAsker.current, me) });
      lastAsker.current = me;
      assistantHistory.current.push({ role: 'user', content: args.prompt });
      setLive([]);
      const { text, steps: done } = await runAgent({ system: `${DESK_ASSISTANT_SYSTEM}\n${roleNote(currentUser())}${shownNote()}`, history: assistantHistory.current, tools, onStep: (_s, all) => setLive([...all]), onWait: setAskWait });
      // The controls this answer was about: the ones it changed, or, for a pure question, the ones it read.
      const ok = done.filter((x) => x.status !== 'error');
      const changed = ok.filter((x) => !/^(get|search)/.test(baseName(x.name)));
      const touched = changed.length ? [...new Set(changed.map((x) => x.name.split('_')[0]))] : ok.slice(-1).map((x) => x.name.split('_')[0]); // a question: the control that gave the answer
      setLastTurn({ controls: touched, prompt: args.prompt, answer: text, who: currentUser().name, changed: changed.some((x) => /^(update|create|add|delete|manage|undo)/.test(baseName(x.name))) });
      setAsked((a) => new Set(a).add(args.prompt));
      setTurns((n) => n + 1);
      const chips = done.filter((s) => !/^(get|search)/.test(baseName(s.name)) || s.status === 'error')
        .map((s) => `<span class="desk-chip ${s.status === 'error' ? 'bad' : ''}">${s.status === 'error' ? '✕' : '✓'} ${esc(control(s.name))} · ${esc(verb(s.name))}${s.status === 'error' ? (/refused|reject|declin|denied|not approved/i.test(s.result ?? '') ? ' · not approved' : /permission|not authorize/i.test(s.result ?? '') ? ' · not allowed' : ' · failed') : ''}</span>`).join('');
      const secs = ((performance.now() - started) / 1000).toFixed(1);
      assist.current.addPromptResponse(`<div class="desk-answer">${formatAnswer(text)}</div><div class="desk-chips">${chips}<span class="desk-time">${secs} s</span></div>${traceHtml(trace)}`);
    } catch (error) {
      assist.current.addPromptResponse(`<div class="desk-answer bad">${esc(error.message)}</div>`);
    } finally {
      settle();
      setLive(null);
      refreshBoard(); refreshRoster();
      if (switchDue.current) { showSwitch(switchDue.current); switchDue.current = null; }
    }
  };
  // A line in the conversation where another person takes over: answers above it were for someone else.
  const showSwitch = (u) => {
    const a = assist.current;
    if (!a?.prompts?.length) return;
    a.prompts = [...a.prompts, { prompt: '', response: `<div class="desk-switch"><span class="desk-switch-text">Now asking as <span class="desk-switch-who">${esc(u.name)} · ${esc(ROLE_NAME[u.roles[0]])}</span></span></div>` }];
    // Scroll the conversation to the new line once the view has drawn it.
    setTimeout(() => { const v = a.element?.querySelector('.e-assist-thread-viewport'); if (v) v.scrollTop = v.scrollHeight; }, 60);
  };
  // The AI AssistView types each answer out word by word and takes no new question until it has finished (responseComplete).
  // A question asked meanwhile waits here and is sent then, instead of being lost.
  const answering = useRef(false);
  const queued = useRef('');
  const answered = () => { answering.current = false; const q = queued.current; queued.current = ''; if (q) assist.current?.executePrompt(q); };
  const ask = (text) => {
    const t = text.trim();
    if (!t || live) return;
    setStarted(true);
    if (answering.current) queued.current = t; else assist.current?.executePrompt(t);
  };
  // Another person signs in: the guide starts over with what their role can do (the conversation stays on screen).
  const switchUser = (k) => {
    setMenu(false);
    if (k === userKey) return;
    setUserKey(k);
    if (!autoBusy) { setJob(jobFor(USERS[k])); setJobOpen(true); } // the job box offers the new person's job
    if (live) switchDue.current = USERS[k]; else showSwitch(USERS[k]);
    setLastTurn({ controls: [], prompt: '', answer: '' });
    setTurns(0);
    setFocus(null);
  };

  // ---- Dispatch Agent: the page as an MCP client of its own /mcp, plus one plan approval -------------------------------
  const runDispatch = async () => {
    if (autoBusy || !job.trim()) return;
    setAutoBusy(true); setSteps([]); setAutoText(''); setAutoTrace([]); setSummary(null);
    setJobOpen(false); setRunAt({ start: Date.now(), end: 0 });
    const trace = [];
    let plannedSkips = [];
    let failedChecks = 0;
    let outcome = 'none';
    let stopped = false;
    try {
      const tools = traced(followed(await dispatchAgentTools(config), 'Dispatch Agent', (n) => `${control(n)} · ${verb(n)}`), trace);
      const propose = {
        ...PROPOSE_PLAN,
        call: (args) => new Promise((resolve) => {
          // The plan is checked against the page's data first; an unsound plan goes back to the model, not to the person.
          const { errors, checks } = checkPlan(args, { tasks: gantt.current?.flatData?.map((r) => r.taskData) ?? DATA.tasks, engineers: ENGINEERS,
            cards: kanban.current?.kanbanData ?? DATA.cards, events: schedule.current?.eventSettings.dataSource ?? DATA.events });
          if (errors.length) {
            failedChecks += 1;
            resolve(failedChecks >= 3
              ? { text: 'rejected — the plan failed the page checks three times; change nothing and report the problems', isError: true }
              : { text: `Plan check failed. Fix these and call propose_plan again:\n- ${errors.join('\n- ')}`, isError: true });
            return;
          }
          plannedSkips = (args.items ?? []).filter((i) => i.action === 'skip');
          setPlan(args);
          setApproval({
            kind: 'plan', plan: args, who: USERS[userKey], checks,
            resolve: (ok) => {
              if (ok) {
                const changes = (args.items ?? []).filter((i) => i.action !== 'skip').length;
                approvedPlan.active = true; approvedPlan.left = changes * 4 + 4; approvedPlan.title = args.summary ?? ''; approvedPlan.group = null;
                approvedPlan.tools = new Set(['updateTask', 'manageTaskDependencies', 'createEvent', 'updateEvent', 'updateCard', 'addCard']);
              }
              outcome = ok ? 'approved' : 'rejected';
              resolve({ text: ok ? 'approved — apply the plan now, exactly as proposed' : 'rejected — change nothing', isError: false });
            },
          });
        }),
      };
      const { text } = await runAgent({
        // propose_plan only for a role that may change the plan: the others' jobs read, or change tickets one approval at a time.
        system: `${DISPATCH_AGENT_SYSTEM}\n${AGENT_ROLE[USERS[userKey].roles[0]](USERS[userKey])}`, history: [{ role: 'user', content: job }],
        tools: mayUse('plan_updateTask', USERS[userKey].roles) ? [...tools, propose] : tools, maxTurns: 30,
        onStep: (_s, all) => setSteps([...all]), onWait: setAutoWait,
      });
      setAutoText(formatPlain(text));
    } catch (error) {
      stopped = true;
      setAutoText(`Error: ${error.message}`);
    } finally {
      approvedPlan.active = false; approvedPlan.left = 0;
      settle();
      setAutoBusy(false); setAutoWait(0); setRunAt((r) => (r ? { ...r, end: Date.now() } : r)); refreshBoard(); refreshRoster();
      setTimeout(() => { setAutoTrace([...trace]); setSummary(summarize(trace, plannedSkips, outcome, stopped)); }, 100);
    }
  };
  const answer = (ok) => { approval?.resolve(ok); setApproval(null); };

  // ---- Control templates and events ------------------------------------------------------------------------------
  const pill = (tone, text) => <span className={`desk-pill ${tone}`}>{text}</span>;
  const serviceTpl = (r) => <span className={`desk-svc h-${String(r.Health).toLowerCase()}`}><i>{svcMark(r.Service)}</i><b>{r.Service}</b></span>;
  const dueTpl = (r) => {
    const d = new Date(r.NextDue), days = Math.round((d - TODAY) / 864e5);
    return <span className={`desk-due ${days <= 5 ? 'soon' : days <= 7 ? 'week' : ''}`}>{d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}{days <= 7 && <small>{DAY[d.getDay()]}</small>}</span>;
  };
  const reporterTpl = (r) => <span className="desk-who"><i style={{ background: tint(r.ReportedBy) }}>{initials(r.ReportedBy)}</i>{r.ReportedBy}</span>;
  const healthTpl = (r) => <span className={`desk-pill dot ${r.Health === 'Degraded' ? 'red' : r.Health === 'Watch' ? 'amber' : 'green'}`}>{r.Health}</span>;
  const incidentsTpl = (r) => (
    <span className={`desk-inc ${r.Incidents30d >= 4 ? 'hot' : ''}`}><b>{r.Incidents30d}</b><i><i style={{ width: `${Math.min(1, r.Incidents30d / INC_MAX) * 100}%` }} /></i></span>
  );
  const cardTpl = (c) => (
    <div className={`desk-card pr-${String(c.Priority).toLowerCase()}`}>
      <div className="desk-card-top"><b>{c.Id}</b>{c.Priority !== 'Normal' && <em className={`desk-pri ${c.Priority === 'Critical' ? 'crit' : 'high'}`}>{c.Priority}</em>}
        {c.Assignee && c.Assignee !== 'Unassigned' ? <Avatar name={c.Assignee} /> : <span className="desk-avatar none" title="Unassigned">?</span>}</div>
      <span>{c.Title}</span>
      {(() => {
        if (c.Status === 'Resolved') return null;
        const s = slaOf(c, clock());
        if (s.state === 'Breached') return <span className="desk-card-sla bad"><Icon name="clock" size={11} />SLA breached</span>;
        if (s.state === 'At risk') return <span className="desk-card-sla warn"><Icon name="clock" size={11} />SLA due {timeOf(s.due)}</span>;
        return null;
      })()}
    </div>
  );
  const laneTpl = (l) => {
    const lane = LANES.find((x) => x.keyField === l.keyField);
    const n = DATA.cards.filter((c) => c.Status === l.keyField && cardShown(c)).length;
    return <span className="desk-lane" style={{ '--lane': lane?.color }}><s />{l.headerText} <i>{n}</i></span>;
  };
  const resourceTpl = (p) => {
    const e = p.resourceData ?? {};
    return <div className="desk-res"><Avatar name={e.Id} /><span><b>{e.Id}</b><small>{e.Skill}</small></span></div>;
  };
  const taskTpl = (p) => {
    const t = p.taskData ?? p;
    const s = new Date(t.StartDate);
    const label = t.Engineer ? `${DAY[s.getDay()]} ${s.getHours() < 12 ? 'AM' : 'PM'} · ${t.Engineer}${t.Ticket ? ` · ${t.Ticket}` : ''}` : `Fix due ${DAY[s.getDay()]}`;
    return <div className={`desk-bar ${t.Engineer ? 'planned' : t.Risk ? 'amber' : 'blue'}${dimmed(t.Engineer) ? ' desk-dim' : ''}`} data-engineer={t.Engineer || ''} title={label}>{label}</div>;
  };
  const taskNameTpl = (p) => {
    const t = p.taskData ?? p;
    return <span className={`desk-task-name${dimmed(t.Engineer) ? ' desk-dim' : ''}`} data-engineer={t.Engineer || ''}>{t.TaskName}</span>;
  };
  const eventRendered = (args) => {
    const kind = args.data.Kind ?? 'planned';
    args.element.classList.add(`desk-ev-${kind}`);
  };
  const slaTicketTpl = (r) => (
    <span className="desk-sla-id"><b>{r.Ticket}</b><em className={`desk-pri ${r.Priority === 'Critical' ? 'crit' : r.Priority === 'High' ? 'high' : 'norm'}`}>{r.Priority}</em></span>
  );
  const ownerTpl = (r) => (r.Owner === 'Unassigned'
    ? <span className="desk-who none"><i>?</i>No owner</span>
    : <span className="desk-who"><Avatar name={r.Owner} />{r.Owner}</span>);
  const slaStateTpl = (r) => (
    <div className={`desk-clock s-${r.State.replace(' ', '-').toLowerCase()}`}>
      <div className="desk-clock-top"><span className="desk-sla-pill">{r.State}</span><small>{r.Left}</small></div>
      <i><i style={{ width: `${Math.min(100, r.Used)}%` }} /></i>
    </div>
  );
  const impactTpl = (r) => <span className="desk-impact"><Icon name="people" size={12} />{userCount(r.Impact)}</span>;
  const nextTpl = (r) => <span className={`desk-next ${/^(Escalate|Chase)/.test(r.NextStep) ? 'esc' : /^Respond/.test(r.NextStep) ? 'resp' : ''}`}>{r.NextStep || 'Nothing to do yet'}</span>;
  const onSlaAction = (args) => {
    if (args.requestType !== 'filtering') return;
    const cols = slaGrid.current?.filterSettings.columns ?? [];
    setSlaFilter(cols.map((c) => (c.field === 'State' ? String(c.value).toLowerCase() : `${c.field} ${c.value}`)).join(', '));
  };
  const onGridAction = (args) => {
    if (args.requestType !== 'filtering') return;
    const cols = grid.current?.filterSettings.columns ?? [];
    const fields = [...new Set(cols.map((c) => c.field))];
    setGridFilter(!fields.length ? '' : fields.includes('NextDue') ? 'fix due in 7 days'
      : fields.includes('Incidents30d') ? 'repeat incidents this month' : `by ${fields.join(', ')}`);
  };

  const planRows = useMemo(() => (plan?.items ?? []).map((i) => {
    const card = DATA.cards.find((c) => c.Id === i.ticket);
    const tag = i.action === 'create' ? 'new' : card?.Status === 'InProgress' ? 'in progress' : card?.Priority === 'Critical' ? 'critical' : '';
    const eng = ENGINEERS.find((e) => e.Id === i.engineer);
    return { Service: i.service, Ticket: i.ticket ? `${i.ticket}${tag ? ` (${tag})` : ''}` : '—', Action: i.action, Why: i.why,
      Engineer: eng ? `${eng.Id} · ${eng.Skill.toLowerCase()}` : '—' };
  }), [plan]);
  const actionTpl = (r) => pill(r.Action === 'skip' ? 'grey' : r.Action === 'create' ? 'violet' : 'blue', r.Action[0].toUpperCase() + r.Action.slice(1));
  const auto = mode === 'dispatch';
  const [health, setHealth] = useState(countHealth);
  const conflicts = steps.filter((s) => s.status === 'error' && /overlap|Conflict/i.test(s.result ?? '')).length;
  const dependency = (plan?.items ?? []).find((i) => i.dependsOn);
  const work = person ? workOf(person) : null;
  // What the dashboard shows: the whole desk, or, while "Show work for" picks an engineer (always, for a signed-in engineer),
  // that engineer's tickets, SLA timers, fix tasks and the services their tickets are on.
  const view = useMemo(() => {
    if (!person) return { board, sla, health, services: DATA.services, incidents: DATA.incidents };
    const cards = (kanban.current?.kanbanData ?? DATA.cards).filter((c) => c.Assignee === person);
    const names = new Set(cards.map((c) => c.Service));
    const services = DATA.services.filter((s) => names.has(s.Service));
    const count = (h) => services.filter((s) => s.Health === h).length;
    return { board: boardCounts(cards, person), sla: slaSummary(DATA.sla.filter((r) => r.Owner === person)),
      health: { Healthy: count('Healthy'), Watch: count('Watch'), Degraded: count('Degraded') }, services,
      incidents: DATA.incidents.filter((f) => names.has(f.service)) };
  }, [person, board, sla, health]); // eslint-disable-line react-hooks/exhaustive-deps

  // Each control is built once per real change, not on every render: during a Dispatch Agent run the page
  // re-renders after every step, and new settings objects would make the controls redraw (spinner flicker).
  // The chart stays on the page in every view (removing it would take its WebMCP tools away); an empty view shows a note over it.
  const incidentsChart = useMemo(() => (
    <ChartComponent ref={chart} id="incidents" height="176px" background="transparent" theme="Fluent2Dark" selectionMode="Point" isMultiSelect
      pointRender={(a) => { a.fill = a.point.y >= 4 ? 'url(#desk-g-amber)' : 'url(#desk-g-blue)'; }}
      selectionComplete={(a) => setChartPicked((a.selectedDataValues ?? []).length > 0)}
      primaryXAxis={{ valueType: 'Category', isInversed: true, majorGridLines: { width: 0 }, majorTickLines: { width: 0 }, lineStyle: { width: 0 },
        // Names are drawn as left-aligned annotations (below), so the axis labels are hidden
        labelStyle: { color: 'transparent', size: '1px' }, maximumLabelWidth: 1, labelPadding: 0,
        // The track behind each bar
        stripLines: view.incidents.map((_, i) => ({ start: i - 0.2, end: i + 0.2, color: '#19233B', zIndex: 'Behind', border: { width: 0 } })) }}
      primaryYAxis={{ visible: false, minimum: 0, maximum: INC_MAX, majorGridLines: { width: 0 } }}
      // One series, no legend: stated, since the Chart's default legend would need the Legend module
      legendSettings={{ visible: false }}
      chartArea={{ border: { width: 0 } }} margin={{ left: 110, right: 38, top: 0, bottom: 0 }}
      // Values in a column at the right edge
      annotations={view.incidents.flatMap((f) => [
        { content: `<div class="desk-inc-label">${esc(f.service)}</div>`, coordinateUnits: 'Point', region: 'Series', x: f.service, y: 0 },
        { content: `<div class="desk-inc-value">${f.incidents}</div>`, coordinateUnits: 'Point', region: 'Series', x: f.service, y: INC_MAX },
      ])}>
      <ChartInject services={[BarSeries, Category, ChartSelection, StripLine, ChartAnnotation]} />
      <SeriesCollectionDirective>
        <SeriesDirective dataSource={view.incidents} xName="service" yName="incidents" name="Incidents (30 days)" type="Bar" pointColorMapping="color"
          columnWidth={0.4} cornerRadius={{ topLeft: 7, topRight: 7, bottomLeft: 7, bottomRight: 7 }} />
      </SeriesCollectionDirective>
    </ChartComponent>
  ), [view.incidents]); // eslint-disable-line react-hooks/exhaustive-deps
  const donutChart = useMemo(() => (
    <AccumulationChartComponent ref={donut} id="status" width="130px" height="130px" background="transparent" theme="Fluent2Dark"
      legendSettings={{ visible: false }} enableAnimation={false} selectionMode="Point" isMultiSelect
    >
      <ChartInject services={[PieSeries, AccumulationSelection]} />
      <AccumulationSeriesCollectionDirective>
        <AccumulationSeriesDirective dataSource={view.board.lanes} xName="headerText" yName="n" innerRadius="65%" radius="100%" palettes={LANES.map((l) => l.color)} border={{ width: 2, color: '#121A2E' }} />
      </AccumulationSeriesCollectionDirective>
    </AccumulationChartComponent>
  ), [view.board]); // eslint-disable-line react-hooks/exhaustive-deps
  const servicesGrid = useMemo(() => (
    <GridComponent ref={grid} id="services" dataSource={DATA.services} height={196} rowHeight={38} allowFiltering allowSorting gridLines="None"
      filterSettings={{ type: 'Menu' }} selectionSettings={{ type: 'Multiple' }} actionComplete={onGridAction} className="desk-grid"
      {...GRID_FEATURES} editSettings={{ allowEditing: true, allowAdding: true, allowDeleting: true, allowEditOnDblClick: false }}>
      <ColumnsDirective>
        <ColumnDirective field="Service" headerText="Service" isPrimaryKey width="165" template={serviceTpl} />
        <ColumnDirective field="LastChange" headerText="Last change" type="date" format="MMM d" width="110" customAttributes={{ class: 'desk-muted' }} />
        <ColumnDirective field="NextDue" headerText="Due" type="date" format="MMM d" width="100" template={dueTpl} />
        <ColumnDirective field="Health" headerText="Health" width="110" template={healthTpl} />
        <ColumnDirective field="Incidents30d" headerText="Incidents (30 d)" type="number" width="120" template={incidentsTpl} />
        <ColumnDirective field="OpenTickets" headerText="Open tickets" width="140" />
        <ColumnDirective field="ReportedBy" headerText="Reported by" width="130" template={reporterTpl} />
        <ColumnDirective field="ReporterPhone" headerText="Reporter phone" visible={false} />
      </ColumnsDirective>
      <GridInject services={[...GRID_MODULES, Edit]} />
    </GridComponent>
  ), []); // eslint-disable-line react-hooks/exhaustive-deps
  const kanbanBoard = useMemo(() => (
    <KanbanComponent ref={kanban} id="tickets" keyField="Status" dataSource={DATA.cards} height="auto" cssClass="desk-kanban"
      cardSettings={{ headerField: 'Id', contentField: 'Title', template: cardTpl, showHeader: false }} dialogSettings={KANBAN_DIALOG}
      cardRendered={(a) => a.element.classList.toggle('desk-off', !cardShown(a.data))}
      actionComplete={refreshBoard} dataBound={() => { setBoard(boardCounts()); refreshSla(); }}>
      <LanesDirective>{LANES.map((l) => <LaneDirective key={l.keyField} keyField={l.keyField} headerText={l.headerText} template={laneTpl} />)}</LanesDirective>
    </KanbanComponent>
  ), []); // eslint-disable-line react-hooks/exhaustive-deps
  const planGrid = useMemo(() => (
    <GridComponent id="planitems" dataSource={planRows} rowHeight={36} gridLines="None" className="desk-grid"
      emptyRecordTemplate={() => <span className="desk-muted">No plan yet. Give the Dispatch Agent the job on the right.</span>}>
      <ColumnsDirective>
        <ColumnDirective field="Service" headerText="Service" width="120" template={(r) => <b>{r.Service}</b>} />
        <ColumnDirective field="Ticket" headerText="Ticket" width="150" />
        <ColumnDirective field="Action" headerText="Plan action" width="110" template={actionTpl} />
        <ColumnDirective field="Why" headerText="Why" width="300" customAttributes={{ class: 'desk-why' }} clipMode="EllipsisWithTooltip" />
        <ColumnDirective field="Engineer" headerText="Engineer · skill" width="150" customAttributes={{ class: 'desk-muted' }} />
      </ColumnsDirective>
    </GridComponent>
  ), [planRows]); // eslint-disable-line react-hooks/exhaustive-deps
  const ganttChart = useMemo(() => (
    <GanttComponent ref={gantt} id="plan" dataSource={DATA.tasks} height={auto ? '262px' : '238px'} treeColumnIndex={0}
      taskFields={{ id: 'TaskID', name: 'TaskName', startDate: 'StartDate', endDate: 'EndDate', duration: 'Duration', dependency: 'Predecessor' }}
      editSettings={{ allowEditing: true, allowAdding: true, allowDeleting: true, allowTaskbarEditing: false }}
      editDialogFields={[
        { type: 'General', headerText: 'Task' },
        { type: 'Custom', headerText: 'Assignment', fields: ['Engineer', 'Ticket'] },
        { type: 'Dependency', headerText: 'Depends on' },
      ]}
      projectStartDate={auto ? new Date(2026, 11, 14) : new Date(2026, 11, 11)} projectEndDate={new Date(2026, 11, 17, 23, 59)}
      includeWeekend durationUnit="Hour" dayWorkingTime={[{ from: 0, to: 24 }]}
      timelineSettings={auto ? TIMELINE_WEEK : TIMELINE_DAYS}
      splitterSettings={{ position: `${SPLIT}px` }} rowHeight={36} taskbarHeight={22} taskbarTemplate={taskTpl}
      gridLines="Both" highlightWeekends={false} actionComplete={(a) => { if (/save|delete|add/i.test(a.requestType ?? '')) refreshBoard(); }}>
      <GanttColumns>
        <GanttColumn field="TaskName" headerText="Task" width={SPLIT} clipMode="EllipsisWithTooltip" template={taskNameTpl} />
        <GanttColumn field="TaskID" visible={false} />
        <GanttColumn field="Engineer" headerText="Engineer" visible={false} />
        <GanttColumn field="Ticket" headerText="Ticket" visible={false} />
      </GanttColumns>
      <GanttInject services={[GanttEdit, GanttSelection, GanttFilter, GanttSort]} />
    </GanttComponent>
  ), [auto]); // eslint-disable-line react-hooks/exhaustive-deps
  const scheduler = useMemo(() => (
    <ScheduleComponent ref={schedule} id="schedule" height="auto" cssClass="desk-schedule" showHeaderBar={false}
      selectedDate={new Date(2026, 11, 14)} currentView={auto ? 'TimelineWorkWeek' : 'TimelineDay'} workDays={[1, 2, 3, 4]} showWeekend={false}
      startHour="08:00" endHour="16:00" group={{ resources: ['Engineers'] }} resourceHeaderTemplate={resourceTpl} rowAutoHeight={false} showTimeIndicator={false}
      headerRows={auto ? [{ option: 'Date' }, { option: 'Hour' }] : [{ option: 'Hour' }]}
      timeScale={auto ? { interval: 240, slotCount: 1 } : { interval: 60, slotCount: 1 }}
      eventSettings={{ dataSource: DATA.events, enableMaxHeight: true, enableIndicator: false, template: (d) => <div className="desk-ev">{d.Subject}</div>, fields: { id: 'Id', subject: { name: 'Subject' }, startTime: { name: 'StartTime' }, endTime: { name: 'EndTime' }, location: { name: 'Engineer' } } }}
      eventRendered={eventRendered} actionComplete={refreshRoster} dataBound={() => { DATA.roster = roster(schedule.current?.eventSettings.dataSource ?? DATA.events); if (rosterGrid.current) rosterGrid.current.dataSource = DATA.roster; }}>
      <ResourcesDirective>
        <ResourceDirective field="Engineer" title="Engineer" name="Engineers" dataSource={ENGINEERS} textField="Text" idField="Id" />
      </ResourcesDirective>
      <ViewsDirective><ViewDirective option="TimelineDay" /><ViewDirective option="TimelineWorkWeek" /></ViewsDirective>
      <ScheduleInject services={[TimelineViews]} />
    </ScheduleComponent>
  ), [auto]); // eslint-disable-line react-hooks/exhaustive-deps
  const slaTable = useMemo(() => (
    <GridComponent ref={slaGrid} id="sla" dataSource={DATA.sla} height={268} rowHeight={44} allowFiltering allowSorting gridLines="None"
      filterSettings={{ type: 'Menu' }} actionComplete={onSlaAction} className="desk-grid desk-sla-grid" {...GRID_FEATURES}>
      <ColumnsDirective>
        <ColumnDirective field="Ticket" headerText="Ticket" isPrimaryKey width="90" template={slaTicketTpl} />
        <ColumnDirective field="Service" headerText="Service" width="150" clipMode="EllipsisWithTooltip" />
        <ColumnDirective field="Owner" headerText="Owner" width="114" template={ownerTpl} />
        <ColumnDirective field="State" headerText="SLA" width="184" template={slaStateTpl} />
        <ColumnDirective field="Impact" headerText="Users hit" type="number" width="80" template={impactTpl} />
        <ColumnDirective field="NextStep" headerText="Next step" width="182" template={nextTpl} clipMode="EllipsisWithTooltip" />
        <ColumnDirective field="Priority" headerText="Priority" visible={false} />
        <ColumnDirective field="Status" headerText="Status" visible={false} />
        <ColumnDirective field="MinutesLeft" headerText="Minutes left" type="number" visible={false} />
        <ColumnDirective field="Left" headerText="Time left" visible={false} />
        <ColumnDirective field="Target" headerText="Resolve target" visible={false} />
        <ColumnDirective field="DueBy" headerText="Due by" type="datetime" visible={false} />
      </ColumnsDirective>
      <GridInject services={GRID_MODULES} />
    </GridComponent>
  ), []); // eslint-disable-line react-hooks/exhaustive-deps
  const rosterTable = useMemo(() => (
    <GridComponent ref={rosterGrid} id="roster" dataSource={DATA.roster}>
      <ColumnsDirective>
        {['Engineer', 'Skill', 'OnCall', 'Mon', 'Tue', 'Wed', 'Thu'].map((f) => <ColumnDirective key={f} field={f} headerText={f} width="120" />)}
      </ColumnsDirective>
    </GridComponent>
  ), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`desk mode-${mode}`}>
      <GradientDefs />
      <header className="desk-head">
        <div className="desk-logo"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" /></svg></div>
        <div>
          <div className="desk-title">IT Incident Desk</div>
          <div className="desk-sub">{auto ? 'Fix plan · Mon 14 – Thu 17 Dec' : `Global service desk · Thu, Dec 10, 2026 · ${user.name}, ${user.role}`}</div>
        </div>
        <HeadStatus auto={auto} user={user} tools={toolCount} />
        <div className="desk-account" ref={account}>
          <button type="button" aria-label={`Account: ${user.name}`} aria-haspopup="menu" aria-expanded={menu} style={{ background: user.color }} onClick={() => setMenu((m) => !m)}>{user.initials}</button>
          {menu && (
            <div className="desk-menu" role="menu">
              <div className="desk-menu-label">Sign in as</div>
              {Object.entries(USERS).map(([k, u]) => (
                <button key={k} type="button" role="menuitemradio" aria-checked={k === userKey} onClick={() => switchUser(k)}>
                  <span style={{ background: u.color }}>{u.initials}</span><span className="desk-menu-who"><b>{u.name} · {u.label}</b><small>{ROLE_TEXT[u.roles[0]]}</small></span>
                </button>
              ))}
              <div className="desk-menu-sep" />
              <button type="button" role="menuitem" onClick={() => { setAuditOpen(true); setMenu(false); }}><span className="desk-menu-ico">≡</span>Audit log</button>
              <button type="button" role="menuitem" onClick={() => { if (window.confirm('Reset the board, plan, bookings and audit log to the starting data?')) resetDemo(); }}><span className="desk-menu-ico">↺</span>Reset demo data</button>
              <button type="button" role="menuitemcheckbox" aria-checked={keep} className="desk-menu-keep" onClick={toggleKeep}>
                <span className="desk-menu-ico">{keep ? '✓' : ''}</span>
                <span className="desk-menu-who"><b>Keep work after reload</b><small>{keep ? 'On: a reload keeps the board, plan and audit log' : 'Off: each reload starts from the starting data'}</small></span>
              </button>
            </div>
          )}
        </div>
      </header>

      <div className="desk-body">
        <main className="desk-main" onPointerDown={(e) => { const c = controlOf(e.target); if (c) setFocus(c); }}>
          <PersonBar person={person} me={user} work={work} onPick={ui.showPerson} locked={!!ownViewOf(user)} />
          {/* ---- The desk overview; kept mounted (parked) while the Dispatch Agent is shown ---- */}
          <div className={auto ? 'desk-parked' : 'desk-stack'}>
            <Hero user={user} board={view.board} health={view.health} services={view.services} sla={view.sla} now={now} onAsk={ask} busy={!!live} />
            <div className="desk-kpis">
              <Kpi icon="clock" label="SLA breaches" value={view.sla.breached} badge={`${view.sla.atRisk} at risk`} tone="rose"
                viz={<Segments parts={[{ n: view.sla.breached, color: '#F43F5E', label: 'breached' }, { n: view.sla.atRisk, color: '#F5B544', label: 'at risk' }, { n: view.sla.onTrack, color: '#22C55E', label: 'on track' }]} />}
                foot={person ? `${view.sla.onTrack} on track` : `${view.sla.onTrack} on track · ${(compliance(SLA_HISTORY) * 100).toFixed(1)}% met in 30 days`} />
              <Kpi icon="alert" label="Critical issues" value={view.board.critical} badge={`${view.board.criticalUnassigned} unassigned`} tone="red"
                viz={<Owners cards={view.board.criticalCards} />} foot={`${view.board.critical - view.board.criticalUnassigned} of ${view.board.critical} have an owner`} />
              <Kpi icon="ticket" label="Open tickets" value={view.board.total} badge={`${view.board.fresh} new`} tone="amber"
                viz={<Segments parts={view.board.lanes.filter((l) => l.keyField !== 'Resolved').map((l) => ({ n: l.n, color: l.color, label: (l.legend ?? l.headerText).toLowerCase() }))} />}
                foot={`${view.board.fresh} new · ${view.board.assigned} assigned · ${view.board.progress} in progress`} />
              <Kpi icon="calendar" label="Fixes due (7 days)" value={view.board.fixes} badge={`${view.services.filter((m) => m.NextDue <= new Date(2026, 11, 17, 23) && m.Incidents30d >= 4).length} repeat`} tone="green"
                viz={<Week days={view.board.week} />} foot={`${view.board.scheduled} of ${view.board.fixes} scheduled with an engineer`} />
            </div>
            <div className="desk-row">
              <section className="desk-card-box">
                <Head title="Incidents per service, last 30 days" tag="Chart" note={chartPicked ? 'Repeat incidents highlighted by Desk Assistant' : ''} />
                <div className="desk-chart-wrap">
                  {incidentsChart}
                  {!view.incidents.length && <p className="desk-empty">No incidents in the last 30 days on these services.</p>}
                </div>
              </section>
              <section className="desk-card-box">
                <Head title="Tickets by status" tag="Accumulation Chart" />
                <div className="desk-donut">
                  <div className="desk-ring">
                  {donutChart}
                  <div className="desk-ring-center"><b>{view.board.total}</b><span>open</span></div>
                  </div>
                  <div className="desk-legend">
                    {view.board.lanes.map((l) => (
                      <span key={l.keyField}><i style={{ background: l.color }} /><em>{l.legend ?? l.headerText}</em><b>{l.n}</b>
                        <u><s style={{ width: `${Math.round((l.n / Math.max(1, ...board.lanes.map((x) => x.n))) * 100)}%`, background: l.color }} /></u></span>
                    ))}
                  </div>
                </div>
              </section>
            </div>
            <div className="desk-h1"><h2>Service levels</h2><span>Which tickets are past or near their SLA, and who should act</span></div>
            <section className="desk-card-box desk-sla-box">
              <Head title="SLA watch" tag="Data Grid" noteTone="rose"
                note={slaFilter ? '' : work ? `${person}'s tickets · ${work.breached} breached · ${work.atRisk} at risk` : `${sla.breached} breached · ${sla.atRisk} at risk · most urgent first`}
                badge={slaFilter ? `Filtered by Desk Assistant: ${slaFilter}` : ''} />
              <SlaPanel now={now} />
              {slaTable}
            </section>
            <section className="desk-card-box">
              <Head title="Service catalog" tag="Data Grid" note={work ? `${person === ownViewOf(user) ? 'Your' : `${person}'s`} services · the ones ${person === ownViewOf(user) ? 'your' : 'their'} tickets are on` : ''}
                badge={gridFilter ? `Filtered by Desk Assistant: ${gridFilter}` : ''} />
              {servicesGrid}
            </section>

            <div className="desk-h1"><h2>Ticket workflow</h2><span>Status of the work, and when fix work happens</span></div>
            <section className="desk-card-box">
              <Head title="Tickets by stage" tag="Kanban" note={work ? (person === ownViewOf(user) ? `Your tickets · ${work.open.length} open` : `${person}'s tickets only · ${work.open.length} open`) : 'New → Assigned → In progress → Resolved'} />
              <div className="desk-kanban-wrap">{kanbanBoard}</div>
            </section>
          </div>

          {/* ---- Dispatch Agent board: the plan grid ---- */}
          {auto && (
            <section className="desk-card-box">
              <Head title="Tickets in this plan" tag="Data Grid" note="Existing work is reused first; nothing is duplicated" />
              {planGrid}
            </section>
          )}

          {/* ---- Shared: the Gantt and the Scheduler appear on both boards ---- */}
          <section className="desk-card-box">
            <Head title="Fix plan" tag="Gantt Chart" note={work ? (work.fixTasks.length ? `${person}'s fix tasks · the others dimmed` : `No fix task has ${person} as its engineer yet`) : board.scheduled ? `${board.scheduled} of ${board.fixes} fixes scheduled · violet = has an engineer` : 'Amber = repeat incidents · blue = routine'} noteTone="violet" />
            <div ref={ganttBox} className="desk-gantt-box">
            {ganttChart}
            </div>
            {auto && dependency && <div className="desk-foot">Dependency: {dependency.service} {dependency.job ?? 'job'} starts after {dependency.dependsOn} is done.</div>}
          </section>

          {!auto && <div className="desk-h1"><h2>Engineer scheduling</h2><span>Who is free to do it, without conflicts</span></div>}
          <section className="desk-card-box">
            <Head title={auto ? 'Engineer scheduling' : 'Engineer availability'} tag="Scheduler"
              note={work ? `${person}'s bookings only` : auto ? `Week timeline · same jobs as the plan above · ${conflicts} overlaps` : 'Mon 14 Dec · timeline view'} />
            {scheduler}
          </section>

          {/* Free hours per engineer, computed from the Scheduler: what agents read to find free slots. */}
          <div className="desk-parked">
            {rosterTable}
          </div>
        </main>

        <aside className="desk-side">
          {/* Which assistant you talk to, and the route it takes to the page's controls */}
          <div className="desk-mode" role="group" aria-label="Assistant">
            <button type="button" aria-pressed={!auto} onClick={() => setMode('assistant')}
              title="Chat with this page: it reads the live data and asks you before each change. It runs in your browser, over WebMCP.">
              <span className="desk-mode-icon"><Icon name="spark" /></span><span><b>Desk Assistant</b><small>Ask about this desk</small></span>
            </button>
            <button type="button" aria-pressed={auto} onClick={() => setMode('dispatch')}
              title="Hand it a whole job, like planning next week's fixes: it makes a plan, you approve it once, then it does the work. It connects over MCP, as any MCP client can.">
              <span className="desk-mode-icon"><Icon name="arrow" /></span><span><b>Dispatch Agent</b><small>Hand over a job</small></span>
            </button>
          </div>
          <div className={auto ? 'desk-hidden' : 'desk-pane'}>
            <RoleLine user={user} />
            <div className="desk-assist-wrap">
              <AIAssistViewComponent ref={assist} id="assistant" layout="Embedded" showHeader={false} colorScheme="dark" conversationStorage="Memory"
                height="100%" cssClass="desk-assist" promptRequest={onPrompt}
                responseComplete={answered} responseError={answered} stopRespondingClick={answered} />
              {!started && <Welcome user={user} tools={toolCount.mine} />}
            </div>
            <Composer onAsk={ask} onDispatch={() => setMode('dispatch')} live={live} wait={askWait}
              guide={suggestions({ focus, lastControls: lastTurn.controls, lastPrompt: lastTurn.prompt, lastAnswer: lastTurn.answer, gridFilter, slaFilter, chartPicked, asked, turns, role: user.roles[0], who: user.name, breached: sla.breached, open: board.total, changed: lastTurn.changed && lastTurn.who === user.name && !/undo|revert|revoke|roll ?back/i.test(lastTurn.prompt) })} />
          </div>
          <div className={auto ? 'desk-pane' : 'desk-hidden'}>
            <RoleLine user={user} />
            <JobBox user={user} job={job} onJob={setJob} open={jobOpen || (!autoBusy && !steps.length && !autoText)} busy={autoBusy}
              onEdit={() => setJobOpen(true)} onRun={runDispatch} />
            <RunFeed role={user.roles[0]} steps={steps} busy={autoBusy} wait={autoWait} text={autoText} summary={summary} trace={autoTrace} runAt={runAt}
              onTrace={() => setTraceView(autoTrace)} />
          </div>
        </aside>
      </div>

      {/* On narrow screens the assistant sits below the board: this button takes people to it, until it is on screen. */}
      {/* Always rendered (the dialogs beside it move their own elements, so it is hidden with a class, never unmounted). */}
      <button type="button" className={`desk-jump ${sideInView ? 'away' : ''}`} aria-hidden={sideInView} tabIndex={sideInView ? -1 : 0}
        onClick={() => document.querySelector('.desk-side')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
        {auto ? 'Dispatch Agent ↓' : 'Ask Desk Assistant ↓'}
      </button>

      <DialogComponent visible={!!approval} isModal width="540px" cssClass="desk-dialog" showCloseIcon={false} closeOnEscape={false} target="#root"
        animationSettings={{ effect: 'None' }}>
        {approval && <ApprovalBody approval={approval} onAnswer={answer} />}
      </DialogComponent>
      <DialogComponent visible={auditOpen} isModal width="760px" cssClass="desk-dialog" showCloseIcon closeOnEscape target="#root"
        overlayClick={() => setAuditOpen(false)} close={() => setAuditOpen(false)}>
        {auditOpen && <AuditBody keep={keep} onClose={() => setAuditOpen(false)} />}
      </DialogComponent>
      <DialogComponent visible={!!traceView} isModal width="720px" cssClass="desk-dialog" showCloseIcon closeOnEscape target="#root"
        overlayClick={() => setTraceView(null)} close={() => setTraceView(null)}>
        {traceView && <TraceBody trace={traceView} onClose={() => setTraceView(null)} />}
      </DialogComponent>
    </div>
  );
}

// Small helpers for people and services in the grid.
const initials = (name) => String(name).split(/[\s.]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
const tint = (name) => TINTS[[...String(name)].reduce((n, ch) => n + ch.charCodeAt(0), 0) % TINTS.length];
const svcMark = (name) => initials(String(name).replace(/API|Service/g, (w) => w[0] + w.slice(1).toLowerCase()));
const userCount = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));
let auditTimer = 0;
ui.audit = (event) => {
  AUDIT.push(event); HISTORY.push(event);
  clearTimeout(auditTimer); auditTimer = setTimeout(() => saveAudit(HISTORY), 200);
};
const formatPlain = (t) => String(t ?? '').replace(/\bInProgress\b/g, 'In progress').replace(/\*\*/g, '').trim();
