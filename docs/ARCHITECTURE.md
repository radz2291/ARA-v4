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

Everything is inline. The sessionManagerMachine is a god actor. Every new feature
(RAG, tools, multi-agent, MCP) would require modifying this single path, which is
exactly how the god machines formed in the first place.

We need to restructure so that new capabilities PLUG IN rather than CUT IN.

---

## 2. Key Architectural Decision: Use Pi Extensions, Not a Custom Pipeline

ARA already uses Pi's extension system. This line in `sessionManagerMachine.ts` is a
Pi extension hook:

```ts
pi.on('before_agent_start', (event) => {
  return { systemPrompt: event.systemPrompt + '\n\n' + systemPrompt };
});
```

Pi provides event hooks and API methods that together form a complete middleware layer:

**Event hooks** (react to lifecycle events, can block/modify):

| Pi Event | What It Does | ARA Feature It Enables |
|---|---|---|
| `before_agent_start` | Modify system prompt before LLM starts | Agent prompt injection (already using) |
| `context` | Modify messages before each LLM call | RAG context injection |
| `input` | Intercept or transform user input | Input routing, preprocessing |
| `tool_call` | Block or modify tool execution | Tool permissions, approval flows |
| `tool_result` | Modify tool results after execution | Result post-processing |

**API methods** (proactive capabilities, called during setup or at runtime):

| Pi Method | What It Does | ARA Feature It Enables |
|---|---|---|
| `pi.registerTool()` | Add custom tools the LLM can call | External tools, RAG search tool |
| `pi.sendMessage()` | Inject messages into conversation | Multi-agent context passing |
| `pi.sendUserMessage()` | Send a user message that triggers a turn | Agent-to-agent handoff |

ARA will NOT build its own pipeline abstraction. Instead, each feature module implements
a Pi extension factory. The conversationMachine configures which extensions load per agent.
Pi handles the middleware chain, event ordering, and context passing.

**Why not a custom pipeline:**
- Pi already provides hook chaining, ordering, blocking, and transformation
- A custom pipeline would duplicate Pi's extension system — two middleware chains in one process
- §4.2 of AGENTS.md says: don't duplicate what the platform provides
- Less code to build, test, and maintain

---

## 3. Target Architecture

### 3.1 Actor Topology (Server-Side)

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
        └── Session is created with Pi extensions configured per agent:
            │
            Pi SDK Session (Pi's own event middleware)
              ├── before_agent_start → agent system prompt injection
              ├── before_agent_start → RAG context injection (when configured)
              ├── context → message augmentation (when configured)
              ├── pi.registerTool() → custom tools (when configured)
              ├── tool_call → tool permissions (when configured)
              └── pi.sendMessage() → multi-agent handoff (when configured)
```

### 3.2 Actor Topology (Client-Side)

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

### 3.3 Key Principles

1. **sessionRouterMachine manages CONNECTIONS. It does NOT manage conversations.**
   It spawns conversationMachine actors and routes events to them. It holds no
   conversation state beyond a `Map<string, ActorRef>`.

2. **conversationMachine manages ONE conversation.** It owns the SDK session,
   handles messages, processes streaming events. It is self-contained and
   disposable — killing it cleans up everything for that conversation.

3. **Pi extensions are the composition mechanism.** Feature modules implement
   Pi extension factories. The session factory composes extensions per agent
   based on AGENT.yaml config. Pi handles the middleware execution.

4. **Extensions are composed at session creation, not per-turn.** Extension factories
   are assembled once by `buildExtensionsForAgent()` when the session is created. Agent
   switching mid-conversation does NOT reload extensions — instead, each extension reads
   from a mutable ref (the existing `agentRef` pattern) and becomes a no-op when its
   feature is not configured for the current agent. If a user switches to an agent with
   fundamentally different extension requirements, a new conversation should be created.

5. **chatRouterMachine mirrors sessionRouterMachine.** Same decomposition on
   the client side — routing vs entity behavior.

---

## 4. The Session Factory Pattern

The session factory replaces the current `createSdkSession()` function. It composes
Pi extensions dynamically based on the agent's configuration.

### 4.1 Extension Factory Interface

Each feature module exports a function that returns a Pi extension factory:

```ts
// src/lib/server/rag/extension.ts

import type { ExtensionAPI } from '@mariozechner/pi-coding-agent';

export function createRagExtension(config: RagConfig) {
  return (pi: ExtensionAPI): void => {
    // Hook into Pi's before_agent_start to inject retrieved context
    pi.on('before_agent_start', async (event) => {
      const results = await queryVectorStore(event.prompt, config);

      return {
        systemPrompt: event.systemPrompt + '\n\n## Retrieved Context:\n' + results,
      };
    });

    // Register a custom tool so the LLM can search on demand
    pi.registerTool({
      name: 'search_documents',
      label: 'Search Documents',
      description: 'Search the document knowledge base',
      parameters: Type.Object({ query: Type.String() }),
      async execute(toolCallId, params, signal) {
        const results = await queryVectorStore(params.query, config);
        return {
          content: [{ type: 'text', text: formatResults(results) }],
          details: {},
        };
      },
    });
  };
}
```

### 4.2 Session Factory

Composes extensions based on agent configuration:

```ts
// src/lib/server/sessionFactory.ts

import type { ExtensionFactory } from '@mariozechner/pi-coding-agent';

export async function createConfiguredSession(agentName: string | null): Promise<AgentSession> {
  const extensions = buildExtensionsForAgent(agentName);

  const loader = new DefaultResourceLoader({
    cwd: process.cwd(),
    extensionFactories: extensions,
  });
  await loader.reload();

  const { session } = await createAgentSession({
    sessionManager: PiSessionManager.create(process.cwd()),
    authStorage: AuthStorage.create(),
    modelRegistry: new ModelRegistry(AuthStorage.create()),
    resourceLoader: loader,
  });

  return session;
}

function buildExtensionsForAgent(agentName: string | null): ExtensionFactory[] {
  // Always include the agent system prompt injection (current behavior)
  const extensions = [agentSystemPromptExtension(agentName)];

  if (!agentName) return extensions;

  const config = loadAgentConfig(agentName);

  // Dynamically add feature extensions based on agent config
  if (config.rag)           extensions.push(createRagExtension(config.rag));
  if (config.tools)         extensions.push(createToolsExtension(config.tools));
  if (config.mcp)           extensions.push(createMcpExtension(config.mcp));
  if (config.orchestration) extensions.push(createOrchestrationExtension(config.orchestration));

  return extensions;
}
```

### 4.3 Agent Configuration

Extensions are configured per-agent in AGENT.yaml:

```yaml
# ~/.pi/agent/agents/rag-assistant/AGENT.yaml
name: rag-assistant
category: assistants
description: RAG-powered assistant for document Q&A

# Feature configuration — each section activates a Pi extension
features:
  rag:
    vectorStore: documents
    topK: 5
    similarityThreshold: 0.7
```

```yaml
# ~/.pi/agent/agents/orchestrator/AGENT.yaml
name: orchestrator
category: orchestration
description: Routes messages to specialized agents

features:
  orchestration:
    strategy: classification
    agents:
      - code-expert
      - research-agent
      - rag-assistant
```

```yaml
# ~/.pi/agent/agents/default/AGENT.yaml
# An agent with no features — just a system prompt
name: default
category: general
description: General-purpose assistant
# No features key → only system prompt injection
```

The agent discovery module (`agents.ts`) gains the ability to read this config:

```ts
// src/lib/server/agents.ts — addition to existing AgentConfig type

export interface AgentConfig {
  name: string;
  category: string;
  description: string;
  provider?: string;
  model?: string;
  thinkingLevel?: string;
  tools?: string[];
  context?: string[];
  resources?: { skills?: string[]; protocols?: string[]; knowledge?: string[] };
  features?: Record<string, Record<string, unknown>>;  // ← NEW
}
```

---

## 5. Feature Implementation as Pi Extensions

Each future feature is a self-contained module that exports a Pi extension factory.
The session factory composes them. Core machines are never modified.

### 5.1 RAG

```ts
// src/lib/server/rag/extension.ts

export function createRagExtension(config: RagConfig): ExtensionFactory {
  return (pi: ExtensionAPI): void => {
    pi.on('before_agent_start', async (event) => {
      const results = await queryVectorStore(event.prompt, config);

      return {
        systemPrompt: event.systemPrompt + '\n\n## Retrieved Context:\n' + results,
      };
    });

    pi.registerTool({
      name: 'search_documents',
      label: 'Search Documents',
      description: 'Search the document knowledge base for relevant information',
      parameters: Type.Object({
        query: Type.String({ description: 'Search query' }),
      }),
      async execute(toolCallId, params, signal) {
        const results = await queryVectorStore(params.query, config);
        return {
          content: [{ type: 'text', text: formatResults(results) }],
          details: {},
        };
      },
    });
  };
}
```

New files:
```
src/lib/server/rag/
  ├── extension.ts              ← Pi extension factory
  ├── vectorStore.ts            ← Embedding storage & retrieval
  ├── documentIngester.ts       ← Document processing pipeline
  ├── embeddingEngine.ts        ← Embedding generation
  └── types.ts                  ← RAG-specific types
```

Modified existing files: `sessionFactory.ts` (+1 line in buildExtensionsForAgent)
Core machines touched: **ZERO**

### 5.2 Multi-Agent Orchestration

```ts
// src/lib/server/orchestration/extension.ts

export function createOrchestrationExtension(config: OrchestrationConfig): ExtensionFactory {
  return (pi: ExtensionAPI): void => {
    pi.on('before_agent_start', async (event) => {
      // Classify the message to determine the best agent
      const targetAgent = classifyMessage(event.prompt, config);

      if (targetAgent && targetAgent !== config.currentAgent) {
        // Inject routing context so the current agent knows about the handoff
        return {
          systemPrompt: event.systemPrompt + '\n\n' +
            `## Orchestration Note\n` +
            `This query is best handled by ${targetAgent}. ` +
            `If you cannot fully address it, say so clearly.`,
        };
      }
    });

    pi.registerTool({
      name: 'delegate_to_agent',
      label: 'Delegate to Agent',
      description: 'Delegate a task to a specialized agent',
      parameters: Type.Object({
        agent: Type.String({ description: 'Agent name to delegate to' }),
        task: Type.String({ description: 'Task description for the agent' }),
      }),
      async execute(toolCallId, params, signal) {
        // Queue the delegated task as a follow-up message
        // with the target agent's extension loaded
        return {
          content: [{ type: 'text', text: `Delegated to ${params.agent}: ${params.task}` }],
          details: { delegated: true, agent: params.agent },
        };
      },
    });
  };
}
```

New files:
```
src/lib/server/orchestration/
  ├── extension.ts              ← Pi extension factory
  ├── agentRegistry.ts          ← Agent discovery, capabilities, interfaces
  ├── classifier.ts             ← Message classification / routing logic
  ├── contextSharing.ts         ← Inter-agent context passing
  └── types.ts
```

Modified existing files: `sessionFactory.ts` (+1 line)
Core machines touched: **ZERO**

### 5.3 External Tools

```ts
// src/lib/server/tools/extension.ts

export function createToolsExtension(config: ToolsConfig): ExtensionFactory {
  return (pi: ExtensionAPI): void => {
    // Register each configured tool
    for (const toolDef of config.tools) {
      pi.registerTool({
        name: toolDef.name,
        label: toolDef.label,
        description: toolDef.description,
        parameters: toolDef.parameters,
        async execute(toolCallId, params, signal) {
          // Execute via the tool adapter (handles sandboxing, timeout, etc.)
          const result = await executeTool(toolDef, params, { signal });
          return {
            content: [{ type: 'text', text: result.output }],
            details: result.metadata,
          };
        },
      });
    }

    // Optional: gate tool calls through approval flow
    pi.on('tool_call', async (event) => {
      if (isHighRisk(event.toolName, event.input)) {
        // Could broadcast to client for user approval
        // For now, log and allow
        console.log(`[Tools] High-risk tool call: ${event.toolName}`);
      }
    });
  };
}
```

New files:
```
src/lib/server/tools/
  ├── extension.ts              ← Pi extension factory
  ├── registry.ts               ← Tool discovery from config
  ├── executor.ts               ← Tool execution with sandboxing/timeout
  ├── permissions.ts            ← Risk classification and approval flows
  └── types.ts
```

Modified existing files: `sessionFactory.ts` (+1 line)
Core machines touched: **ZERO**

### 5.4 MCP

```ts
// src/lib/server/mcp/extension.ts

export function createMcpExtension(config: McpConfig): ExtensionFactory {
  return (pi: ExtensionAPI): void => {
    const client = createMcpClient(config);

    pi.on('before_agent_start', async (event) => {
      // Query MCP servers for resources relevant to the prompt
      const resources = await client.queryResources(event.prompt);

      if (resources.length > 0) {
        return {
          systemPrompt: event.systemPrompt + '\n\n## MCP Resources:\n' + formatResources(resources),
        };
      }
    });

    // Register MCP server tools as Pi tools
    const serverTools = await client.listTools();
    for (const tool of serverTools) {
      pi.registerTool({
        name: `mcp_${tool.name}`,
        label: tool.name,
        description: tool.description,
        parameters: tool.inputSchema,
        async execute(toolCallId, params, signal) {
          const result = await client.callTool(tool.name, params, signal);
          return {
            content: [{ type: 'text', text: result }],
            details: {},
          };
        },
      });
    }
  };
}
```

New files:
```
src/lib/server/mcp/
  ├── extension.ts              ← Pi extension factory
  ├── client.ts                 ← MCP client implementation
  ├── discovery.ts              ← MCP server discovery
  ├── protocol.ts               ← MCP protocol types
  └── types.ts
```

Modified existing files: `sessionFactory.ts` (+1 line)
Core machines touched: **ZERO**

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
                                         ├── Owns: AgentSession, agent ref (in context)
                                         └── ~120 lines

Feature modules (independent):
  rag/extension.ts         → Pi extension factory
  orchestration/extension  → Pi extension factory
  tools/extension.ts       → Pi extension factory
  mcp/extension.ts         → Pi extension factory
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
│   │   ├── agents.ts                        ← Agent discovery (expanded: features config)
│   │   ├── websocket.ts                     ← WS handler (simplified: routes to router)
│   │   ├── sessionFactory.ts                ← NEW: composes Pi extensions per agent
│   │   ├── conversationFactory.ts           ← NEW: conversation creation logic
│   │   ├── machines/
│   │   │   ├── sessionRouterMachine.ts       ← NEW: replaces sessionManagerMachine
│   │   │   ├── conversationMachine.ts        ← NEW: per-conversation child actor
│   │   │   ├── historyMachine.ts             ← Unchanged
│   │   │   └── index.ts
│   │   ├── rag/                              ← FUTURE: RAG feature module
│   │   │   ├── extension.ts
│   │   │   ├── vectorStore.ts
│   │   │   ├── documentIngester.ts
│   │   │   ├── embeddingEngine.ts
│   │   │   └── types.ts
│   │   ├── orchestration/                    ← FUTURE: multi-agent module
│   │   │   ├── extension.ts
│   │   │   ├── agentRegistry.ts
│   │   │   ├── classifier.ts
│   │   │   ├── contextSharing.ts
│   │   │   └── types.ts
│   │   ├── tools/                            ← FUTURE: external tools module
│   │   │   ├── extension.ts
│   │   │   ├── registry.ts
│   │   │   ├── executor.ts
│   │   │   ├── permissions.ts
│   │   │   └── types.ts
│   │   └── mcp/                              ← FUTURE: MCP module
│   │       ├── extension.ts
│   │       ├── client.ts
│   │       ├── discovery.ts
│   │       ├── protocol.ts
│   │       └── types.ts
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
│       ├── types/                            ← Unchanged
│       │   ├── events.ts
│       │   ├── conversation.ts
│       │   ├── sdk.ts
│       │   └── index.ts
│       ├── conversationReducer.ts            ← NEW: extracted from chatMachine
│       └── displayMapper.ts                  ← NEW: extracted from sessionManagerMachine
└── routes/                                   ← Unchanged
```

Note: No `pipeline/` directory. Pi's extension system IS the pipeline.

---

## 8. Implementation Phases

### Phase 1: Extract Business Logic (Low risk, high clarity)

Extract pure functions from machines into separate files. No behavioral changes.
Just moves code to the correct locations per AGENTS.md §4.2.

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
Each conversation becomes a child actor. The WeakMap hack is eliminated —
agent ref lives in conversationMachine's context.

Files created:
- `src/lib/server/machines/sessionRouterMachine.ts`
- `src/lib/server/machines/conversationMachine.ts`

Files removed:
- `src/lib/server/machines/sessionManagerMachine.ts`

Files modified:
- `src/lib/server/websocket.ts` — sends events to router instead
- `src/lib/shared/types/events.ts` — updated event types
- `src/lib/server/sessionFactory.ts` — wired into conversationMachine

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

### Phase 4: Update Agent Config (Low risk)

Expand agent discovery to read `features` from AGENT.yaml. Update sessionFactory
to compose extensions dynamically based on config. No new features yet — just
the wiring for future features.

Files modified:
- `src/lib/server/agents.ts` — add `features` to AgentConfig, parse from YAML
- `src/lib/server/sessionFactory.ts` — buildExtensionsForAgent reads features config

### Phase 5: Feature Modules (Each is independent)

Once Phases 1-4 are complete, each feature is an isolated addition:

| Feature | New Files | Core Machines Modified |
|---|---|---|
| RAG | `server/rag/` | **ZERO** |
| Multi-Agent | `server/orchestration/` | **ZERO** |
| External Tools | `server/tools/` | **ZERO** |
| MCP | `server/mcp/` | **ZERO** |

Each feature module follows the same pattern:
1. Create a directory under `src/lib/server/`
2. Implement a `extension.ts` that exports a Pi extension factory
3. Add config parsing in `agents.ts` (1 line in the features map)
4. Add the extension to `buildExtensionsForAgent()` in `sessionFactory.ts` (1 line)

---

## 9. What This Preserves

- **All existing UI components** — unchanged. They read from stores, which read from machines.
- **WebSocket protocol** — unchanged at the message level. ClientMessage/ServerMessage types stay the same.
- **Pi SDK integration** — unchanged. Session creation moves to sessionFactory.
- **Agent discovery** — unchanged. Gains `features` config reading.
- **The `before_agent_start` hook** — remains the primary injection mechanism. Feature extensions chain onto it.

## 10. What This Enables

- **RAG** — Pi extension + vector store module. No core changes.
- **Multi-agent** — Pi extension + orchestration module. No core changes.
- **External tools** — Pi extension + tool registry. No core changes.
- **MCP** — Pi extension + MCP client. No core changes.
- **Per-conversation streaming** — each conversationMachine has its own streaming state.
- **Parallel conversations** — child actors process independently.
- **No more WeakMap hack** — agent ref lives in conversationMachine context.
- **No more module-level mutable state** — everything inside actors.
- **No custom pipeline** — Pi's extension system handles composition.
- **Testable business logic** — pure functions in shared modules, no XState dependency.
