# Synthex v1.0.0

Synthex is a local-first, bounded, governed coding agent for repository-aware software work.

It combines:

- Zed-facing ACP adapter support
- a local `agent-server` orchestration layer
- LM Studio / OpenAI-compatible local inference
- repo intelligence and lightweight language intelligence
- governed apply, approvals, verification, history, and remediation flows

## What Synthex Is

- A local-first coding system designed for inspectable agent execution
- A bounded workflow for planning, previewing, approving, applying, verifying, and recovering
- A governed product surface where decisions, traces, approvals, and retries stay visible
- A practical v1 for users who want strong local control instead of opaque cloud automation

## What Synthex Is Not

- Not an unrestricted autonomous agent
- Not a cloud-first coding SaaS
- Not a giant prompt-context toy
- Not a replacement for human review on risky changes

## v1 Highlights

- Workflow-aware planning, patch preview, and bounded execution
- Approval-gated apply with multi-file conflict-safe patching
- Terminal and browser verification with unified verification status
- Durable session persistence, recovery, timeline, attempt history, and remediation state
- Control-model orchestration for bounded decisions, refinement, and verification selection
- Web debugger with summaries, filtering, drill-down, and event-to-trace jump targets
- Zed adapter with ACP-style stdio runtime, approval flow, resume flow, and stable mapped summaries

## Positioning

Synthex is intentionally:

- local-first
- bounded
- governed
- inspectable

That means the v1 experience prioritizes trust, recovery, and explicit workflow boundaries over open-ended autonomy.

## Quick Start

Required:

- `pnpm install`
- LM Studio running with an OpenAI-compatible endpoint

Recommended environment:

```bash
export LM_STUDIO_BASE_URL=http://127.0.0.1:1234/v1
export LM_STUDIO_MODEL=qwen3.6-35b-a3b
```

Optional overrides:

```bash
export AGENT_SESSION_STORE_PATH=/tmp/synthex-sessions.json
export AGENT_SERVER_URL=http://127.0.0.1:8787
export VITE_AGENT_SERVER_URL=http://127.0.0.1:8787
```

Optional tooling:

- browser verification support if you want browser checks
- Zed only if you want the editor-facing ACP flow

## Run Synthex

Start the agent-server:

```bash
pnpm --filter @synthex/agent-server dev
```

Expected endpoints:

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

## Zed Adapter

The editor bridge lives in `apps/zed-adapter` and connects ACP-facing flows to `apps/agent-server`.

Useful validation commands:

```bash
pnpm --filter @synthex/zed-adapter validate:stdio
pnpm --filter @synthex/zed-adapter validate:host-flow
```

Installable packaging assets:

- `apps/zed-adapter/packaging/zed-external-agent.json`
- `apps/zed-adapter/packaging/zed-extension/extension.toml`
- `apps/zed-adapter/packaging/zed-settings-agent-servers.jsonc`

## v1 Limitations

Synthex v1 is intentionally bounded:

- no unrestricted long-running autonomous loops
- no cloud sync or hosted collaboration layer
- no full Zed-native UI beyond the ACP/external-agent path
- no deep trace-to-subtrace navigation yet
- browser verification still depends on local environment/tooling availability

## Troubleshooting

If `agent-server` does not start:

- check for a port conflict on `8787`
- run `lsof -nP -iTCP:8787 -sTCP:LISTEN`
- either stop the stale process or start with `PORT=8788`

If the debugger cannot reach the server:

- confirm `agent-server` is running
- check `/health` and `/ready`
- set `VITE_AGENT_SERVER_URL` if the server is not on `localhost:8787`

If the Zed adapter cannot reach the server:

- confirm `agent-server` is running
- set `AGENT_SERVER_URL` explicitly
- use `pnpm --filter @synthex/zed-adapter validate:stdio`

If session recovery behaves unexpectedly:

- stop `agent-server`
- remove the session store file
- restart `agent-server`
- re-check `GET /sessions/recovery/status`

## Release Docs

- [v1.0.0 release notes](/Users/cpg/local-cursor/docs/releases/v1.0.0.md)
- [release index](/Users/cpg/local-cursor/docs/releases/README.md)
- [Zed integration notes](/Users/cpg/local-cursor/docs/architecture/zed-integration.md)
- [development guide](/Users/cpg/local-cursor/DEVELOPMENT.md)

## Product Framing

Synthex replaces “just prompt the model” with structured local execution:

- plan
- preview
- approve
- apply
- verify
- recover
- inspect
