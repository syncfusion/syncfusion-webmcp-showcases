# Syncfusion WebMCP showcases

Real-world applications that show how AI agents work with Syncfusion components through
[WebMCP](https://github.com/webmachinelearning/webmcp) and the [Model Context Protocol](https://modelcontextprotocol.io/) (MCP).

Each showcase registers Syncfusion components with the WebMCP package. The components' own tools (read, filter, sort, group,
select, edit and more) then become available to two kinds of agent:

- **An assistant in the browser** calls the tools through WebMCP, on the page the person is using.
- **An external MCP client**, such as a desktop AI assistant or an AI coding tool, calls the same tools through an MCP server the application hosts.

Both run through one pipeline. Each person gets only the tools their role allows, changes wait for the person's approval,
and fields marked private never reach the AI.

> **Preview:** Syncfusion WebMCP is in preview. Package APIs may change before the stable release.

**Try it:** the [live demo](https://webmcp-demos.syncfusion.com/) runs the IT Incident Desk in your browser. To add WebMCP to your own app, start with the documentation for
[React](https://ej2.syncfusion.com/react/documentation/webmcp/overview), [Angular](https://ej2.syncfusion.com/angular/documentation/webmcp/overview), [Vue](https://ej2.syncfusion.com/vue/documentation/webmcp/overview), [JavaScript](https://ej2.syncfusion.com/javascript/documentation/webmcp/overview) or [TypeScript](https://ej2.syncfusion.com/documentation/webmcp/overview).

## Showcases

| Showcase | Platform | Components | What it shows | Try it |
|---|---|---|---|---|
| [IT Incident Desk](IT-Incident-Desk/) | React | Data Grid, Kanban, Chart, Accumulation Chart, Gantt Chart, Scheduler, AI AssistView | A global IT service desk run by two assistants: the Desk Assistant works in the browser through WebMCP, and the Dispatch Agent plans and applies fixes over MCP, with role-based views, approvals, data masking, an audit log and undo. | [Live demo](https://webmcp-demos.syncfusion.com/) |

## Get started

You need [Node.js](https://nodejs.org/) 20 or later and an API key for one supported AI provider:
Azure OpenAI, OpenAI, Google Gemini, OpenRouter, or Cloudflare AI Gateway in front of OpenRouter.

```bash
git clone https://github.com/syncfusion/syncfusion-webmcp-showcases.git
cd syncfusion-webmcp-showcases/IT-Incident-Desk
npm install
cp .env.example .env   # then add your AI provider's settings
npm start
```

Open the address the server prints. Each showcase's README covers its setup, the AI providers, connecting an MCP client,
and troubleshooting.

## Browser support

WebMCP is an experimental browser feature, available in supported Chrome versions through an origin trial or an experimental flag.
In other browsers, the showcases provide the same tools through a stand-in on the page, so every feature works.

## Repository structure

```text
syncfusion-webmcp-showcases/
├── README.md               This file
└── IT-Incident-Desk/       React: IT Incident Desk (WebMCP + MCP)
    ├── server/             Node.js server: AI provider proxy and the MCP server
    ├── src/                The React application
    └── README.md           Setup, configuration and walkthrough
```

## Security

The showcases are samples to run on your own machine, not deployment templates. They bind their server to `127.0.0.1`,
sign people in with demo accounts, and keep API keys only in a git-ignored `.env` file.
Read each showcase's security notes before you adapt one for production.

## Resources

### WebMCP documentation

- [React](https://ej2.syncfusion.com/react/documentation/webmcp/overview)
- [Angular](https://ej2.syncfusion.com/angular/documentation/webmcp/overview)
- [Vue](https://ej2.syncfusion.com/vue/documentation/webmcp/overview)
- [JavaScript](https://ej2.syncfusion.com/javascript/documentation/webmcp/overview)
- [TypeScript](https://ej2.syncfusion.com/documentation/webmcp/overview)

### More

- [Live demo](https://webmcp-demos.syncfusion.com/)
- [Syncfusion React components](https://www.syncfusion.com/react-components)
- [WebMCP explainer](https://github.com/webmachinelearning/webmcp)
- [Model Context Protocol](https://modelcontextprotocol.io/)
- [Syncfusion support](https://support.syncfusion.com/)
