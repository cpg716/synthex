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

## Error Handling

Adapter runtime returns structured editor-friendly errors for:

- missing session id
- approval mismatch
- bridge/agent-server failures
- malformed bridge response
- malformed ACP message payloads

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

2. Start the Zed adapter:

```bash
pnpm --filter @local-cursor/zed-adapter dev
```

3. Optional environment override:

```bash
export AGENT_SERVER_URL=http://localhost:8787
```

The adapter defaults to `http://localhost:8787`.

## Current Boundaries

- No Zed fork.
- No custom plugin ecosystem.
- No persistence in the adapter.
- Agent server remains the source of truth for sessions, approvals, and traces.
