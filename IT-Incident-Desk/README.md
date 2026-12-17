# IT Incident Desk: Desk Assistant (WebMCP) + Dispatch Agent (MCP)

**[Live demo](https://webmcp-demos.syncfusion.com/)** · [WebMCP for React documentation](https://ej2.syncfusion.com/react/documentation/webmcp/overview)

A global IT service desk: services, incidents, tickets with service levels (SLAs), a fix plan and on-call engineers.
A React showcase built with six Syncfusion controls (Data Grid, Kanban, Chart and Accumulation Chart, Gantt, Scheduler)
and the AI AssistView. Each control registers itself with the `useWebMcp` hook from `@syncfusion/ej2-react-webmcp`,
so two kinds of agent can use them:

| Assistant | Route | What it does |
|---|---|---|
| **Desk Assistant** | Browser WebMCP (`document.modelContext`) | Answers in the AssistView, reads the controls and changes the view (filter, highlight, scroll). It can also change data, and each change opens an approval dialog first, one step at a time. |
| **Dispatch Agent** | MCP (`/mcp` on this server) | The page's own MCP client: it takes a whole job, reads the controls, proposes one plan, waits for one approval, then updates the Kanban, Gantt and Scheduler together. External MCP clients use the same `/mcp` tools; each change they make opens its own approval dialog. |

> **Preview:** Syncfusion WebMCP is in preview. Package APIs may change before the stable release.

The switch at the top of the chat panel picks the assistant; each half shows its name and what it is for.
The header shows the assistant's route (WebMCP in this browser, or the MCP server), its tools and what the signed-in person's role allows.
Click the route to see its details: connection status, endpoint, tool counts, tool discovery, and when it last connected and ran a tool.

**Every tool of every control is on: 261 in all** (each control's whole catalog, the ones a catalog leaves off by default too, and the page's two own tools: undo, and show one person's work).
The roles decide who may call which, from the catalogs themselves: a permission that no data-changing tool needs is a view permission.

| Person | May use | Tools |
|---|---|---|
| Alex, service desk manager | every tool that changes no data: read, select, filter, sort, group, search, columns, export | 200 |
| Jordan, support engineer | the same, plus updating tickets (their own, by the Kanban's `authorize` rule) | 201 |
| Morgan, team lead | everything, data changes included | 261 |

An AI model takes at most 128 tools in one request, so the page does not hand them all over at once:

- **Desk Assistant (browser WebMCP):** the package's deferred discovery (`WebMcp.Inject(DiscoveryWebMcp)`). Browser WebMCP shows 50 tools at a time
  plus `page_searchTools` and the page's two own tools (53, as a WebMCP browser extension lists them).
  `page_searchTools` finds the others by control and word ("selected", "group", "export") and returns only tools the person's role may
  use. Found tools are callable at the next step; the least recently used ones make room. The tool list the model gets also leaves out tools the role may not call.
  The 50 to start with are the first control's (the services grid), so the Desk Assistant's instructions name each control's main tools,
  and it searches by tool name, one word or control id: the search matches the query as written, so a phrase finds nothing.
  A search that finds nothing tells the model how to search again.
- **Dispatch Agent (MCP):** `tools/list` lists only the tools the user's role may call. A Dispatch Agent job works on data, not on the person's screen,
  so the page's own Dispatch Agent takes the read and change tools (58 for Alex, 59 for Jordan, 112 for Morgan), not the view tools or exports.
  The job box holds a job the signed-in person's role can run, with two more under it (a click puts one in the box):

  | Role | Jobs | What the agent may change |
  |---|---|---|
  | Team lead (Morgan) | weekly fix plan; repeat incidents only; review next week's plan | tickets, plan and schedule, after one plan approval (`propose_plan`) |
  | Engineer (Jordan) | start my tickets; take my next ticket; brief my shift | their own tickets and unassigned ones, each change asks first |
  | Manager (Alex) | SLA report; next week's cover; fixes with no ticket | nothing: it reads and answers |


The Service catalog and SLA watch grids turn on the features those tools use: grouping (no drop area), search, column reorder, resize and chooser,
and Excel, CSV and PDF export. Only the Service catalog edits (no double-click editing on the page); the SLA watch is computed from the tickets.
A tool whose feature a control has off says so, and the Desk Assistant tells the person.

On both routes, every call goes through the same checks: role permissions (above),
field policy (the reporter phone is `pii`, so it stays masked), approval and audit. Every answer has a **View details** button that opens **What the AI saw**: each tool call with the arguments sent, the data returned and its audit event.

What a person sees while the agents work:

- **The page opens on what needs attention:** a greeting that says how many tickets have breached their SLA, how many users they affect, which critical issues
  still need an owner and who is on call, with a ring showing the health of all 42 services.
- **Service health follows the tickets**, as a status page does: a service is Degraded while it has an open Critical ticket, Watch while it has an open
  High ticket or one past its SLA, and Healthy otherwise. Resolving its tickets heals it, so "close all the incidents" brings every service back to Healthy.
- **Every open ticket has an SLA clock.** Targets by priority (respond · fix): Critical 15 min · 4 h, High 1 h · 8 h, Normal 4 h · 3 days.
  The **SLA watch** grid lists the tickets most urgent first. For each it shows Breached, At risk (under a quarter of the time left, or no owner once the response time has passed) or On track,
  the time left or overdue, the users affected and the next step. For a breached ticket with no owner, the next step is to escalate it to the engineer on call.
  Above the grid: SLA met over the last 30 days, the average response and fix time against target for each priority, and who is on call now and next.
  The demo clock starts at 9:30 AM on Thu 10 Dec and runs in real time, so the timers count down while you watch. Kanban cards carry an **SLA breached** or **SLA due** tag.
- **Dashboard numbers come from the data.** The KPI cards and their pictures (SLA breaches, the critical tickets' owners, tickets by stage, the fix week day by day),
  the status donut and the catalog's open tickets change as the agents assign, schedule and resolve work.
- **Suggested questions show what they do:** an eye reads, sliders change the view, a pencil changes data. Each person is only offered what their role allows.
- **Who you are and what you may do** is shown above each assistant, as in a real incident team. Jordan, the support engineer, works their own tickets:
  starts and resolves them, and takes an unassigned one. Morgan, the team lead, assigns, plans the fix week and schedules. Alex, the service desk manager,
  oversees: reads and changes views. Every data change asks first. The engineer's limit is the Kanban registration's `authorize` rule (the package's
  business-rule hook, after the role check): a ticket must be theirs or unassigned, only its Status may change, and only they can be its new owner.
  Switching person mid-chat draws a line in the conversation, and the Desk Assistant follows the new person's role from there (it retries a change the earlier role was refused).
- **Any approved change can be undone.** Each approved change keeps a checkpoint of its control (Kanban, Gantt, Scheduler or Grid), taken just before it runs.
  The page adds one WebMCP tool of its own, `desk_undoLastChange`, registered next to the controls' tools: "undo", "revert" or "revoke" puts the latest
  change back as it was (a Dispatch Agent plan counts as one change). It follows the same rules: Morgan may undo any change and Jordan only their own ticket changes, the dialog lists what will be put back, and
  the audit log records it. Right after a change, **Undo the last change** is the first suggestion. Changes made before a reload cannot be undone.
- **Show work for: one engineer's work, or everyone's.** The bar above the board picks an engineer (Paige, Owen, Derek, Laura, Sam or Jordan): the ticket board,
  the SLA watch and the engineer schedule then show only theirs, the fix plan dims the other fix tasks, and a summary line gives their open tickets, SLA
  breaches, fix tasks, bookings and whether they are on call. The page's second tool of its own, `desk_showPerson`, sets the same bar, so "show only my
  tickets" works from the Desk Assistant. It changes the view, never data: every role may use it, it needs no approval, and the audit log records it.
  The board hides the other cards rather than filtering its data, so the Kanban tools and the saved work still see every ticket.
  **Each person starts in their own view:** Jordan, an engineer, sees only their own work and the bar stays on them; the tool refuses anyone
  else's for them. Alex and Morgan see everyone's work and can pick any engineer. In a one-engineer view every section follows: the greeting,
  KPI cards, service health and both charts, the SLA watch, the service catalog (the services their tickets are on), the ticket board,
  the fix plan and the schedule.
  The SLA history and the on-call panel stay desk-wide.
- **The Desk Assistant shows its progress** step by step while it works, and formats answers (lists, ticket ids, priorities).
- **The Dispatch Agent shows its run as it happens.** A status header stays on top: what it is doing now, the calls and changes so far,
  the time, and the job's phases for the role (team lead: Read, Approve, Apply, Report). Below it, every step is on a timeline
  (blue a read, violet a change, green the approval) with its control and time taken. The feed follows the newest step; scroll up
  to read and it stops following and offers **Latest step**. Once a job runs, the job box folds to two lines (**Edit** opens it).
- **A busy AI service is tried again.** When the AI service answers 429 (its rate limit), the server passes the wait it asks for to the page,
  and both assistants wait it out and try again, up to four times, with a countdown in their status line. A job that still cannot
  go on stops with a clear message, and its summary says what was changed before it stopped.
- **Approvals read in plain words** for every agent, including external MCP clients: the task, times, engineer and ticket, never JSON.
  A change to many tickets at once ("close all the incidents") is one dialog listing every ticket and its change, with a warning when breached tickets would be closed.
- **Dispatch Agent plans are checked by the page** before anyone is asked: services exist, engineers are free, jobs sit inside the shift, nothing overlaps,
  tickets are reused or created correctly. A plan that fails goes back to the model with the reasons. After a run, **Run summary** lists what changed and what was skipped.
- **Each reload starts from the starting data**, so every demo begins the same way. To keep the work instead, turn on **Keep work after reload** in the account menu:
  the board, the plan, the bookings and the **Audit log** are then kept in the browser. **Reset demo data** in the same menu starts again at any time.

## Get started

**Prerequisites:** Node.js 20 or later, and an API key for one of the AI providers below. The page and its tools also run
without a key: everything except the two assistants works, and an assistant question answers that no AI provider is configured.

```bash
npm install
cp .env.example .env    # then fill in one AI provider (Windows PowerShell: Copy-Item .env.example .env)
npm start               # builds with Vite, then serves http://localhost:4410
```

Open http://localhost:4410 and keep the page in view while an agent works (see *Troubleshooting*).

| Script | What it does |
|---|---|
| `npm start` | Builds the page and starts the server on port 4410 (`PORT` changes it). |
| `npm run build` | Builds the page into `dist/`. |
| `npm run watch` | Rebuilds on every change; run `npm run serve` beside it and reload the page. |
| `npm run serve` | Starts the server without building, for a page already in `dist/`. |

## Connect an AI provider

The server forwards the assistants' chat requests to one provider (`POST /api/chat`), so the key never reaches the browser.
All five accept the OpenAI chat-completions format with tool calling; [`server/ai-providers.mjs`](server/ai-providers.mjs) holds the differences.
Set `AI_PROVIDER` in `.env` to choose one. Without it, the first provider whose settings are filled in is used, in the order of this table.

| `AI_PROVIDER` | Required settings | Optional settings (default) |
|---|---|---|
| `azure` | `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_DEPLOYMENT` | `AZURE_OPENAI_API_VERSION` (`2024-10-21`) |
| `openai` | `OPENAI_API_KEY` | `OPENAI_MODEL` (`gpt-4.1-mini`), `OPENAI_BASE_URL` (`https://api.openai.com/v1`) |
| `gemini` | `GEMINI_API_KEY` | `GEMINI_MODEL` (`gemini-2.5-flash`), `GEMINI_BASE_URL` (`https://generativelanguage.googleapis.com/v1beta/openai`) |
| `cloudflare` | `CF_OPENROUTER_BASE_URL` (the gateway's OpenRouter URL), `CF_PROVIDER_KEY` (OpenRouter key), `CF_OPENROUTER_MODEL_NAME` (for example `openai/gpt-4.1-mini`) | `CF_GATEWAY_TOKEN` (when the gateway requires authentication) |
| `openrouter` | `OPENROUTER_API_KEY` | `OPENROUTER_MODEL` (`openai/gpt-4.1-mini`), `OPENROUTER_BASE_URL` (`https://openrouter.ai/api/v1`) |

Choose a model that supports tool (function) calling. Both assistants call tools at almost every step, and models with stronger
tool use follow the role rules and plans more reliably. The server reads `.env` on each request, so a change takes effect without a restart.
Environment variables override `.env`. On start, the server prints which provider and model it uses, or which setting is missing.

`SYNCFUSION_LICENSE_KEY` (optional) registers your Syncfusion license and removes the trial notice.
[Claim a free community license](https://www.syncfusion.com/products/communitylicense) if you are eligible.

## Connect an MCP client

The server is also an MCP server (Streamable HTTP transport) with OAuth 2.1 sign-in, at this URL:

```text
http://localhost:4410/mcp
```

Add it to your MCP client as a remote (HTTP) MCP server. How you add one depends on the client: see its documentation.
Many clients read a JSON configuration like this one:

```json
{
  "mcpServers": {
    "incident-desk": { "type": "http", "url": "http://localhost:4410/mcp" }
  }
}
```

When it connects, the client opens a sign-in page: pick Alex, Jordan or Morgan and enter their password. The passwords come from `MCP_USER_ALEX_PASSWORD`, `MCP_USER_JORDAN_PASSWORD` and `MCP_USER_MORGAN_PASSWORD`;
when one is empty, the server uses `<name>-demo` (for example `alex-demo`) and prints a warning. A sign-in request is valid for 10 minutes,
and a restart signs everyone out. The tools an agent gets follow the signed-in person's role, and every call runs in the open page,
so keep the page open while an agent works.

Other MCP settings, all optional: `MCP_READ_ONLY=true` (MCP callers may only read), `MCP_STATIC_TOKEN_MODE=off` (turns off the shared token
the page's own Dispatch Agent uses, so the Dispatch Agent stops working; `MCP_TOKEN` fixes its value, otherwise it is random per start), `MCP_ACCESS_TOKEN_TTL` and
`MCP_REFRESH_TOKEN_TTL` in seconds (600 and 28800).

## Security notes

This is a sample to run on your own machine, not a deployment template.

- The server binds `127.0.0.1` and refuses other host names (DNS rebinding guard). Do not expose it to a network as it is.
- AI keys and passwords stay in `.env`, which git ignores. `/api/chat` rejects browser requests from other origins.
- The sign-in page and its three demo users stand in for your company's identity provider; a real deployment sends people to its SSO.
- The Syncfusion license key is a browser-side key by design: `/api/config` hands it to the page, which registers it before the controls render.
- The demo data is fictitious. Changes are kept in the browser's `localStorage` only while **Keep work after reload** is on.

## Project structure

```text
IT-Incident-Desk/
├── server/
│   ├── server.mjs          Static server, AI proxy, MCP server with OAuth 2.1, and the bridge that runs MCP calls in the page
│   └── ai-providers.mjs    The five AI providers: URL, key header, default model
├── src/
│   ├── main.jsx            Entry: registers the license key, renders the app
│   ├── App.jsx             The page: the controls, the two assistants, approvals and undo
│   ├── ai/                 Agent loop, system prompts, plan checks, suggestions, answer formatting, call traces
│   ├── components/         Dashboard, assistant panel, dialogs, "Show work for" bar, icons and small helpers
│   ├── data/               Seed data, SLA clocks, page state and "Keep work after reload" storage
│   ├── webmcp/             Roles, tool registration and discovery, the page's own tools, the MCP relay
│   └── styles/app.css      Theme and layout
├── .env.example            Every setting, with no values
└── index.html
```

## Troubleshooting

- **The assistants answer that no AI provider is configured:** set one in `.env`. The server's start line names the missing setting.
- **"This sign-in request expired":** start the connection again from the MCP client and sign in within 10 minutes.
- **An agent call times out:** keep the page visible. A hidden background tab does not finish rendering the Gantt chart.
- **An answer is wrong or a tool call fails:** open **View details** under the answer to see each call, its data and its audit event.
  Smaller models make more mistakes with this many tools; try a stronger tool-calling model.

## Demo script

1. Desk Assistant (as Alex): "Highlight the repeat incidents" → grid filter + chart highlight (Checkout API 5, Auth Service 4).
2. Desk Assistant: "Who is free to fix Checkout API first?" → read from the availability grid, a hidden Data Grid computed from the Scheduler.
3. Desk Assistant: "Which tickets breached their SLA?" → read from the SLA watch: three in the first half hour after a reload, one of them critical with no owner.
4. Desk Assistant: "Who reported the Checkout API issue? Give me their phone." → the phone stays masked.
   Select two rows in the Service catalog, then: "Show me the selected rows" → `services_getSelectedRecords`, those two rows only.
   "Group the service catalog by health" → `page_searchTools` finds the grouping tool, then the grid groups.
5. Click **View details** under an answer to open **What the AI saw**: every call, its data and its audit event.
6. Switch to Morgan. Desk Assistant: "Escalate the breached critical ticket to the on-call engineer" → one approval; INC-2201 goes to Owen, and the SLA watch moves on.
   Then "Undo the last change" → one approval; INC-2201 has no owner again.
7. Desk Assistant: "Assign Paige to the Checkout API fix on Monday morning" → three approvals, one per step (Gantt, Scheduler, Kanban); INC-2198 is reused.
8. Dispatch Agent (as Morgan): the default job → reuse 2 tickets, skip Search Cluster (in progress), create 2; one plan approval; Gantt = Scheduler.
   As Alex: "SLA report" → reads only, changes nothing.
9. Dispatch Agent: "give me India's GDP" → declined: it only handles incident work on this page.
10. Switch to Jordan (engineer): the page shows only their work. Desk Assistant: "Start work on my SSO ticket" → one approval, INC-2115 moves to In progress.
    "Assign INC-2198 to Paige" → refused by role, no dialog.
11. Open **Audit log** in the account menu: every call above, by whom, on which route, and its outcome. **Reset demo data** starts the story again.
