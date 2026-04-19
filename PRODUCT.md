# PRODUCT SPECIFICATION

## Goal

Build a Cursor-class AI coding system, optimized for:

- Local LLMs
- Full autonomy with safeguards
- Deep repo awareness
- Reliable execution and verification
- A built-in control model for orchestration

## Target Experience

User flow:

1. Open project in Zed
2. Ask for a task
3. System:
   - understands repo
   - plans solution
   - executes using tools
   - edits code
   - verifies result
4. Shows:
   - plan
   - diffs
   - results
5. User approves or iterates

## Core Capabilities

### 1. Repo Intelligence
- Always-on understanding of codebase
- Symbol graph + summaries
- Semantic retrieval
- Git-aware context

### 2. Control Model Layer
- Task classification
- Prompt shaping
- Context pruning
- Retry strategy
- Safety pre-checks
- Output normalization


### 3. Language Intelligence
- LSP-backed diagnostics and symbol intelligence
- Type-aware and reference-aware retrieval
- Framework-aware signals such as Tailwind class intelligence

### 4. Agentic Execution
- Planner → Executor loop
- Multi-step reasoning
- Tool usage

### 5. Tool Ecosystem
- File system
- Search
- Git
- Terminal
- Browser

### 6. Safety System
- Tool governance
- Approval gates
- Risk classification
- Diff-first edits

### 7. Verification
- Tests
- Lints
- Logs
- Browser flows

### 8. Memory
- Task-level memory
- Attempt history
- Structured state

## Non-Goals

- Not a cloud-first system
- Not a simple chat assistant
- Not a “single prompt solves everything” tool

## Differentiators

- Local-first
- Repo intelligence (not prompt stuffing)
- Full autonomy with safeguards
- Verification-first workflow
- Small-model orchestration layer
- Language-aware retrieval and verification
- Modular architecture
