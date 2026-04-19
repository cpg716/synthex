# Zed External Agent Packaging

This folder contains a practical local packaging descriptor for running the adapter as a Zed-style external agent subprocess.

## Files

- `zed-external-agent.json`: command/args/env metadata for stdio launch.

## Local assumptions

- launch from repository root
- `pnpm` is available
- `apps/agent-server` is already running

## Validation

```bash
pnpm --filter @local-cursor/agent-server dev
pnpm --filter @local-cursor/zed-adapter start
```
