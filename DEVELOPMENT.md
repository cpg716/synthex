# DEVELOPMENT GUIDE

This guide is for contributors and local operators working on Synthex v1.0.0.

## Philosophy

Build in vertical slices, not layers.

Each phase must:
- run end-to-end
- be testable
- produce visible output

## Workflow

1. Pick a task from TASKS.md
2. Implement minimal version
3. Run and verify
4. Fix issues
5. Commit
6. Update TASKS.md

## First Run

Install once at the repo root:

```bash
pnpm install
```

Required for most real flows:

- LM Studio running with an OpenAI-compatible endpoint
- `LM_STUDIO_BASE_URL` set if you are not using `http://127.0.0.1:1234/v1`

Optional but useful:

- `LM_STUDIO_MODEL` if you want a stable explicit local model selection
- `AGENT_SESSION_STORE_PATH` for isolated runs or smoke tests

Useful local overrides:

```bash
export AGENT_SESSION_STORE_PATH=/tmp/synthex-sessions.json
export AGENT_SERVER_URL=http://127.0.0.1:8787
export VITE_AGENT_SERVER_URL=http://127.0.0.1:8787
```

Run the core surfaces:

```bash
pnpm --filter @synthex/agent-server dev
pnpm --filter @synthex/web-debugger dev
pnpm --filter @synthex/zed-adapter start
```

Required vs optional:

- required for core local runs:
  - `agent-server`
  - LM Studio or equivalent OpenAI-compatible local endpoint
- optional:
  - `web-debugger` for inspection and manual workflows
  - `zed-adapter` for ACP/editor integration
  - browser verification dependencies when exercising browser flows

Startup expectations:

- `agent-server` should expose `/health` and `/ready`
- `web-debugger` should load against `VITE_AGENT_SERVER_URL` or the default local server
- `zed-adapter` should answer an `initialize` request over stdio

## Rules

- Do not overbuild early
- Do not add features outside phase
- Do not hide logic in prompts
- Prefer simple, explicit code
- Keep files small

## Debugging

- Log everything
- Show tool calls
- Show model responses
- Track failures

### Session State Reset

- Agent-server now persists session state at `~/.synthex/agent-server/sessions.v1.json` by default.
- Override with `AGENT_SESSION_STORE_PATH` for isolated local runs/tests.
- To fully reset recovered session state:
  1. stop `agent-server`
  2. delete the state file
  3. restart `agent-server`

### Startup Expectations

- `agent-server` now prints:
  - `health` URL
  - `ready` URL
  - LM Studio target
  - session store path
- `GET /ready` is the quickest way to confirm runtime config and store health.
- Fastify request logging is off by default to reduce noise.
  Enable it with:

```bash
export SYNTHEX_HTTP_LOGS=true
```

## Testing

- Manual testing per phase
- Add automated tests later

### Verification Policy

- Verification behavior is now profile-driven (`investigation`, `bugfix`, `refactor`, `feature`, `test_fix`, `review`).
- Use unified verification output (`unifiedVerification`) as the primary status signal; raw terminal/browser results remain available for debugging.

### Troubleshooting

Port conflict on `8787`:

```bash
lsof -nP -iTCP:8787 -sTCP:LISTEN
PORT=8788 pnpm --filter @synthex/agent-server dev
```

Debugger cannot connect:

- confirm `agent-server` is running
- open `http://127.0.0.1:8787/health`
- set `VITE_AGENT_SERVER_URL` if needed

Zed adapter cannot connect:

- confirm `agent-server` is running
- set `AGENT_SERVER_URL`
- run `pnpm --filter @synthex/zed-adapter validate:stdio`

Docs/runtime alignment:

- README is the operator-facing quick start
- this guide is the contributor-facing runbook
- `docs/architecture/zed-integration.md` is the editor/adapter-specific setup reference
- `docs/releases/v1.0.0.md` is the release-facing summary

## Integration Order

1. Local agent works standalone
2. Then connect to Zed
3. Then refine UX
