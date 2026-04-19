# SYSTEM ARCHITECTURE

## Overview

Zed  
→ Agent Adapter (ACP)  
→ Local Agent Server  
→ Control Model Layer  
→ Repo Intelligence  
→ Language Intelligence  
→ Tool Governor  
→ Tool Systems  
→ LM Studio Adapter  
→ LM Link  
→ Local Models  

## Components

### 1. Zed (Editor Shell)
- UI layer
- Agent panel
- Diff/approval surface

### 2. Agent Server
Core orchestrator:

- task intake
- context building
- planning
- execution
- tool routing
- memory
- result formatting

### 3. Control Model Layer
Fast, cheap, always-on orchestration support:
- task classification
- prompt building
- context pruning
- retry strategy
- safety checks
- output normalization

### 4. Repo Intelligence Layer
Persistent understanding:

- incremental indexing
- tree-sitter parsing
- symbol graph
- semantic chunks
- summaries
- embeddings-ready retrieval
- git awareness


### 5. Language Intelligence Layer
Live language-aware understanding:

- diagnostics
- symbol / definition / reference queries
- type-aware context
- framework-aware signals (for example Tailwind)
- linter / analyzer integration

### 6. Tool Governor
Policy enforcement:

- safe / moderate / risky / destructive
- approvals
- logging
- cancellation
- timeouts

### 7. Tool Systems

#### File + Search
- read_file
- grep
- semantic search

#### Git
- status
- diff

#### Terminal
- managed sessions
- background jobs
- logs

#### Browser
- Playwright MCP
- structured automation

### 8. LM Studio Adapter
Handles:

- API normalization
- streaming
- retries
- endpoint switching

Supports:
- /v1/chat/completions
- /v1/responses

### 9. Memory System
Structured:

- goals
- steps
- failures
- accepted changes

## Key Design Principles

- Context is curated, not dumped
- Edits are diff-based, not rewrite-based
- Tools are governed, not freeform
- Execution is iterative, not one-shot
- State is structured, not conversational
- Small-model orchestration reduces load on the main coding model
- Language servers and analyzers provide live truth beyond static indexing
