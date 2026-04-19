# LANGUAGE INTELLIGENCE LAYER

## Purpose

Provide language-aware intelligence that complements the repo index:
- diagnostics
- symbol lookup
- references
- definitions
- type-aware context
- framework-aware signals such as Tailwind class intelligence

## Why it exists

Repo intelligence answers:
- what is in the repo?
- how is it connected?

Language intelligence answers:
- what is broken right now?
- what symbol is this?
- where is it defined or referenced?
- what does the language server know that static indexing alone does not?

## Responsibilities

- manage LSP/analyzer integrations
- ingest diagnostics
- expose symbol/reference queries
- surface framework-specific signals
- feed planner, executor, and verifier with live language-state data

## Initial providers

- TypeScript / JavaScript
- Python
- Rust
- Tailwind CSS
