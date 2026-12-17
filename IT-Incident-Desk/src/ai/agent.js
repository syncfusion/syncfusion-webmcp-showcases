// A small tool-calling loop over /api/chat (the server forwards it to the configured AI provider; the key never reaches the page).
// Tool calls run one at a time, in the order the model asked for them: controls change their view in sequence.
const fnName = (n) => n.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);

/** A model failure in words a person can act on; the raw detail stays in the console. */
function friendly(status, detail) {
  console.warn('Model call failed', status, detail);
  if (status === 429) return 'The AI service is still busy after several tries (its rate limit). Wait a minute, then ask again.';
  if (status === 503) return 'The AI service is not set up on this server (see the README: .env). The page still works without it.';
  if (status === 401 || status === 403) return 'The AI service refused the request: check the key in .env.';
  if (status >= 500) return 'The AI service had a problem. Ask again in a moment.';
  return `The AI request failed (${status}). Ask again.`;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/**
 * One request to /api/chat. When the AI service is busy (429, its rate limit), it is tried again after the wait the service asks
 * for (2–30 s), up to four times; onWait hears the seconds left, then 0.
 */
async function chat(body, onWait) {
  for (let attempt = 1; ; attempt += 1) {
    let res;
    try {
      res = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    } catch { throw new Error('Cannot reach the server. Check that it is running, then ask again.'); }
    if (res.status !== 429 || attempt > 4) return res;
    const asked = Number(res.headers.get('retry-after'));
    const secs = Math.min(30, Math.max(2, asked > 0 ? asked : 5 * attempt));
    for (let left = secs; left > 0; left -= 1) { onWait(left); await sleep(1000); }
    onWait(0);
  }
}

export async function loadConfig() {
  try { return await (await fetch('/api/config')).json(); } catch { return {}; }
}

/**
 * Tools may be a function: it is read again before every request, so a tool that page_searchTools found is there next step.
 * @param {{ system: string, history: object[], tools: {name,description,inputSchema,call}[] | (() => object[]), onStep?: Function, onWait?: Function, maxTurns?: number }} run
 * @returns {Promise<{ text: string, steps: object[] }>}
 */
export async function runAgent({ system, history, tools, onStep = () => {}, onWait = () => {}, maxTurns = 14 }) {
  const current = typeof tools === 'function' ? tools : () => tools;
  let byName = new Map();
  const messages = [{ role: 'system', content: system }, ...history];
  const steps = [];
  for (let turn = 0; turn < maxTurns; turn += 1) {
    const list = current();
    byName = new Map(list.map((t) => [fnName(t.name), t]));
    const spec = list.map((t) => ({
      type: 'function',
      function: { name: fnName(t.name), description: (t.description ?? '').slice(0, 1000), parameters: t.inputSchema ?? { type: 'object', properties: {} } },
    }));
    const res = await chat({ messages, tools: spec }, onWait);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(friendly(res.status, body.error));
    const msg = body.choices?.[0]?.message;
    if (!msg) throw new Error('The model returned no message.');
    messages.push({ role: 'assistant', content: msg.content ?? null, ...(msg.tool_calls ? { tool_calls: msg.tool_calls } : {}) });
    if (!msg.tool_calls?.length) {
      history.push(...messages.slice(1 + history.length));
      return { text: msg.content ?? '', steps };
    }
    for (const call of msg.tool_calls) {
      // A tool found by page_searchTools earlier in this step is callable at once.
      const tool = byName.get(call.function.name) ?? current().find((t) => fnName(t.name) === call.function.name);
      let args = {};
      try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* the tool reports the bad input */ }
      const step = { name: tool?.name ?? call.function.name, args, status: 'running', started: performance.now() };
      steps.push(step); onStep(step, steps);
      let out;
      try { out = tool ? await tool.call(args) : { text: `Unknown tool ${call.function.name}.`, isError: true }; }
      catch (error) { out = { text: `Error: ${error.message}`, isError: true }; }
      step.status = out.isError ? 'error' : 'done';
      step.result = out.text;
      step.ms = Math.round(performance.now() - step.started);
      onStep(step, steps);
      messages.push({ role: 'tool', tool_call_id: call.id, content: String(out.text).slice(0, 12000) });
    }
  }
  // Out of turns: one last request without tools, so the person still hears what was done and what was not.
  messages.push({ role: 'system', content: 'Stop using tools now. In 1–3 short sentences, say what you did and what is left undone.' });
  try {
    const res = await chat({ messages }, onWait);
    const text = res.ok ? (await res.json().catch(() => ({}))).choices?.[0]?.message?.content : '';
    if (text) {
      messages.push({ role: 'assistant', content: text });
      history.push(...messages.slice(1 + history.length));
      return { text, steps };
    }
  } catch { /* fall back to the plain notice below */ }
  history.push(...messages.slice(1 + history.length));
  return { text: 'I stopped after too many steps. Ask again with a narrower request.', steps };
}
