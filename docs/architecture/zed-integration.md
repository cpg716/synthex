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
