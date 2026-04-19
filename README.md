# Synthex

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

## Quick Start

Required:

- `pnpm install`
- LM Studio running with an OpenAI-compatible endpoint

Optional:

- Playwright/browser verification tooling if you want browser checks
- Zed only if you want the ACP/editor flow

Recommended environment:

```bash
export LM_STUDIO_BASE_URL=http://127.0.0.1:1234/v1
export LM_STUDIO_MODEL=qwen3.6-35b-a3b
```

Useful optional overrides:

```bash
export AGENT_SESSION_STORE_PATH=/tmp/synthex-sessions.json
export AGENT_SERVER_URL=http://127.0.0.1:8787
export VITE_AGENT_SERVER_URL=http://127.0.0.1:8787
```

## Run Surfaces

Start the agent-server:

```bash
pnpm --filter @synthex/agent-server dev
```

What to expect:

- health: `http://127.0.0.1:8787/health`
- ready: `http://127.0.0.1:8787/ready`
- session recovery status: `http://127.0.0.1:8787/sessions/recovery/status`

Start the web debugger:

```bash
pnpm --filter @synthex/web-debugger dev
```

The debugger defaults to `http://localhost:8787` and can be pointed elsewhere with `VITE_AGENT_SERVER_URL`.

Start the Zed adapter:

```bash
pnpm --filter @synthex/zed-adapter start
```

The adapter defaults to `http://localhost:8787` and can be pointed elsewhere with `AGENT_SERVER_URL`.

## Zed Adapter (Local Dev)

The first editor-shell bridge lives in `apps/zed-adapter` and connects Zed ACP-facing flows to `apps/agent-server`.

Run:

```bash
pnpm --filter @synthex/agent-server dev
pnpm --filter @synthex/zed-adapter start
```

Optional:

```bash
export AGENT_SERVER_URL=http://localhost:8787
```

Validate stdio ACP boundary:

```bash
pnpm --filter @synthex/zed-adapter validate:stdio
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
pnpm --filter @synthex/zed-adapter validate:host-flow
```

## Troubleshooting

If `agent-server` does not start:

- check for a port conflict on `8787`
- run `lsof -nP -iTCP:8787 -sTCP:LISTEN`
- either stop the stale process or start with `PORT=8788`

If the debugger cannot reach the server:

- confirm `agent-server` is running
- open `/health` and `/ready`
- set `VITE_AGENT_SERVER_URL` if the server is not on `localhost:8787`

If the Zed adapter cannot reach the server:

- confirm `agent-server` is running
- set `AGENT_SERVER_URL` explicitly
- use `pnpm --filter @synthex/zed-adapter validate:stdio` for a quick boundary check

If session recovery behaves unexpectedly:

- stop `agent-server`
- remove the session store file
- restart `agent-server`
- re-check `GET /sessions/recovery/status`

Durable session state (agent-server):

- default: `~/.synthex/agent-server/sessions.v1.json`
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
