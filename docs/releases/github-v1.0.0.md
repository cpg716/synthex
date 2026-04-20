# Synthex v1.0.0

Synthex v1.0.0 is the first bounded local-first release of the product.

Synthex is built for repository-aware coding work where approvals, verification, recovery, and debugging stay visible instead of disappearing behind an opaque autonomous loop.

## Highlights

- Bounded planning and patch preview
- Approval-gated apply with governed write paths
- Terminal and browser verification
- Durable session persistence, recovery, timeline, and attempt history
- Control-model orchestration for workflow, refinement, and verification decisions
- Conflict-safe multi-file apply, remediation, focused re-preview, and file-scoped follow-up
- Web debugger with summaries, filtering, drill-down, and jump targets
- Zed ACP adapter/runtime integration with compact editor-facing summaries

## What Makes Synthex Different

Synthex is intentionally:

- local-first
- bounded
- governed
- inspectable

That means v1 focuses on explicit approvals, conflict-safe apply behavior, verification, durable history, and recovery rather than unrestricted autonomy.

## Quick Start / Where To Begin

- quick start and runtime commands: [README.md](/Users/cpg/local-cursor/README.md)
- release notes: [docs/releases/v1.0.0.md](/Users/cpg/local-cursor/docs/releases/v1.0.0.md)
- contributor/runtime guide: [DEVELOPMENT.md](/Users/cpg/local-cursor/DEVELOPMENT.md)
- Zed integration path: [docs/architecture/zed-integration.md](/Users/cpg/local-cursor/docs/architecture/zed-integration.md)

## What v1 Intentionally Does Not Do

Synthex v1 is intentionally bounded. It does not aim to be an unrestricted autonomous coding system.

Current boundaries include:

- no open-ended autonomous retry loops
- no cloud sync or hosted coordination layer
- no custom Zed fork
- no deep trace-subsection anchor navigation yet
- no heavy release automation or monorepo publishing tooling

## Best Fit

Synthex v1.0.0 is built for users who want:

- local-first operation
- explicit approval boundaries
- governed apply behavior
- inspectable verification, history, and recovery state

## Known Limitations / Post-v1 Areas

- deeper trace-to-trace and sub-step navigation
- richer Zed-native interaction surfaces
- more turnkey local stack launch and diagnostics
- broader packaging and distribution refinement
