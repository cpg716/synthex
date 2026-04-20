# Synthex v1.0.0

Synthex v1.0.0 is the first bounded local-first release of the project.

Synthex is built for repository-aware coding work where trust, inspectability, and operational boundaries matter. Instead of aiming for unrestricted autonomy, it focuses on a structured workflow:

- plan
- preview
- approve
- apply
- verify
- recover
- inspect

## What ships in v1

- workflow-aware planning and patch preview
- approval-gated apply with conflict-safe multi-file patching
- terminal and browser verification with unified status
- durable session persistence, recovery, timeline, and attempt history
- bounded refinement, remediation, focused re-preview, and file-scoped follow-up
- web debugger summaries, history filters, drill-down, and jump targets
- Zed ACP/external-agent integration through a local adapter/runtime path

## What makes Synthex different

Synthex is intentionally:

- local-first
- bounded
- governed
- inspectable

That means it does not try to be an open-ended autonomous system. The product is designed so approvals, verification, recovery, and debugging remain visible and understandable.

## Who it is for

Synthex v1.0.0 is a good fit for users who want:

- strong local control
- explicit approval boundaries
- governed apply behavior
- inspectable verification and recovery state
- a practical editor-facing path through Zed without forking the editor

## What is intentionally bounded in v1

- no unrestricted retry loops
- no cloud sync or hosted coordination layer
- no custom Zed fork
- no deep trace-subsection navigation yet
- browser verification still depends on local environment/tooling availability

## Where to begin

- quick start: [README.md](/Users/cpg/local-cursor/README.md)
- development/runtime guide: [DEVELOPMENT.md](/Users/cpg/local-cursor/DEVELOPMENT.md)
- release notes: [docs/releases/v1.0.0.md](/Users/cpg/local-cursor/docs/releases/v1.0.0.md)
- Zed integration notes: [docs/architecture/zed-integration.md](/Users/cpg/local-cursor/docs/architecture/zed-integration.md)

## Post-v1 areas

- deeper trace-to-trace and sub-step navigation
- richer Zed-native interaction surfaces
- more turnkey local stack launch and diagnostics
- broader packaging/distribution refinement
