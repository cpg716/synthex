# Zed Integration

This document describes the Synthex v1.0.0 ACP/external-agent path for Zed.

Zed is used as the editor shell through ACP / external-agent integration before any fork is considered.

## Scope

- `apps/zed-adapter` is now a typed bridge to `apps/agent-server`.
- The adapter supports:
  - session creation/continuation
  - task planning requests with editor context handoff
  - optional workflow profile handoff (`investigation|bugfix|refactor|feature|test_fix|review`)
  - pending approval listing
  - approve/deny/cancel decisions
  - session resume
  - Zed-friendly response mapping

## ACP Runtime Flow

The adapter now includes a real ACP runtime transport layer:

1. ACP/editor message enters `AcpTransport.handleMessage(...)`.
2. Transport parses/validates request envelope (or returns structured error).
3. Transport calls `AcpRuntime.handleRequest(...)`.
4. Runtime routes by request type into `ZedSessionBridge`:
   - `start_task`
   - `continue_task`
   - `list_approvals`
   - `decide_approval`
   - `resume_session`
   - `get_latest_session_result`
5. Runtime returns mapped response payload and caches latest per-session result.

Mapped result payload now includes:

- `workflowProfile`
- `verificationPolicy`
- `unifiedVerification`
- plus raw terminal/browser verification details for inspectability

## Concrete ACP I/O Boundary

The adapter now exposes a real process boundary for local ACP-style integration:

- **Input channel:** `stdin` line-delimited JSON messages (one request per line)
- **Output channel:** `stdout` line-delimited JSON envelopes
- **Envelope kinds:** `startup`, `event`, `response`, `transport_error`
- **Protocol marker:** `protocol: "acp-stdio-v1"` on every outbound envelope

This is implemented by `AcpIoBoundary`, which wraps `AcpTransport` and emits runtime events + final responses over the same concrete output channel.

Inbound compatibility assumptions:

- accepts raw runtime request JSON
- accepts wrapped request envelope:
  - `{ "kind": "request", "request": { ...runtimeRequest } }`
- supports explicit handshake request:
  - `type: "initialize"`

## Message + Update Pattern

Runtime request shape is typed and request-id based.

Runtime can emit lightweight update events through callback hooks:

- `task_accepted`
- `task_running`
- `mapped_result_available`
- `pending_approval_available`
- `resumed_result_available`
- `runtime_error`

This is an incremental update abstraction that is compatible with future true streaming.

Over stdio, event and response lifecycle is:

1. input request line arrives on `stdin`
2. boundary emits zero or more `event` envelopes
3. boundary emits one `response` envelope
4. boundary may emit `transport_error` for processing failures

Handshake lifecycle:

1. adapter process emits `startup` envelope
2. host sends `initialize` request
3. adapter returns `response` with protocol/capability summary

## Error Handling

Adapter runtime returns structured editor-friendly errors for:

- missing session id
- approval mismatch
- bridge/agent-server failures
- malformed bridge response
- malformed ACP message payloads

Boundary-specific errors include:

- malformed JSON on input line
- unknown request type
- transport processing failure (unexpected exceptions in message handling)

## Context Handoff

The adapter forwards practical editor context into task input:

- workspace/repo path
- current file path (mapped to `entryFile`)
- selected text (trimmed and bounded)
- open file list (bounded)

Context is appended to task text in a compact `Editor Context:` block.

## Local Dev Setup

Required:

- repo dependencies installed with `pnpm install`
- `agent-server` running
- LM Studio running if you want real planning/patch generation rather than stubbed validation

Optional:

- `AGENT_SERVER_URL` only if the server is not on `http://localhost:8787`
- Zed itself only when validating the editor-facing flow
- `web-debugger` if you want the browser inspection surface alongside Zed

1. Start the agent server:

```bash
pnpm --filter @synthex/agent-server dev
```

Recommended checks:

```bash
curl http://127.0.0.1:8787/health
curl http://127.0.0.1:8787/ready
```

2. Start the Zed adapter process boundary:

```bash
pnpm --filter @synthex/zed-adapter start
```

3. Optional environment override:

```bash
export AGENT_SERVER_URL=http://localhost:8787
```

The adapter defaults to `http://localhost:8787`.

If the adapter cannot connect:

- confirm `agent-server` is reachable first
- set `AGENT_SERVER_URL` explicitly
- rerun `validate:stdio`
- check `http://127.0.0.1:8787/ready` for runtime readiness details

## Installable Packaging Strategy

Packaging metadata for near-real external-agent launch is included at:

- `apps/zed-adapter/packaging/zed-external-agent.json`
- `apps/zed-adapter/packaging/zed-extension/extension.toml`
- `apps/zed-adapter/packaging/zed-settings-agent-servers.jsonc`

This defines:

- stdio transport assumption
- launch command/args (`pnpm --filter @synthex/zed-adapter start`)
- expected env (`AGENT_SERVER_URL`)
- platform/runtime assumptions
- extension-level agent server registration template (`agent_servers.synthex` with target blocks)
- direct local settings-based install path for immediate testing

### Extension Path Notes

- `extension.toml` follows Zed Agent Server extension target format (`{os}-{arch}` target keys, `archive`, `cmd`, `args`).
- Archive URLs are release placeholders and must be replaced with real published archives for production distribution.
- Local developer install path is currently most practical via `agent_servers` settings snippet.

## Local Message Smoke Test

Send a request line to the adapter:

```bash
echo '{"requestId":"r1","type":"get_latest_session_result","payload":{"repoPath":"/tmp/repo"}}' | pnpm --filter @synthex/zed-adapter start
```

Run adapter tests:

```bash
pnpm --filter @synthex/zed-adapter test
pnpm --filter @synthex/zed-adapter typecheck
```

Practical smoke sequence:

```bash
pnpm --filter @synthex/agent-server dev
pnpm --filter @synthex/zed-adapter start
echo '{"requestId":"r1","type":"initialize","payload":{"host":"zed","protocolVersion":"acp-stdio-v1"}}' | pnpm --filter @synthex/zed-adapter start
```

Run stdio validation helper:

```bash
pnpm --filter @synthex/zed-adapter validate:stdio
```

Run near-live host validation flow (real adapter subprocess + stubbed agent-server):

```bash
pnpm --filter @synthex/zed-adapter validate:host-flow
```

This validates:

- initialize handshake
- start_task over stdio boundary
- pending approvals listing
- approve decision
- resume session result
- structured envelope output throughout

Optional near-real task flow (requires agent-server + model config):

```bash
VALIDATE_TASK="Refactor function naming in current repo" pnpm --filter @synthex/zed-adapter validate:stdio
```

## v1 Boundaries

- No Zed fork.
- No custom plugin ecosystem.
- Adapter runtime cache remains in-memory, but it now falls back to persisted agent-server session state for latest-result recovery.
- Agent server remains the source of truth for sessions, approvals, traces, and recovery data.
- Real Zed host framing beyond current ACP-like assumptions still requires final in-editor validation.
- The ACP/external-agent path is the supported v1 integration surface.

## Durable Session State + Recovery

`apps/agent-server` now persists session state to local disk and reloads it on startup.

Default storage path:

- `~/.synthex/agent-server/sessions.v1.json`
- override with `AGENT_SESSION_STORE_PATH`

Persisted fields include:

- session id
- repo/workspace association (`repoPath`)
- task/session status
- latest mapped result
- pending approvals and approval decisions
- key trace/audit artifacts embedded in latest result

Recovery behavior:

1. Agent-server loads persisted sessions at startup.
2. Pending approvals remain queryable.
3. Latest session result is available via:
   - `GET /sessions/:sessionId/result`
   - `GET /sessions/latest?repoPath=...`
4. Resume flow can continue after restart if approval/session state is sufficient.
5. Corrupt state is handled safely:
   - load error is reported in logs and `GET /sessions/recovery/status`
   - corrupt file is moved aside as `*.corrupt-<timestamp>`

Cleanup/reset workflow (local development):

1. Stop `agent-server`.
2. Remove the state file (`~/.synthex/agent-server/sessions.v1.json`) or custom path file.
3. Restart `agent-server`.

## Unified Verification + Workflow Profiles

`agent-server` now applies a bounded workflow/policy layer before and after apply:

- workflow profile controls execution budget + preview/apply mode
- verification policy decides terminal/browser required/optional/skipped
- terminal + browser outputs are aggregated into one `unifiedVerification` block:
  - `overallStatus`: `pass | fail | partial | not_run`
  - `verificationDecision`
  - policy decision/reasons
  - compact summary + trace/source references

Adapter mapping preserves this block for ACP consumers and local Zed-facing flows.
