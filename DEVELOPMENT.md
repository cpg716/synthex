# DEVELOPMENT GUIDE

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

- Agent-server now persists session state at `~/.local-cursor/agent-server/sessions.v1.json` by default.
- Override with `AGENT_SESSION_STORE_PATH` for isolated local runs/tests.
- To fully reset recovered session state:
  1. stop `agent-server`
  2. delete the state file
  3. restart `agent-server`

## Testing

- Manual testing per phase
- Add automated tests later

### Verification Policy

- Verification behavior is now profile-driven (`investigation`, `bugfix`, `refactor`, `feature`, `test_fix`, `review`).
- Use unified verification output (`unifiedVerification`) as the primary status signal; raw terminal/browser results remain available for debugging.

## Integration Order

1. Local agent works standalone
2. Then connect to Zed
3. Then refine UX
