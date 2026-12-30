# claude-agent-office

A local "office" of Claude Code agents with a 3D dashboard. Seven agents share work, and actions such as
publishing, sending or deploying are designed to wait for your approval.

*Um escritório de agentes do Claude Code com painel em 3D. O guia completo em português está em
[LEIA-ME.md](LEIA-ME.md).*

## The team

Coordinator, copywriter, video editor, ads manager, sales development, website builder and automation
builder, which designs WhatsApp and Instagram flows.

## What it does

- Lets you chat with each agent, or give the coordinator a large request to split up
- Lets agents pass tasks to each other through a small MCP server
- Checks commands against a safety guard and shows an approval request in the dashboard
- Shows usage per agent and supports several users, with approvals reserved for the owner

## Run it

You need Node.js and Claude Code, signed in or with your own API key. Follow [LEIA-ME.md](LEIA-ME.md),
then run:

```bash
node servidor/index.js
```

Run the tests with `node --test tests/*.test.js`. They use a fake Claude process.

The dashboard includes [three.js](https://threejs.org), under its own MIT license.
