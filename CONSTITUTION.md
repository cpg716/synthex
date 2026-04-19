# CONSTITUTION

This project builds a local-first Cursor-class coding agent optimized for:
- Zed as the editor shell
- LM Studio + LM Link as the inference backend
- local LLMs only
- repo intelligence as persistent codebase memory
- full autonomy with safeguards
- managed terminal and browser control
- MCP-native tools and resources
- a dedicated small control model layer

Non-negotiable rules:

1. Do not fork Zed initially.
   Use Zed as the editor shell through ACP / external-agent integration first.
   Fork only if a concrete, documented blocker requires it.

2. Do not build a toy.
   Every implementation must be production-oriented, typed, logged, and testable.

3. Do not rely on giant prompt context as repo memory.
   Repo understanding must come from the repo intelligence layer.

4. Do not allow unrestricted agent actions.
   All tools must go through a tool governor with risk levels and approvals.

5. Do not rewrite large files by default.
   Prefer patch-based edits and diff-first workflows.

6. Do not build broad scaffolding without vertical slices.
   Every phase must produce a runnable, demonstrable feature.

7. Do not hide state in chat transcripts.
   Task/session memory must be structured.

8. The product must support:
   - LM Studio OpenAI-compatible endpoints
   - /v1/chat/completions
   - /v1/responses
   - LM Link remote inference
   - Playwright MCP browser control
   - Ghostty-backed terminal workflows

9. The control model is a first-class subsystem.
   It must be used for orchestration tasks like task classification, prompt building, context pruning,
   retry strategy, safety pre-checks, and output normalization.

10. Every phase must end with:
   - what works
   - what is incomplete
   - exact run instructions
   - next highest-value step

11. Prefer maintainable code over clever code.
