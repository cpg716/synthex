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
pnpm --filter @local-cursor/zed-adapter dev
```

Optional:

```bash
export AGENT_SERVER_URL=http://localhost:8787
```

## Philosophy

This is not just another AI coding tool.

This is:
> A fully local, inspectable, agentic coding system that replaces “prompting” with structured reasoning and execution.
