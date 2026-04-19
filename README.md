# Local Cursor (Working Name)

A local-first, agentic coding system designed to match or exceed Cursor-style workflows using:

- Zed as the editor shell
- LM Studio + LM Link for local LLM inference
- Repo intelligence (CocoIndex-style)
- Full agent autonomy with safeguards
- Managed terminal and browser control
- MCP-based tool ecosystem
- A built-in small control model for orchestration tasks

## Vision

Build the most powerful local LLM coding environment:

- No cloud dependency required
- Deep repo understanding without large prompt context
- Safe, inspectable, diff-first code changes
- Autonomous multi-step task execution
- Real-world verification via terminal + browser

## Core Pillars

1. Local-first inference
2. Persistent repo intelligence
3. Agent autonomy with governance
4. Verification-driven coding
5. Editor-native experience
6. Small-model orchestration layer

## Status

🚧 In active development — built in phases.

See:
- `ROADMAP.md`
- `TASKS.md`
- `ARCHITECTURE.md`
- `PRODUCT.md`

## Zed Adapter (Local Dev)

The first editor-shell bridge lives in `apps/zed-adapter` and connects Zed ACP-facing flows to `apps/agent-server`.

Run:

```bash
pnpm --filter @local-cursor/agent-server dev
pnpm --filter @local-cursor/zed-adapter start
```

Optional:

```bash
export AGENT_SERVER_URL=http://localhost:8787
```

Validate stdio ACP boundary:

```bash
pnpm --filter @local-cursor/zed-adapter validate:stdio
```

Packaging metadata for near-real Zed external-agent install flow:

- `apps/zed-adapter/packaging/zed-external-agent.json`

ACP host compatibility assumptions (current milestone):

- stdio line-delimited JSON request input
- stdio line-delimited JSON envelope output
- protocol marker: `acp-stdio-v1`
- startup + initialize handshake supported

Installable/host-validation assets:

- `apps/zed-adapter/packaging/zed-extension/extension.toml`
- `apps/zed-adapter/packaging/zed-settings-agent-servers.jsonc`
- `apps/zed-adapter/packaging/zed-external-agent.json`

Near-live host flow validation:

```bash
pnpm --filter @local-cursor/zed-adapter validate:host-flow
```

Durable session state (agent-server):

- default: `~/.local-cursor/agent-server/sessions.v1.json`
- override: `AGENT_SESSION_STORE_PATH=/absolute/path/to/sessions.json`
- recovery status endpoint: `GET /sessions/recovery/status`
- latest recovered result endpoints:
  - `GET /sessions/:sessionId/result`
  - `GET /sessions/latest?repoPath=...`

Unified verification + workflow profiles:

- `tasks/plan` now returns:
  - `workflowProfile`
  - `verificationPolicy`
  - `unifiedVerification`
- `sessions/:sessionId/resume` now returns:
  - `workflowProfile`
  - `unifiedVerification`
- Workflow profiles:
  - `investigation`, `bugfix`, `refactor`, `feature`, `test_fix`, `review`

What remains before full editor-native UX:

- direct wiring to real Zed ACP host framing/launch contract
- editor panel rendering and richer in-editor interactions

## Philosophy

This is not just another AI coding tool.

This is:
> A fully local, inspectable, agentic coding system that replaces “prompting” with structured reasoning and execution.
