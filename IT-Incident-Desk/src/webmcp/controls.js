// WebMCP options for each control, and the Kanban's business rule for engineers.

import { USERS, SERVICE_FIELDS, KANBAN_FIELDS, ROSTER_FIELDS } from '../data/data.js';
import { mcpOptions } from './webmcp.js';
import { DATA, SLA_FIELDS } from '../data/state.js';

// The Kanban's business rule, on top of the role check (the package's `authorize` option): an engineer works their own
// tickets. They may move a ticket that is theirs or unassigned, and take it for themselves; handing a ticket to someone
// else, changing another engineer's ticket or any other field is the team lead's. Tools that change no data (read, view,
// select) stay as the role allows. Only `true` allows the call.
let boardCards = () => DATA.cards;
// The page points the rule at the board as it is now.
export function readBoardFrom(read) { boardCards = read; }
function engineerRule(tool, args, context) {
  if (!context.roles?.includes('Engineer') || context.roles.includes('Lead') || tool.mutability !== 'DataMutation') return true;
  if (tool.name !== 'updateCard' || !Array.isArray(args.cards) || !args.cards.length) return false;
  const me = USERS[context.userId]?.name;
  const owner = new Map(boardCards().map((c) => [c.Id, c.Assignee]));
  return args.cards.every((c) => [me, 'Unassigned'].includes(owner.get(c.Id))
    && Object.keys(c).every((k) => k === 'Id' || k === 'Status' || (k === 'Assignee' && c.Assignee === me)));
}
export const MCP = {
  services: mcpOptions('services', SERVICE_FIELDS),
  tickets: { ...mcpOptions('tickets', KANBAN_FIELDS), authorize: (tool, args, context) => engineerRule(tool, args, context) },
  incidents: mcpOptions('incidents'),
  status: mcpOptions('status'),
  plan: mcpOptions('plan'),
  schedule: mcpOptions('schedule'),
  roster: mcpOptions('roster', ROSTER_FIELDS),
  sla: mcpOptions('sla', SLA_FIELDS),
};
