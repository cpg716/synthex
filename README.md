# Synthex v1.0.0

Synthex is a local-first, bounded, governed coding agent for repository-aware software work.

It is built for users who want explicit approvals, inspectable execution, durable recovery, and editor-facing integration without handing control over to an open-ended autonomous loop.

## What Synthex Is

- A local-first coding system designed around inspectability and recovery
- A bounded workflow for planning, previewing, approving, applying, verifying, and resuming work
- A governed product surface where traces, approvals, verification, and remediation stay visible
- A practical v1 for local software work with strong operational boundaries

## What Synthex Is Not

- Not an unrestricted autonomous coding agent
- Not a cloud-first coding SaaS
- Not a replacement for human review on risky changes
- Not a custom fork of Zed

## v1 Highlights

- Workflow-aware planning, patch preview, and bounded execution
- Approval-gated apply with multi-file conflict-safe patching
- Terminal and browser verification with unified status
- Durable session persistence, recovery, timeline, attempt history, and remediation state
- Control-model orchestration for bounded decisions, refinement, and verification selection
- Web debugger with summaries, filters, drill-down, and event-to-trace jump targets
- Zed adapter with ACP-style stdio runtime, approval flow, resume flow, and stable summaries

## Local-First, Bounded, Governed

Synthex is intentionally:

- local-first
- bounded
- governed
- inspectable

That means v1 prioritizes trust, explicit workflow boundaries, and recoverable state over open-ended autonomy.

## Quick Start

Required:

- `pnpm install`
- LM Studio or another OpenAI-compatible local endpoint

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

Run the main surfaces:

```bash
pnpm --filter @synthex/agent-server dev
pnpm --filter @synthex/web-debugger dev
pnpm --filter @synthex/zed-adapter start
```

Health/readiness checks:

- `http://127.0.0.1:8787/health`
- `http://127.0.0.1:8787/ready`
- `http://127.0.0.1:8787/sessions/recovery/status`

Optional pieces:

- browser verification dependencies if you want browser checks
- Zed itself if you want the editor-facing ACP flow

## Run Surfaces

`agent-server` is the runtime source of truth for sessions, approvals, apply, verification, and recovery.

`web-debugger` is the inspection surface for summaries, history, drill-down, remediation, and verification review.

`zed-adapter` is the ACP-style stdio bridge for editor-facing workflows.

Useful Zed adapter validation commands:

```bash
pnpm --filter @synthex/zed-adapter validate:stdio
pnpm --filter @synthex/zed-adapter validate:host-flow
```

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
- run `pnpm --filter @synthex/zed-adapter validate:stdio`

If session recovery behaves unexpectedly:

- stop `agent-server`
- remove the session store file
- restart `agent-server`
- re-check `GET /sessions/recovery/status`

## Release Docs

- [v1.0.0 release notes](/Users/cpg/local-cursor/docs/releases/v1.0.0.md)
- [GitHub release body](/Users/cpg/local-cursor/docs/releases/github-v1.0.0.md)
- [release index](/Users/cpg/local-cursor/docs/releases/README.md)
- [Zed integration notes](/Users/cpg/local-cursor/docs/architecture/zed-integration.md)
- [development guide](/Users/cpg/local-cursor/DEVELOPMENT.md)
