# ARA-v4 — Architecture Evolution Design Brief

This document defines the architectural target for ARA-v4's evolution from a single-agent
chat app into a multi-capability agent platform. It serves as the reference target for all
future feature work.

**Status:** Design brief — awaiting implementation.
**Relation to AGENTS.md:** This document IS a §0 Design Brief, produced for the largest
architectural change in the project. Once implemented, AGENTS.md §1 and §2 must be updated
to reflect the new structure.

---

## 1. The Problem We're Solving

The current architecture has one shape:

```
User message → WebSocket → SessionManagerMachine → Pi SDK session.prompt() → LLM
```

Everything is inline. The sessionManagerMachine is a god actor. There is no interception
point between "user sends a message" and "LLM processes it." Every new feature (RAG, tools,
multi-agent, MCP) requires modifying this single path, which is exactly how the god machines
formed in the first place.

We need to restructure so that new capabilities PLUG IN rather than CUT IN.

---

## 2. Target Architecture

### 2.1 Actor Topology (Server-Side)

```
sessionRouterMachine (replaces sessionManagerMachine — routing only)
  │
  ├── Manages: client connections, routing table
  │
  └── Spawns per-conversation:
      │
      conversationMachine (owns ONE conversation's lifecycle)
        │
        ├── Owns: AgentSession, agent ref, conversation metadata
        ├── States: idle, streaming, error, disposed
        │
        └── Invokes on every user message:
            │
            pipelineActor (ordered middleware chain)
              │
              ┌─────────┼──────────┼──────────┐
              ▼         ▼          ▼          ▼
           [RAG]    [Tools]   [Agent]    [Custom]
           stage     stage     stage      stage
              │         │          │          │
              └─────────┼──────────┼──────────┘
                        ▼
              Augmented prompt → session.prompt()
```

### 2.2 Actor Topology (Client-Side)

```
chatRouterMachine (replaces chatMachine — routing only)
  │
  ├── Invokes: wsTransport (fromCallback — unchanged)
  │
  └── Spawns per-conversation:
      │
      conversationMachine (owns ONE conversation's UI state)
        │
        ├── Owns: messages, streaming state, agent info
        ├── States: idle, streaming, error
        └── Handles: SDK events for this conversation only
```

### 2.3 Key Principles

1. **sessionRouterMachine manages CONNECTIONS. It does NOT manage conversations.**
   It spawns conversationMachine actors and routes events to them. It holds no
   conversation state beyond a `Map<string, ActorRef>`.

2. **conversationMachine manages ONE conversation.** It owns the SDK session,
   handles messages, processes streaming events. It is self-contained and
   disposable — killing it cleans up everything for that conversation.

3. **pipelineActor is the extension point.** Each stage in the pipeline is a
   composable unit that can inspect, modify, or augment the prompt before it
   reaches the LLM. Stages are configured per-agent, not hardcoded.

4. **chatRouterMachine mirrors sessionRouterMachine.** Same decomposition on
   the client side — routing vs entity behavior.

---

## 3. The Pipeline Abstraction

This is the most important architectural addition. It replaces the current
"message goes straight to session.prompt()" with a composable middleware chain.

### 3.1 Pipeline Stage Interface

```ts
// src/lib/server/pipeline/types.ts

export interface PipelineContext {
  /** The user's original message text */
  message: string;

  /** Images attached to the message */
  images?: ImageContent[];

  /** The agent name for this conversation */
  agent: string | null;

  /** The SDK session this pipeline runs against */
  session: AgentSession;

  /** Accumulated context additions from prior stages */
  augmentations: PipelineAugmentation[];

  /** Metadata that stages can read/write */
  metadata: Record<string, unknown>;
}

export interface PipelineAugmentation {
  /** Which stage produced this */
  source: string;

  /** The type of augmentation */
  type: 'system_append' | 'context_inject' | 'tool_result' | 'redirect';

  /** The content to inject */
  content: string;

  /** Priority — lower numbers injected first */
  priority: number;
}

export interface PipelineStage {
  /** Unique identifier for this stage */
  name: string;

  /**
   * Process the pipeline context. Return a modified context to pass
   * to the next stage. Return null to abort the pipeline.
   *
   * This is pure transformation — no side effects.
   */
  process(ctx: PipelineContext): PipelineContext | null;

  /**
   * Execute side effects after the pipeline resolves.
   * Called in order after all stages have processed.
   * Used for: logging, telemetry, cache writes.
   */
  afterEffect?(ctx: PipelineContext): void;
}

export interface PipelineDefinition {
  /** Ordered list of stages to execute */
  stages: PipelineStage[];

  /** What to do if a stage returns null */
  onAbort: 'skip' | 'error' | 'passthrough';
}
```

### 3.2 Pipeline Execution

```ts
// src/lib/server/pipeline/executor.ts

export function executePipeline(
  definition: PipelineDefinition,
  ctx: PipelineContext,
): PipelineContext | null {
  let current = ctx;

  for (const stage of definition.stages) {
    const result = stage.process(current);
    if (result === null) {
      switch (definition.onAbort) {
        case 'skip':   continue;
        case 'error':  return null;
        case 'passthrough': return current;
      }
    }
    current = result;
  }

  // Run after-effects in order
  for (const stage of definition.stages) {
    stage.afterEffect?.(current);
  }

  return current;
}
```

### 3.3 How Augmentations Reach the LLM

The pipeline produces a `PipelineContext` with accumulated `augmentations`.
The conversationMachine's send-message handler assembles these into the final
prompt call:

```ts
// Inside conversationMachine — effectSendMessage action
effectSendMessage: ({ context }) => {
  const pipeline = resolvePipeline(context.agent);
  const ctx: PipelineContext = {
    message: pendingMessage,
    agent: context.agent,
    session: context.session,
    augmentations: [],
    metadata: {},
  };

  const result = executePipeline(pipeline, ctx);
  if (!result) return; // pipeline aborted

  // Assemble augmentations into the prompt
  const systemAugments = result.augmentations
    .filter(a => a.type === 'system_append')
    .sort((a, b) => a.priority - b.priority)
    .map(a => a.content)
    .join('\n\n');

  context.session.prompt(result.message, {
    // Augmentations are injected via the before_agent_start hook,
    // which reads accumulated pipeline output from the session metadata.
    // This reuses the existing extension mechanism — no Pi SDK changes needed.
  });
}
```

---

## 4. Feature Implementation as Pipeline Stages

This is where the architecture pays off. Each future feature is a pipeline stage
or a set of stages — not a modification to core machines.

### 4.1 RAG as a Pipeline Stage

```ts
// src/lib/server/pipeline/stages/ragRetrieval.ts

export const ragRetrievalStage: PipelineStage = {
  name: 'rag-retrieval',

  process(ctx: PipelineContext): PipelineContext {
    // 1. Embed the user's message
    // 2. Query the vector store
    // 3. Add retrieved chunks as a context_inject augmentation

    const retrieved = queryVectorStore(ctx.message);

    return {
      ...ctx,
      augmentations: [
        ...ctx.augmentations,
        {
          source: 'rag-retrieval',
          type: 'context_inject',
          content: formatRetrievedContext(retrieved),
          priority: 10,
        },
      ],
    };
  },
};
```

New files needed:
```
src/lib/server/pipeline/stages/ragRetrieval.ts
src/lib/server/rag/
  ├── vectorStore.ts          ← Embedding storage & retrieval
  ├── documentIngester.ts     ← Document processing pipeline
  ├── embeddingEngine.ts      ← Embedding generation
  └── types.ts
```

**Core machines touched: ZERO.** RAG plugs into the pipeline via agent configuration.

### 4.2 Multi-Agent Orchestration as Pipeline Stages

```ts
// src/lib/server/pipeline/stages/agentRouter.ts

export const agentRouterStage: PipelineStage = {
  name: 'agent-router',

  process(ctx: PipelineContext): PipelineContext {
    // 1. Inspect the message to determine which agent should handle it
    // 2. If different from current agent, produce a redirect augmentation
    // 3. If collaborative, produce context from other agents

    const targetAgent = routeToAgent(ctx.message, ctx.metadata);

    if (targetAgent && targetAgent !== ctx.agent) {
      return {
        ...ctx,
        agent: targetAgent,
        augmentations: [
          ...ctx.augmentations,
          {
            source: 'agent-router',
            type: 'redirect',
            content: `Routing to ${targetAgent}`,
            priority: 0, // highest priority — processed first
          },
        ],
      };
    }

    return ctx;
  },
};
```

New files needed:
```
src/lib/server/pipeline/stages/agentRouter.ts
src/lib/server/orchestration/
  ├── agentRegistry.ts        ← Agent discovery, capabilities, interfaces
  ├── orchestrator.ts         ← Orchestration patterns (sequential, parallel, etc.)
  ├── contextSharing.ts       ← Inter-agent context passing
  └── types.ts
```

**Core machines touched: ZERO.** Agent routing is a pipeline stage.

### 4.3 External Tools as Pipeline Stages

```ts
// src/lib/server/pipeline/stages/toolExecution.ts

export const toolExecutionStage: PipelineStage = {
  name: 'tool-execution',

  process(ctx: PipelineContext): PipelineContext {
    // 1. Check if the agent has pre-tool steps (e.g., tool selection)
    // 2. This stage primarily works via afterEffect for async tool calls
    // 3. Tool results from previous turns are injected as augmentations

    return ctx;
  },

  afterEffect(ctx: PipelineContext): void {
    // Log tool usage for analytics
    logToolUsage(ctx);
  },
};
```

Tool execution is fundamentally handled by the Pi SDK session itself — tools
are configured at session creation. The pipeline stage handles:
- Pre-execution logic (approval flows, context assembly)
- Post-execution logic (logging, result caching)
- Dynamic tool registration per agent

New files needed:
```
src/lib/server/pipeline/stages/toolExecution.ts
src/lib/server/tools/
  ├── registry.ts             ← Dynamic tool discovery & registration
  ├── permissions.ts          ← Tool-level access control
  └── types.ts
```

**Core machines touched: ZERO.** Tools plug into the pipeline and session creation.

### 4.4 MCP as a Pipeline Stage

```ts
// src/lib/server/pipeline/stages/mcpAdapter.ts

export const mcpAdapterStage: PipelineStage = {
  name: 'mcp-adapter',

  process(ctx: PipelineContext): PipelineContext {
    // 1. Query MCP servers for relevant context
    // 2. Inject MCP-provided resources as augmentations

    const mcpContext = queryMcpServers(ctx.message, ctx.agent);

    return {
      ...ctx,
      augmentations: [
        ...ctx.augmentations,
        {
          source: 'mcp-adapter',
          type: 'context_inject',
          content: mcpContext,
          priority: 20,
        },
      ],
    };
  },
};
```

New files needed:
```
src/lib/server/pipeline/stages/mcpAdapter.ts
src/lib/server/mcp/
  ├── client.ts               ← MCP client implementation
  ├── discovery.ts            ← Server discovery
  ├── protocol.ts             ← MCP protocol types
  └── types.ts
```

**Core machines touched: ZERO.** MCP is a pipeline stage.

---

## 5. Pipeline Configuration Per Agent

Pipelines are not hardcoded — they're configured in the agent's AGENT.yaml:

```yaml
# ~/.pi/agent/agents/rag-assistant/AGENT.yaml
name: rag-assistant
category: assistants
description: RAG-powered assistant for document Q&A

# Pipeline stages for this agent (executed in order)
pipeline:
  stages:
    - name: rag-retrieval
      config:
        topK: 5
        similarityThreshold: 0.7
        vectorStore: documents
    - name: agent-system-prompt  # always present — injects SYSTEM.md

resources:
  knowledge:
    - ./knowledge/*.md
```

```yaml
# ~/.pi/agent/agents/orchestrator/AGENT.yaml
name: orchestrator
category: orchestration
description: Routes messages to specialized agents

pipeline:
  stages:
    - name: agent-router
      config:
        strategy: classification
        agents:
          - code-expert
          - research-agent
          - rag-assistant
    - name: agent-system-prompt
```

The pipeline resolver reads this configuration at conversation creation time:

```ts
// src/lib/server/pipeline/resolver.ts

export function resolvePipeline(agentName: string | null): PipelineDefinition {
  const stages: PipelineStage[] = [];

  // Always include system prompt injection
  stages.push(systemPromptStage);

  if (!agentName) {
    return { stages, onAbort: 'error' };
  }

  const config = loadAgentPipelineConfig(agentName);

  for (const stageConfig of config.stages) {
    const stage = stageRegistry.get(stageConfig.name);
    if (stage) {
      stages.push(configureStage(stage, stageConfig.config));
    }
  }

  return { stages, onAbort: 'error' };
}
```

---

## 6. Decomposition: Current → Target

### 6.1 Server-Side Decomposition

```
CURRENT:                              TARGET:

sessionManagerMachine                  sessionRouterMachine
  ├── 12 event types                    ├── CLIENT_CONNECTED / DISCONNECTED
  ├── ~20 named actions                 ├── ROUTE_TO_CONVERSATION
  ├── ~480 lines                        ├── SPAWN_CONVERSATION
  ├── Manages everything                └── ~80 lines (routing only)
  └── WeakMap hack                      
                                       conversationMachine (per-conv child)
                                         ├── SEND_MESSAGE / ABORT / SET_AGENT
                                         ├── States: idle, streaming, error, disposed
                                         ├── Invokes: pipelineActor
                                         ├── Owns: AgentSession, agent ref
                                         └── ~120 lines
                                       
                                       pipelineActor (invoked per-message)
                                         ├── Executes ordered stages
                                         ├── Returns augmented context
                                         └── ~30 lines
```

### 6.2 Client-Side Decomposition

```
CURRENT:                              TARGET:

chatMachine                            chatRouterMachine
  ├── ~15 event types                   ├── Invokes wsTransport
  ├── ~30 named actions                 ├── Spawns conversationMachine per conv
  ├── ~500 lines                        ├── Owns: connection state, active ID
  ├── Single streaming state            └── ~100 lines
                                       
                                       conversationMachine (per-conv child)
                                         ├── Handles SDK events for this conv only
                                         ├── States: idle, streaming, error
                                         ├── Owns: messages, streaming state
                                         └── ~100 lines
```

### 6.3 Business Logic Extraction

```
FROM sessionManagerMachine.ts:         TO:
  - sdkMessagesToDisplayMessages()     → src/lib/shared/displayMapper.ts
  - deriveTitle()                      → src/lib/shared/displayMapper.ts
  - registerConversation()             → src/lib/server/conversationFactory.ts
  - createSdkSession()                 → src/lib/server/sessionFactory.ts

FROM chatMachine.ts:                   TO:
  - applyKnownSdkEvent()               → src/lib/shared/conversationReducer.ts
  - applySdkEvent()                    → src/lib/shared/conversationReducer.ts
```

---

## 7. File Map After Decomposition

```
src/
├── hooks.server.ts
├── lib/
│   ├── server/
│   │   ├── agents.ts                        ← Agent discovery (expanded: pipeline config)
│   │   ├── websocket.ts                     ← WS handler (simplified: routes to router)
│   │   ├── sessionFactory.ts                ← NEW: SDK session creation logic
│   │   ├── conversationFactory.ts           ← NEW: conversation creation logic
│   │   ├── machines/
│   │   │   ├── sessionRouterMachine.ts       ← NEW: replaces sessionManagerMachine
│   │   │   ├── conversationMachine.ts        ← NEW: per-conversation child actor
│   │   │   ├── historyMachine.ts             ← Unchanged
│   │   │   └── index.ts
│   │   ├── pipeline/
│   │   │   ├── types.ts                      ← NEW: PipelineContext, PipelineStage, etc.
│   │   │   ├── executor.ts                   ← NEW: pipeline execution engine
│   │   │   ├── resolver.ts                   ← NEW: resolves pipeline from agent config
│   │   │   ├── stageRegistry.ts              ← NEW: global stage registry
│   │   │   └── stages/
│   │   │       └── systemPrompt.ts           ← NEW: default stage (current behavior)
│   │   ├── rag/                              ← FUTURE: RAG feature module
│   │   ├── orchestration/                    ← FUTURE: multi-agent module
│   │   ├── tools/                            ← FUTURE: external tools module
│   │   └── mcp/                              ← FUTURE: MCP module
│   ├── client/
│   │   ├── machines/
│   │   │   ├── chatRouterMachine.ts          ← NEW: replaces chatMachine
│   │   │   ├── conversationMachine.ts        ← NEW: per-conversation child actor
│   │   │   ├── appMachine.ts                 ← Unchanged
│   │   │   └── index.ts
│   │   ├── stores/
│   │   │   ├── chatStore.ts                  ← Updated: works with router
│   │   │   └── appStore.ts                   ← Unchanged
│   │   ├── components/                       ← Unchanged structure
│   │   └── utils.ts
│   └── shared/
│       ├── types/                            ← Unchanged + new pipeline types
│       │   ├── events.ts
│       │   ├── conversation.ts
│       │   ├── sdk.ts
│       │   ├── pipeline.ts                   ← NEW: shared pipeline types
│       │   └── index.ts
│       ├── conversationReducer.ts            ← NEW: extracted from chatMachine
│       └── displayMapper.ts                  ← NEW: extracted from sessionManagerMachine
└── routes/                                   ← Unchanged
```

---

## 8. Implementation Phases

### Phase 1: Extract Business Logic (Low risk, high clarity)

Extract pure functions from machines into separate files. No behavioral changes.
Just moves code to the correct locations per §4.2.

Files created:
- `src/lib/shared/displayMapper.ts`
- `src/lib/shared/conversationReducer.ts`
- `src/lib/server/conversationFactory.ts`
- `src/lib/server/sessionFactory.ts`

Files modified:
- `sessionManagerMachine.ts` — imports from extracted files
- `chatMachine.ts` — imports from extracted files

### Phase 2: Decompose Server God Machine (Medium risk)

Replace sessionManagerMachine with sessionRouterMachine + conversationMachine.
Each conversation becomes a child actor.

Files created:
- `src/lib/server/machines/sessionRouterMachine.ts`
- `src/lib/server/machines/conversationMachine.ts`

Files removed:
- `src/lib/server/machines/sessionManagerMachine.ts`

Files modified:
- `src/lib/server/websocket.ts` — sends events to router instead
- `src/lib/shared/types/events.ts` — updated event types

### Phase 3: Decompose Client God Machine (Medium risk)

Replace chatMachine with chatRouterMachine + conversationMachine.
Each conversation gets its own streaming state.

Files created:
- `src/lib/client/machines/chatRouterMachine.ts`
- `src/lib/client/machines/conversationMachine.ts`

Files removed:
- `src/lib/client/machines/chatMachine.ts`

Files modified:
- `src/lib/client/stores/chatStore.ts` — works with router
- `src/lib/shared/types/events.ts` — updated event types

### Phase 4: Introduce Pipeline Abstraction (Medium risk)

Create the pipeline executor, types, and default system-prompt stage.
Wire it into conversationMachine's send-message flow.

Files created:
- `src/lib/server/pipeline/types.ts`
- `src/lib/server/pipeline/executor.ts`
- `src/lib/server/pipeline/resolver.ts`
- `src/lib/server/pipeline/stageRegistry.ts`
- `src/lib/server/pipeline/stages/systemPrompt.ts`

Files modified:
- `src/lib/server/machines/conversationMachine.ts` — uses pipeline for send
- `src/lib/server/agents.ts` — reads pipeline config from AGENT.yaml

### Phase 5: Feature Modules (Each is independent)

Once Phases 1-4 are complete, each feature is an isolated addition:

| Feature | New Files | Core Machines Modified |
|---|---|---|
| RAG | `server/rag/` + pipeline stage | **ZERO** |
| Multi-Agent | `server/orchestration/` + pipeline stage | **ZERO** |
| External Tools | `server/tools/` + pipeline stage | **ZERO** |
| MCP | `server/mcp/` + pipeline stage | **ZERO** |

---

## 9. What This Preserves

- **All existing UI components** — unchanged. They read from stores, which read from machines.
- **WebSocket protocol** — unchanged at the message level. ClientMessage/ServerMessage types stay the same.
- **Pi SDK integration** — unchanged. Session creation just moves to sessionFactory.
- **Agent discovery** — unchanged. Just gains pipeline config reading.
- **The `before_agent_start` hook** — stays as the mechanism for injecting system prompts. The pipeline's systemPromptStage produces the same result.

## 10. What This Enables

- **RAG** — pipeline stage + vector store module. No core changes.
- **Multi-agent** — pipeline stage + orchestration module. No core changes.
- **External tools** — pipeline stage + tool registry. No core changes.
- **MCP** — pipeline stage + MCP client. No core changes.
- **Per-conversation streaming** — each conversationMachine has its own streaming state.
- **Parallel conversations** — child actors process independently.
- **No more WeakMap hack** — agent ref lives in conversationMachine context.
- **No more module-level mutable state** — everything inside actors.
- **Testable business logic** — pure functions in shared modules, no XState dependency.
