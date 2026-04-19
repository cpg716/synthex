# Zed External Agent Packaging

This folder contains a practical local packaging descriptor for running the adapter as a Zed-style external agent subprocess.

## Files

- `zed-external-agent.json`: command/args/env metadata for stdio launch.
- `zed-extension/extension.toml`: extension-based agent-server registration template aligned with Zed docs.
- `zed-extension/icon/agent.svg`: icon asset referenced by `extension.toml`.
- `zed-settings-agent-servers.jsonc`: direct local `settings.json` snippet for immediate external-agent use.

## Practical local install path

1. Open Zed settings (`settings.json`).
2. Copy `agent_servers` block from `zed-settings-agent-servers.jsonc`.
3. Ensure this repo is available locally and `pnpm` is on PATH.
4. Start `apps/agent-server` and create a new external-agent thread in Zed.

## Extension path

- `zed-extension/extension.toml` is a publish-ready template for agent-server extensions.
- Replace placeholder release `archive` URLs with real release artifacts before publishing.

## Local assumptions

- launch from repository root
- `pnpm` is available
- `apps/agent-server` is already running

## Validation

```bash
pnpm --filter @local-cursor/agent-server dev
pnpm --filter @local-cursor/zed-adapter start
```

Near-live host-style validation:

```bash
pnpm --filter @local-cursor/zed-adapter validate:host-flow
```

This launches:

1. fake local agent-server stub
2. real zed-adapter subprocess over stdio
3. `initialize` + `start_task` + `list_approvals` + `decide_approval` + `resume_session`
