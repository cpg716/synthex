# Zed Integration

Zed is used as the editor shell through ACP / external-agent integration before any fork is considered.

## Scope (Current Milestone)

- `apps/zed-adapter` is now a typed bridge to `apps/agent-server`.
- The adapter supports:
  - session creation/continuation
  - task planning requests with editor context handoff
  - pending approval listing
  - approve/deny/cancel decisions
  - session resume
  - Zed-friendly response mapping

## ACP Runtime Flow (Current Milestone)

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

## Concrete ACP I/O Boundary (Current Milestone)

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

1. Start the agent server:

```bash
pnpm --filter @local-cursor/agent-server dev
```

2. Start the Zed adapter process boundary:

```bash
pnpm --filter @local-cursor/zed-adapter start
```

3. Optional environment override:

```bash
export AGENT_SERVER_URL=http://localhost:8787
```

The adapter defaults to `http://localhost:8787`.

## Installable Packaging Strategy

Packaging metadata for near-real external-agent launch is included at:

- `apps/zed-adapter/packaging/zed-external-agent.json`
- `apps/zed-adapter/packaging/zed-extension/extension.toml`
- `apps/zed-adapter/packaging/zed-settings-agent-servers.jsonc`

This defines:

- stdio transport assumption
- launch command/args (`pnpm --filter @local-cursor/zed-adapter start`)
- expected env (`AGENT_SERVER_URL`)
- platform/runtime assumptions
- extension-level agent server registration template (`agent_servers.local-cursor` with target blocks)
- direct local settings-based install path for immediate testing

### Extension Path Notes

- `extension.toml` follows Zed Agent Server extension target format (`{os}-{arch}` target keys, `archive`, `cmd`, `args`).
- Archive URLs are release placeholders and must be replaced with real published archives for production distribution.
- Local developer install path is currently most practical via `agent_servers` settings snippet.

## Local Message Smoke Test

Send a request line to the adapter:

```bash
echo '{"requestId":"r1","type":"get_latest_session_result","payload":{"repoPath":"/tmp/repo"}}' | pnpm --filter @local-cursor/zed-adapter start
```

Run adapter tests:

```bash
pnpm --filter @local-cursor/zed-adapter test
pnpm --filter @local-cursor/zed-adapter typecheck
```

Run stdio validation helper:

```bash
pnpm --filter @local-cursor/zed-adapter validate:stdio
```

Run near-live host validation flow (real adapter subprocess + stubbed agent-server):

```bash
pnpm --filter @local-cursor/zed-adapter validate:host-flow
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
VALIDATE_TASK="Refactor function naming in current repo" pnpm --filter @local-cursor/zed-adapter validate:stdio
```

## Current Boundaries

- No Zed fork.
- No custom plugin ecosystem.
- No persistence in the adapter.
- Agent server remains the source of truth for sessions, approvals, and traces.
- Real Zed host framing beyond current ACP-like assumptions still requires final in-editor validation.
