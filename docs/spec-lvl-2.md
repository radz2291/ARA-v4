# Level 2 Technical Specification: Pi Web Manager

**Version**: 2.0  
**Date**: 2026-03-28  
**Depends On**: `spec-lvl-1.md`

---

## Table of Contents

1. [Project Structure](#1-project-structure)
2. [Shared Types](#2-shared-types)
3. [Server: XState Machines](#3-server-xstate-machines)
4. [Server: WebSocket Handler](#4-server-websocket-handler)
5. [Server: SvelteKit Integration](#5-server-sveltekit-integration)
6. [Client: WebSocket Store](#6-client-websocket-store)
7. [Client: XState Machines](#7-client-xstate-machines)
8. [Client: Components](#8-client-components)
9. [Client: Routes](#9-client-routes)
10. [Configuration](#10-configuration)

---

## 1. Project Structure

```
pi-web-manager/
├── src/
│   ├── lib/
│   │   ├── server/
│   │   │   ├── machines/
│   │   │   │   ├── sessionManagerMachine.ts
│   │   │   │   ├── connectionMachine.ts
│   │   │   │   └── historyMachine.ts
│   │   │   ├── websocket.ts
│   │   │   └── agents.ts              # Agent loader utility
│   │   │
│   │   ├── client/
│   │   │   ├── machines/
│   │   │   │   ├── appMachine.ts
│   │   │   │   ├── chatMachine.ts
│   │   │   │   └── sidebarMachine.ts
│   │   │   └── stores/
│   │   │       └── websocketStore.ts
│   │   │
│   │   └── shared/
│   │       └── types/
│   │           ├── events.ts          # WebSocket message types
│   │           ├── conversation.ts    # Conversation types
│   │           └── sdk.ts             # SDK event types
│   │
│   ├── routes/
│   │   ├── +layout.svelte
│   │   ├── +layout.server.ts
│   │   ├── +page.svelte
│   │   ├── chat/
│   │   │   ├── +page.svelte
│   │   │   └── [id]/
│   │   │       └── +page.svelte
│   │   ├── history/
│   │   │   ├── +page.svelte
│   │   │   └── [id]/
│   │   │       └── +page.svelte
│   │   ├── agents/
│   │   │   └── +page.svelte
│   │   ├── library/
│   │   │   └── +page.svelte
│   │   └── settings/
│   │       └── +page.svelte
│   │
│   └── app.html
│
├── static/
│   └── favicon.png
│
├── package.json
├── svelte.config.js
├── vite.config.ts
├── tsconfig.json
└── tailwind.config.js
```

---

## 2. Shared Types

### `src/lib/shared/types/events.ts`

```typescript
// ============================================================
// CLIENT → SERVER MESSAGES
// ============================================================

export interface CreateConversationMessage {
  type: 'CREATE_CONVERSATION';
  agent?: string;           // Optional agent name
  model?: string;           // Optional model ID
  thinkingLevel?: ThinkingLevel;
}

export interface SendMessageMessage {
  type: 'SEND_MESSAGE';
  conversationId: string;
  text: string;
  images?: ImageContent[];
}

export interface AbortMessage {
  type: 'ABORT';
  conversationId: string;
}

export interface SwitchConversationMessage {
  type: 'SWITCH_CONVERSATION';
  conversationId: string;
}

export interface DisposeConversationMessage {
  type: 'DISPOSE_CONVERSATION';
  conversationId: string;
}

export interface SetAgentMessage {
  type: 'SET_AGENT';
  conversationId: string;
  agent: string | null;     // null = no agent
}

export interface LoadHistoryMessage {
  type: 'LOAD_HISTORY';
}

export interface ForkSessionMessage {
  type: 'FORK_SESSION';
  sessionPath: string;
}

export type ClientMessage =
  | CreateConversationMessage
  | SendMessageMessage
  | AbortMessage
  | SwitchConversationMessage
  | DisposeConversationMessage
  | SetAgentMessage
  | LoadHistoryMessage
  | ForkSessionMessage;

// ============================================================
// SERVER → CLIENT MESSAGES
// ============================================================

export interface ConversationCreatedMessage {
  type: 'CONVERSATION_CREATED';
  conversation: ConversationSummary;
}

export interface ConversationDisposedMessage {
  type: 'CONVERSATION_DISPOSED';
  conversationId: string;
}

export interface SdkEventMessage {
  type: 'SDK_EVENT';
  conversationId: string;
  event: SdkEvent;
}

export interface HistoryLoadedMessage {
  type: 'HISTORY_LOADED';
  sessions: SessionInfo[];
}

export interface ErrorMessage {
  type: 'ERROR';
  message: string;
  conversationId?: string;
}

export type ServerMessage =
  | ConversationCreatedMessage
  | ConversationDisposedMessage
  | SdkEventMessage
  | HistoryLoadedMessage
  | ErrorMessage;

// ============================================================
// SUPPORTING TYPES
// ============================================================

export type ThinkingLevel = 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

export interface ImageContent {
  type: 'image';
  data: string;          // base64
  mimeType: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;     // ISO timestamp
  agent?: string;
  model?: string;
}

export interface SessionInfo {
  id: string;
  path: string;
  firstMessage: string;
  messageCount: number;
  cwd: string;
  timestamp: string;
}
```

### `src/lib/shared/types/sdk.ts`

```typescript
// ============================================================
// SDK EVENT TYPES (forwarded from Pi SDK)
// These match the events emitted by AgentSession.subscribe()
// ============================================================

export interface MessageStartEvent {
  type: 'message_start';
}

export interface MessageUpdateEvent {
  type: 'message_update';
  assistantMessageEvent: 
    | { type: 'text_delta'; delta: string }
    | { type: 'thinking_delta'; delta: string };
}

export interface MessageEndEvent {
  type: 'message_end';
}

export interface AgentStartEvent {
  type: 'agent_start';
}

export interface AgentEndEvent {
  type: 'agent_end';
  messages: unknown[];    // New messages added
}

export interface TurnStartEvent {
  type: 'turn_start';
}

export interface TurnEndEvent {
  type: 'turn_end';
  message: unknown;
  toolResults: unknown[];
}

export interface ToolExecutionStartEvent {
  type: 'tool_execution_start';
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
}

export interface ToolExecutionUpdateEvent {
  type: 'tool_execution_update';
  toolCallId: string;
  partialResult: unknown;
}

export interface ToolExecutionEndEvent {
  type: 'tool_execution_end';
  toolCallId: string;
  toolName: string;
  result: unknown;
  isError: boolean;
}

export interface AutoCompactionStartEvent {
  type: 'auto_compaction_start';
}

export interface AutoCompactionEndEvent {
  type: 'auto_compaction_end';
}

export interface AutoRetryStartEvent {
  type: 'auto_retry_start';
}

export interface AutoRetryEndEvent {
  type: 'auto_retry_end';
}

export type SdkEvent =
  | MessageStartEvent
  | MessageUpdateEvent
  | MessageEndEvent
  | AgentStartEvent
  | AgentEndEvent
  | TurnStartEvent
  | TurnEndEvent
  | ToolExecutionStartEvent
  | ToolExecutionUpdateEvent
  | ToolExecutionEndEvent
  | AutoCompactionStartEvent
  | AutoCompactionEndEvent
  | AutoRetryStartEvent
  | AutoRetryEndEvent;
```

### `src/lib/shared/types/conversation.ts`

```typescript
import type { ImageContent, ThinkingLevel } from './events';

// ============================================================
// MESSAGE TYPES (for client display)
// ============================================================

export interface UserMessage {
  role: 'user';
  id: string;
  content: string;
  images?: ImageContent[];
  timestamp: number;
}

export interface AssistantMessage {
  role: 'assistant';
  id: string;
  content: string;
  thinking?: string;
  toolCalls: ToolCallDisplay[];
  timestamp: number;
  isStreaming: boolean;
}

export interface ToolCallDisplay {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: 'pending' | 'running' | 'completed' | 'error';
  result?: unknown;
  error?: string;
}

export type DisplayMessage = UserMessage | AssistantMessage;

// ============================================================
// CONVERSATION STATE (client-side)
// ============================================================

export interface Conversation {
  id: string;
  title: string;
  messages: DisplayMessage[];
  agent: string | null;
  model: string | null;
  isStreaming: boolean;
  createdAt: Date;
  updatedAt: Date;
}
```

---

## 3. Server: XState Machines

### `src/lib/server/machines/sessionManagerMachine.ts`

```typescript
import { setup, assign, fromPromise } from 'xstate';
import type { WebSocket } from 'ws';
import {
  createAgentSession,
  SessionManager,
  AuthStorage,
  ModelRegistry,
  DefaultResourceLoader,
  type AgentSession,
} from '@mariozechner/pi-coding-agent';
import type { ClientMessage, ServerMessage, ConversationSummary } from '$lib/shared/types/events';

// ============================================================
// CONTEXT
// ============================================================

interface Conversation {
  id: string;
  session: AgentSession;
  title: string;
  clientIds: Set<string>;
  agent: string | null;
  createdAt: Date;
}

interface SessionManagerContext {
  conversations: Map<string, Conversation>;
  clients: Map<string, { ws: WebSocket; activeConversationId: string | null }>;
  maxConversations: number;
}

// ============================================================
// EVENTS
// ============================================================

type SessionManagerEvent =
  | { type: 'CLIENT_CONNECTED'; clientId: string; ws: WebSocket }
  | { type: 'CLIENT_DISCONNECTED'; clientId: string }
  | { type: 'CREATE_CONVERSATION'; clientId: string; agent?: string; model?: string }
  | { type: 'DISPOSE_CONVERSATION'; conversationId: string }
  | { type: 'SEND_MESSAGE'; conversationId: string; text: string; images?: any[] }
  | { type: 'ABORT'; conversationId: string }
  | { type: 'SWITCH_CONVERSATION'; conversationId: string; clientId: string }
  | { type: 'SET_AGENT'; conversationId: string; agent: string | null };

// ============================================================
// ACTORS
// ============================================================

const createSdkSession = fromPromise(async ({ input }: { 
  input: { agent?: string; model?: string } 
}) => {
  const authStorage = AuthStorage.create();
  const modelRegistry = new ModelRegistry(authStorage);
  
  const loader = new DefaultResourceLoader({
    cwd: process.cwd(),
    // If agent specified, load its system prompt
    systemPromptOverride: input.agent 
      ? () => loadAgentSystemPrompt(input.agent!)
      : undefined,
  });
  await loader.reload();
  
  const { session } = await createAgentSession({
    sessionManager: SessionManager.inMemory(),
    authStorage,
    modelRegistry,
    resourceLoader: loader,
  });
  
  return session;
});

// ============================================================
// HELPERS
// ============================================================

function loadAgentSystemPrompt(agentName: string): string {
  // Load from ~/.pi/agent/agents/{agentName}/SYSTEM.md
  // This is a placeholder - actual implementation reads file
  return `You are the ${agentName} agent.`;
}

function broadcastToClients(
  clients: Map<string, { ws: WebSocket }>,
  clientIds: Set<string>,
  message: ServerMessage
) {
  const payload = JSON.stringify(message);
  clientIds.forEach(clientId => {
    const client = clients.get(clientId);
    if (client && client.ws.readyState === 1) { // WebSocket.OPEN
      client.ws.send(payload);
    }
  });
}

// ============================================================
// MACHINE
// ============================================================

export const sessionManagerMachine = setup({
  types: {
    context: {} as SessionManagerContext,
    events: {} as SessionManagerEvent,
  },
  actors: {
    createSdkSession,
  },
  actions: {
    // Register a new WebSocket client
    registerClient: assign({
      clients: ({ context, event }) => {
        if (event.type !== 'CLIENT_CONNECTED') return context.clients;
        context.clients.set(event.clientId, {
          ws: event.ws,
          activeConversationId: null,
        });
        return context.clients;
      }
    }),
    
    // Remove a disconnected client
    unregisterClient: assign({
      clients: ({ context, event }) => {
        if (event.type !== 'CLIENT_DISCONNECTED') return context.clients;
        context.clients.delete(event.clientId);
        
        // Also remove client from all conversations
        context.conversations.forEach(conv => {
          conv.clientIds.delete(event.clientId);
        });
        
        return context.clients;
      }
    }),
    
    // Update client's active conversation
    updateClientConversation: assign({
      clients: ({ context, event }) => {
        if (event.type !== 'SWITCH_CONVERSATION') return context.clients;
        const client = context.clients.get(event.clientId);
        if (client) {
          client.activeConversationId = event.conversationId;
        }
        return context.clients;
      }
    }),
    
    // Create a new conversation with SDK session
    createConversation: assign({
      conversations: async ({ context, event, spawn }) => {
        if (event.type !== 'CREATE_CONVERSATION') return context.conversations;
        
        const id = crypto.randomUUID();
        
        try {
          // Create SDK session
          const { session } = await createAgentSession({
            sessionManager: SessionManager.inMemory(),
            authStorage: AuthStorage.create(),
            modelRegistry: new ModelRegistry(AuthStorage.create()),
            resourceLoader: new DefaultResourceLoader({
              cwd: process.cwd(),
              systemPromptOverride: event.agent 
                ? () => loadAgentSystemPrompt(event.agent)
                : undefined,
            }),
          });
          
          // Subscribe to SDK events and forward to clients
          session.subscribe((sdkEvent) => {
            const conv = context.conversations.get(id);
            if (conv) {
              broadcastToClients(context.clients, conv.clientIds, {
                type: 'SDK_EVENT',
                conversationId: id,
                event: sdkEvent,
              });
            }
          });
          
          // Add to conversations map
          const conversation: Conversation = {
            id,
            session,
            title: 'New Chat',
            clientIds: new Set([event.clientId]),
            agent: event.agent || null,
            createdAt: new Date(),
          };
          
          context.conversations.set(id, conversation);
          
          // Notify client
          const client = context.clients.get(event.clientId);
          if (client) {
            const summary: ConversationSummary = {
              id,
              title: conversation.title,
              createdAt: conversation.createdAt.toISOString(),
              agent: conversation.agent || undefined,
            };
            client.ws.send(JSON.stringify({
              type: 'CONVERSATION_CREATED',
              conversation: summary,
            }));
          }
          
        } catch (error) {
          const client = context.clients.get(event.clientId);
          if (client) {
            client.ws.send(JSON.stringify({
              type: 'ERROR',
              message: `Failed to create conversation: ${error}`,
            }));
          }
        }
        
        return context.conversations;
      }
    }),
    
    // Dispose a conversation
    disposeConversation: assign({
      conversations: ({ context, event }) => {
        if (event.type !== 'DISPOSE_CONVERSATION') return context.conversations;
        
        const conv = context.conversations.get(event.conversationId);
        if (conv) {
          conv.session.dispose();
          context.conversations.delete(event.conversationId);
          
          // Notify all clients
          broadcastToClients(context.clients, conv.clientIds, {
            type: 'CONVERSATION_DISPOSED',
            conversationId: event.conversationId,
          });
        }
        
        return context.conversations;
      }
    }),
    
    // Forward message to SDK
    forwardMessage: ({ context, event }) => {
      if (event.type !== 'SEND_MESSAGE') return;
      
      const conv = context.conversations.get(event.conversationId);
      if (conv && !conv.session.isStreaming) {
        conv.session.prompt(event.text, { images: event.images });
      }
    },
    
    // Abort current operation
    abortConversation: ({ context, event }) => {
      if (event.type !== 'ABORT') return;
      
      const conv = context.conversations.get(event.conversationId);
      if (conv) {
        conv.session.abort();
      }
    },
    
    // Add client to conversation
    addClientToConversation: assign({
      conversations: ({ context, event }) => {
        if (event.type !== 'SWITCH_CONVERSATION') return context.conversations;
        
        const conv = context.conversations.get(event.conversationId);
        if (conv) {
          conv.clientIds.add(event.clientId);
        }
        
        return context.conversations;
      }
    }),
    
    // Set agent (creates new session with agent's system prompt)
    setAgent: assign({
      conversations: async ({ context, event }) => {
        if (event.type !== 'SET_AGENT') return context.conversations;
        
        const oldConv = context.conversations.get(event.conversationId);
        if (!oldConv) return context.conversations;
        
        // Dispose old session
        oldConv.session.dispose();
        
        // Create new session with agent
        const { session } = await createAgentSession({
          sessionManager: SessionManager.inMemory(),
          authStorage: AuthStorage.create(),
          modelRegistry: new ModelRegistry(AuthStorage.create()),
          resourceLoader: new DefaultResourceLoader({
            cwd: process.cwd(),
            systemPromptOverride: event.agent 
              ? () => loadAgentSystemPrompt(event.agent)
              : undefined,
          }),
        });
        
        // Subscribe to events
        session.subscribe((sdkEvent) => {
          const conv = context.conversations.get(event.conversationId);
          if (conv) {
            broadcastToClients(context.clients, conv.clientIds, {
              type: 'SDK_EVENT',
              conversationId: event.conversationId,
              event: sdkEvent,
            });
          }
        });
        
        // Update conversation
        oldConv.session = session;
        oldConv.agent = event.agent;
        
        return context.conversations;
      }
    }),
  },
  guards: {
    canCreateMore: ({ context }) => context.conversations.size < context.maxConversations,
    conversationExists: ({ context, event }) => {
      if ('conversationId' in event) {
        return context.conversations.has(event.conversationId);
      }
      return false;
    },
  },
}).createMachine({
  id: 'session-manager',
  initial: 'ready',
  context: {
    conversations: new Map(),
    clients: new Map(),
    maxConversations: 20,
  },
  states: {
    ready: {
      on: {
        CLIENT_CONNECTED: {
          actions: ['registerClient'],
        },
        CLIENT_DISCONNECTED: {
          actions: ['unregisterClient'],
        },
        CREATE_CONVERSATION: {
          guard: 'canCreateMore',
          actions: ['createConversation'],
        },
        DISPOSE_CONVERSATION: {
          actions: ['disposeConversation'],
        },
        SEND_MESSAGE: {
          guard: 'conversationExists',
          actions: ['forwardMessage'],
        },
        ABORT: {
          guard: 'conversationExists',
          actions: ['abortConversation'],
        },
        SWITCH_CONVERSATION: {
          guard: 'conversationExists',
          actions: ['addClientToConversation', 'updateClientConversation'],
        },
        SET_AGENT: {
          guard: 'conversationExists',
          actions: ['setAgent'],
        },
      },
    },
  },
});
```

### `src/lib/server/machines/connectionMachine.ts`

```typescript
import { setup, assign } from 'xstate';

// ============================================================
// CONTEXT
// ============================================================

interface ConnectionContext {
  reconnectAttempts: number;
  maxReconnectAttempts: number;
  lastHeartbeat: number;
  heartbeatInterval: number;
}

// ============================================================
// EVENTS
// ============================================================

type ConnectionEvent =
  | { type: 'CONNECT' }
  | { type: 'DISCONNECT' }
  | { type: 'HEARTBEAT_RECEIVED' }
  | { type: 'HEARTBEAT_TIMEOUT' }
  | { type: 'RECONNECT_SUCCESS' }
  | { type: 'RECONNECT_FAILED' };

// ============================================================
// MACHINE
// ============================================================

export const connectionMachine = setup({
  types: {
    context: {} as ConnectionContext,
    events: {} as ConnectionEvent,
  },
  actions: {
    resetReconnectAttempts: assign({
      reconnectAttempts: 0,
    }),
    incrementReconnectAttempts: assign({
      reconnectAttempts: ({ context }) => context.reconnectAttempts + 1,
    }),
    updateHeartbeat: assign({
      lastHeartbeat: () => Date.now(),
    }),
  },
  guards: {
    canReconnect: ({ context }) => context.reconnectAttempts < context.maxReconnectAttempts,
  },
  delays: {
    HEARTBEAT_TIMEOUT: 30000,      // 30 seconds
    RECONNECT_DELAY: ({ context }) => 
      Math.min(1000 * Math.pow(2, context.reconnectAttempts), 30000),
  },
}).createMachine({
  id: 'connection',
  initial: 'disconnected',
  context: {
    reconnectAttempts: 0,
    maxReconnectAttempts: 5,
    lastHeartbeat: 0,
    heartbeatInterval: 10000,
  },
  states: {
    disconnected: {
      on: {
        CONNECT: 'connecting',
      },
    },
    connecting: {
      on: {
        RECONNECT_SUCCESS: {
          target: 'connected',
          actions: ['resetReconnectAttempts'],
        },
        RECONNECT_FAILED: {
          target: 'reconnecting',
          actions: ['incrementReconnectAttempts'],
        },
      },
    },
    connected: {
      entry: ['updateHeartbeat'],
      on: {
        HEARTBEAT_RECEIVED: {
          actions: ['updateHeartbeat'],
        },
        DISCONNECT: 'disconnected',
      },
      after: {
        HEARTBEAT_TIMEOUT: {
          target: 'reconnecting',
          actions: ['incrementReconnectAttempts'],
        },
      },
    },
    reconnecting: {
      guard: 'canReconnect',
      after: {
        RECONNECT_DELAY: 'connecting',
      },
      on: {
        RECONNECT_SUCCESS: {
          target: 'connected',
          actions: ['resetReconnectAttempts'],
        },
      },
    },
  },
});
```

### `src/lib/server/machines/historyMachine.ts`

```typescript
import { setup, assign, fromPromise } from 'xstate';
import { SessionManager } from '@mariozechner/pi-coding-agent';
import type { SessionInfo } from '$lib/shared/types/events';

// ============================================================
// CONTEXT
// ============================================================

interface HistoryContext {
  sessions: SessionInfo[];
  selectedId: string | null;
  error: string | null;
}

// ============================================================
// EVENTS
// ============================================================

type HistoryEvent =
  | { type: 'LOAD_SESSIONS' }
  | { type: 'SESSIONS_LOADED'; sessions: SessionInfo[] }
  | { type: 'LOAD_FAILED'; error: string }
  | { type: 'SELECT_SESSION'; id: string }
  | { type: 'CLEAR_SELECTION' };

// ============================================================
// ACTORS
// ============================================================

const loadSessions = fromPromise(async () => {
  const sessions = await SessionManager.listAll();
  return sessions.map(s => ({
    id: s.id,
    path: s.path,
    firstMessage: s.firstMessage?.slice(0, 100) || '',
    messageCount: s.messageCount,
    cwd: s.cwd,
    timestamp: s.timestamp,
  }));
});

// ============================================================
// MACHINE
// ============================================================

export const historyMachine = setup({
  types: {
    context: {} as HistoryContext,
    events: {} as HistoryEvent,
  },
  actors: {
    loadSessions,
  },
}).createMachine({
  id: 'history',
  initial: 'idle',
  context: {
    sessions: [],
    selectedId: null,
    error: null,
  },
  states: {
    idle: {
      on: {
        LOAD_SESSIONS: 'loading',
      },
    },
    loading: {
      invoke: {
        src: 'loadSessions',
        onDone: {
          target: 'loaded',
          actions: assign({
            sessions: ({ event }) => event.output,
            error: () => null,
          }),
        },
        onError: {
          target: 'error',
          actions: assign({
            error: ({ event }) => String(event.error),
          }),
        },
      },
    },
    loaded: {
      on: {
        LOAD_SESSIONS: 'loading',
        SELECT_SESSION: {
          actions: assign({
            selectedId: ({ event }) => event.id,
          }),
        },
        CLEAR_SELECTION: {
          actions: assign({
            selectedId: () => null,
          }),
        },
      },
    },
    error: {
      on: {
        LOAD_SESSIONS: 'loading',
      },
    },
  },
});
```

---

## 4. Server: WebSocket Handler

### `src/lib/server/websocket.ts`

```typescript
import type { WebSocket } from 'ws';
import type { ActorRefFrom } from 'xstate';
import type { sessionManagerMachine } from './machines/sessionManagerMachine';
import type { ClientMessage } from '$lib/shared/types/events';

export function handleWebSocket(
  ws: WebSocket,
  sessionManager: ActorRefFrom<typeof sessionManagerMachine>
) {
  const clientId = crypto.randomUUID();
  
  // Register client
  sessionManager.send({
    type: 'CLIENT_CONNECTED',
    clientId,
    ws,
  });
  
  // Handle incoming messages
  ws.on('message', (data: Buffer) => {
    try {
      const msg: ClientMessage = JSON.parse(data.toString());
      routeMessage(clientId, msg, sessionManager);
    } catch (err) {
      ws.send(JSON.stringify({
        type: 'ERROR',
        message: 'Invalid message format',
      }));
    }
  });
  
  // Handle disconnect
  ws.on('close', () => {
    sessionManager.send({
      type: 'CLIENT_DISCONNECTED',
      clientId,
    });
  });
  
  // Handle errors
  ws.on('error', (error) => {
    console.error(`WebSocket error for client ${clientId}:`, error);
    sessionManager.send({
      type: 'CLIENT_DISCONNECTED',
      clientId,
    });
  });
}

function routeMessage(
  clientId: string,
  msg: ClientMessage,
  sessionManager: ActorRefFrom<typeof sessionManagerMachine>
) {
  switch (msg.type) {
    case 'CREATE_CONVERSATION':
      sessionManager.send({
        type: 'CREATE_CONVERSATION',
        clientId,
        agent: msg.agent,
        model: msg.model,
      });
      break;
      
    case 'SEND_MESSAGE':
      sessionManager.send({
        type: 'SEND_MESSAGE',
        conversationId: msg.conversationId,
        text: msg.text,
        images: msg.images,
      });
      break;
      
    case 'ABORT':
      sessionManager.send({
        type: 'ABORT',
        conversationId: msg.conversationId,
      });
      break;
      
    case 'SWITCH_CONVERSATION':
      sessionManager.send({
        type: 'SWITCH_CONVERSATION',
        conversationId: msg.conversationId,
        clientId,
      });
      break;
      
    case 'DISPOSE_CONVERSATION':
      sessionManager.send({
        type: 'DISPOSE_CONVERSATION',
        conversationId: msg.conversationId,
      });
      break;
      
    case 'SET_AGENT':
      sessionManager.send({
        type: 'SET_AGENT',
        conversationId: msg.conversationId,
        agent: msg.agent,
      });
      break;
      
    case 'LOAD_HISTORY':
      // Handled by historyMachine (separate concern)
      break;
      
    case 'FORK_SESSION':
      // Handled separately via SessionManager.forkFrom
      break;
  }
}
```

---

## 5. Server: SvelteKit Integration

### `src/hooks.server.ts`

```typescript
import type { Handle } from '@sveltejs/kit';
import { WebSocketServer } from 'ws';
import { createActor } from 'xstate';
import { sessionManagerMachine } from '$lib/server/machines/sessionManagerMachine';
import { handleWebSocket } from '$lib/server/websocket';

// Global actor for session management
let sessionManager: ReturnType<typeof createActor<typeof sessionManagerMachine>>;
let wss: WebSocketServer;

export const handle: Handle = async ({ event, resolve }) => {
  // Initialize on first request
  if (!sessionManager) {
    sessionManager = createActor(sessionManagerMachine).start();
    
    // Create WebSocket server
    wss = new WebSocketServer({ port: 8080 });
    
    // Security: Only allow localhost connections
    wss.on('connection', (ws, req) => {
      const ip = req.socket.remoteAddress;
      if (ip !== '127.0.0.1' && ip !== '::1' && ip !== '::ffff:127.0.0.1') {
        ws.close();
        return;
      }
      handleWebSocket(ws, sessionManager);
    });
    
    console.log('WebSocket server started on port 8080');
  }
  
  // Make sessionManager available to endpoints
  event.locals.sessionManager = sessionManager;
  
  return resolve(event);
};

// Cleanup on shutdown
process.on('SIGTERM', () => {
  wss?.close();
  sessionManager?.stop();
});
```

### `src/app.d.ts`

```typescript
import type { ActorRefFrom } from 'xstate';
import type { sessionManagerMachine } from '$lib/server/machines/sessionManagerMachine';

declare global {
  namespace App {
    interface Locals {
      sessionManager: ActorRefFrom<typeof sessionManagerMachine>;
    }
    interface Error {
      message: string;
    }
  }
}

export {};
```

---

## 6. Client: WebSocket Store

### `src/lib/client/stores/websocketStore.ts`

```typescript
import { writable, derived, get } from 'svelte/store';
import type {
  ClientMessage,
  ServerMessage,
  ConversationSummary,
  SessionInfo,
} from '$lib/shared/types/events';
import type { DisplayMessage, Conversation } from '$lib/shared/types/conversation';

// ============================================================
// STORE STATE
// ============================================================

interface WebSocketState {
  connected: boolean;
  conversations: Map<string, Conversation>;
  activeConversationId: string | null;
  sessions: SessionInfo[];
  error: string | null;
}

// ============================================================
// STORE IMPLEMENTATION
// ============================================================

function createWebSocketStore() {
  const { subscribe, set, update } = writable<WebSocketState>({
    connected: false,
    conversations: new Map(),
    activeConversationId: null,
    sessions: [],
    error: null,
  });
  
  let ws: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempts = 0;
  const maxReconnectAttempts = 5;
  
  // ============================================================
  // CONNECTION MANAGEMENT
  // ============================================================
  
  function connect(url: string = 'ws://localhost:8080') {
    if (ws?.readyState === WebSocket.OPEN) return;
    
    ws = new WebSocket(url);
    
    ws.onopen = () => {
      reconnectAttempts = 0;
      update(s => ({ ...s, connected: true, error: null }));
    };
    
    ws.onmessage = (event) => {
      try {
        const msg: ServerMessage = JSON.parse(event.data);
        handleMessage(msg);
      } catch (err) {
        console.error('Failed to parse message:', err);
      }
    };
    
    ws.onclose = () => {
      update(s => ({ ...s, connected: false }));
      
      // Auto-reconnect with exponential backoff
      if (reconnectAttempts < maxReconnectAttempts) {
        const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 30000);
        reconnectTimer = setTimeout(() => {
          reconnectAttempts++;
          connect(url);
        }, delay);
      }
    };
    
    ws.onerror = (error) => {
      console.error('WebSocket error:', error);
    };
  }
  
  function disconnect() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    ws?.close();
    ws = null;
  }
  
  // ============================================================
  // MESSAGE HANDLING
  // ============================================================
  
  function handleMessage(msg: ServerMessage) {
    switch (msg.type) {
      case 'CONVERSATION_CREATED':
        handleConversationCreated(msg.conversation);
        break;
        
      case 'CONVERSATION_DISPOSED':
        handleConversationDisposed(msg.conversationId);
        break;
        
      case 'SDK_EVENT':
        handleSdkEvent(msg.conversationId, msg.event);
        break;
        
      case 'HISTORY_LOADED':
        update(s => ({ ...s, sessions: msg.sessions }));
        break;
        
      case 'ERROR':
        update(s => ({ ...s, error: msg.message }));
        break;
    }
  }
  
  function handleConversationCreated(summary: ConversationSummary) {
    const conversation: Conversation = {
      id: summary.id,
      title: summary.title,
      messages: [],
      agent: summary.agent || null,
      model: summary.model || null,
      isStreaming: false,
      createdAt: new Date(summary.createdAt),
      updatedAt: new Date(),
    };
    
    update(s => {
      s.conversations.set(summary.id, conversation);
      return {
        ...s,
        conversations: new Map(s.conversations),
        activeConversationId: summary.id,
      };
    });
  }
  
  function handleConversationDisposed(id: string) {
    update(s => {
      s.conversations.delete(id);
      if (s.activeConversationId === id) {
        s.activeConversationId = null;
      }
      return { ...s, conversations: new Map(s.conversations) };
    });
  }
  
  function handleSdkEvent(conversationId: string, event: any) {
    update(s => {
      const conv = s.conversations.get(conversationId);
      if (!conv) return s;
      
      switch (event.type) {
        case 'message_start':
          // Add placeholder assistant message
          conv.messages.push({
            role: 'assistant',
            id: crypto.randomUUID(),
            content: '',
            thinking: '',
            toolCalls: [],
            timestamp: Date.now(),
            isStreaming: true,
          });
          conv.isStreaming = true;
          break;
          
        case 'message_update':
          const lastMsg = conv.messages[conv.messages.length - 1];
          if (lastMsg?.role === 'assistant' && lastMsg.isStreaming) {
            if (event.assistantMessageEvent.type === 'text_delta') {
              lastMsg.content += event.assistantMessageEvent.delta;
            } else if (event.assistantMessageEvent.type === 'thinking_delta') {
              lastMsg.thinking = (lastMsg.thinking || '') + event.assistantMessageEvent.delta;
            }
          }
          break;
          
        case 'tool_execution_start':
          const assistantMsg = conv.messages.find(
            m => m.role === 'assistant' && m.isStreaming
          ) as AssistantMessage | undefined;
          if (assistantMsg) {
            assistantMsg.toolCalls.push({
              id: event.toolCallId,
              name: event.toolName,
              args: event.args,
              status: 'running',
            });
          }
          break;
          
        case 'tool_execution_end':
          const msg = conv.messages.find(
            m => m.role === 'assistant' && m.isStreaming
          ) as AssistantMessage | undefined;
          if (msg) {
            const toolCall = msg.toolCalls.find(tc => tc.id === event.toolCallId);
            if (toolCall) {
              toolCall.status = event.isError ? 'error' : 'completed';
              toolCall.result = event.result;
              toolCall.error = event.isError ? String(event.result) : undefined;
            }
          }
          break;
          
        case 'agent_end':
          const streamingMsg = conv.messages.find(
            m => m.role === 'assistant' && m.isStreaming
          ) as AssistantMessage | undefined;
          if (streamingMsg) {
            streamingMsg.isStreaming = false;
          }
          conv.isStreaming = false;
          break;
      }
      
      conv.updatedAt = new Date();
      return { ...s, conversations: new Map(s.conversations) };
    });
  }
  
  // ============================================================
  // SEND METHODS
  // ============================================================
  
  function send(msg: ClientMessage) {
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }
  
  function createConversation(options: { agent?: string; model?: string } = {}) {
    send({ type: 'CREATE_CONVERSATION', ...options });
  }
  
  function sendMessage(conversationId: string, text: string, images?: any[]) {
    // Optimistic update: add user message immediately
    update(s => {
      const conv = s.conversations.get(conversationId);
      if (conv) {
        conv.messages.push({
          role: 'user',
          id: crypto.randomUUID(),
          content: text,
          images,
          timestamp: Date.now(),
        });
        conv.updatedAt = new Date();
      }
      return { ...s, conversations: new Map(s.conversations) };
    });
    
    send({ type: 'SEND_MESSAGE', conversationId, text, images });
  }
  
  function abort(conversationId: string) {
    send({ type: 'ABORT', conversationId });
  }
  
  function switchConversation(conversationId: string) {
    update(s => ({ ...s, activeConversationId: conversationId }));
    send({ type: 'SWITCH_CONVERSATION', conversationId });
  }
  
  function disposeConversation(conversationId: string) {
    send({ type: 'DISPOSE_CONVERSATION', conversationId });
  }
  
  function setAgent(conversationId: string, agent: string | null) {
    send({ type: 'SET_AGENT', conversationId, agent });
  }
  
  function loadHistory() {
    send({ type: 'LOAD_HISTORY' });
  }
  
  function forkSession(sessionPath: string) {
    send({ type: 'FORK_SESSION', sessionPath });
  }
  
  // ============================================================
  // DERIVED HELPERS
  // ============================================================
  
  function getActiveConversation(): Conversation | undefined {
    const state = get({ subscribe });
    if (state.activeConversationId) {
      return state.conversations.get(state.activeConversationId);
    }
    return undefined;
  }
  
  function getConversationList(): Conversation[] {
    const state = get({ subscribe });
    return Array.from(state.conversations.values())
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }
  
  return {
    subscribe,
    connect,
    disconnect,
    createConversation,
    sendMessage,
    abort,
    switchConversation,
    disposeConversation,
    setAgent,
    loadHistory,
    forkSession,
    getActiveConversation,
    getConversationList,
  };
}

export const wsStore = createWebSocketStore();

// ============================================================
// DERIVED STORES
// ============================================================

export const connected = derived(wsStore, $s => $s.connected);
export const conversations = derived(wsStore, $s => Array.from($s.conversations.values()));
export const activeConversationId = derived(wsStore, $s => $s.activeConversationId);
export const activeConversation = derived(
  wsStore,
  $s => $s.activeConversationId ? $s.conversations.get($s.activeConversationId) : undefined
);
export const sessions = derived(wsStore, $s => $s.sessions);
export const error = derived(wsStore, $s => $s.error);
```

---

## 7. Client: XState Machines

### `src/lib/client/machines/appMachine.ts`

```typescript
import { setup, assign } from 'xstate';

type Theme = 'light' | 'dark' | 'system';

interface AppContext {
  theme: Theme;
  sidebarOpen: boolean;
  initialized: boolean;
}

type AppEvent =
  | { type: 'INIT' }
  | { type: 'SET_THEME'; theme: Theme }
  | { type: 'TOGGLE_SIDEBAR' }
  | { type: 'OPEN_SIDEBAR' }
  | { type: 'CLOSE_SIDEBAR' };

export const appMachine = setup({
  types: {
    context: {} as AppContext,
    events: {} as AppEvent,
  },
  actions: {
    setTheme: assign({
      theme: ({ event }) => {
        if (event.type !== 'SET_THEME') return 'dark';
        // Persist to localStorage
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('theme', event.theme);
        }
        return event.theme;
      },
    }),
    loadTheme: assign({
      theme: () => {
        if (typeof localStorage !== 'undefined') {
          return (localStorage.getItem('theme') as Theme) || 'dark';
        }
        return 'dark';
      },
    }),
    toggleSidebar: assign({
      sidebarOpen: ({ context }) => !context.sidebarOpen,
    }),
  },
}).createMachine({
  id: 'app',
  initial: 'initializing',
  context: {
    theme: 'dark',
    sidebarOpen: true,
    initialized: false,
  },
  states: {
    initializing: {
      entry: ['loadTheme'],
      on: {
        INIT: {
          target: 'ready',
          actions: assign({ initialized: true }),
        },
      },
    },
    ready: {
      on: {
        SET_THEME: { actions: ['setTheme'] },
        TOGGLE_SIDEBAR: { actions: ['toggleSidebar'] },
        OPEN_SIDEBAR: { actions: assign({ sidebarOpen: true }) },
        CLOSE_SIDEBAR: { actions: assign({ sidebarOpen: false }) },
      },
    },
  },
});
```

### `src/lib/client/machines/chatMachine.ts`

```typescript
import { setup, assign } from 'xstate';

interface ChatContext {
  inputText: string;
  isStreaming: boolean;
}

type ChatEvent =
  | { type: 'SET_INPUT'; text: string }
  | { type: 'CLEAR_INPUT' }
  | { type: 'SEND' }
  | { type: 'STREAMING_START' }
  | { type: 'STREAMING_END' };

export const chatMachine = setup({
  types: {
    context: {} as ChatContext,
    events: {} as ChatEvent,
  },
}).createMachine({
  id: 'chat',
  initial: 'idle',
  context: {
    inputText: '',
    isStreaming: false,
  },
  states: {
    idle: {
      on: {
        SET_INPUT: {
          actions: assign({ inputText: ({ event }) => event.text }),
        },
        CLEAR_INPUT: {
          actions: assign({ inputText: '' }),
        },
        SEND: {
          guard: ({ context }) => context.inputText.trim().length > 0,
          target: 'sending',
        },
        STREAMING_START: {
          target: 'streaming',
          actions: assign({ isStreaming: true }),
        },
      },
    },
    sending: {
      // Brief state while message is being sent
      after: {
        100: 'idle',  // Return to idle quickly
      },
    },
    streaming: {
      on: {
        STREAMING_END: {
          target: 'idle',
          actions: assign({ isStreaming: false }),
        },
      },
    },
  },
});
```

---

## 8. Client: Components

### `src/lib/client/components/Layout/AppShell.svelte`

```svelte
<script lang="ts">
  import { createActor } from 'xstate';
  import { appMachine } from '$lib/client/machines/appMachine';
  import { wsStore } from '$lib/client/stores/websocketStore';
  import Sidebar from './Sidebar.svelte';
  import MobileDrawer from './MobileDrawer.svelte';
  import Header from './Header.svelte';
  
  const actor = createActor(appMachine);
  const snapshot = actor.subscribe(state => {
    // Reactive state updates
  });
  actor.start();
  actor.send({ type: 'INIT' });
  
  // Connect WebSocket on mount
  import { onMount } from 'svelte';
  onMount(() => {
    wsStore.connect();
    return () => wsStore.disconnect();
  });
  
  let { children } = $props();
  let mobileDrawerOpen = $state(false);
  
  const isMobile = $derived(typeof window !== 'undefined' && window.innerWidth < 768);
</script>

<div class="flex h-screen bg-gray-100 dark:bg-gray-900">
  {#if !isMobile}
    <Sidebar />
  {/if}
  
  <div class="flex-1 flex flex-col">
    <Header 
      onMenuClick={() => mobileDrawerOpen = true}
      {isMobile}
    />
    
    <main class="flex-1 overflow-hidden">
      {@render children()}
    </main>
  </div>
  
  {#if isMobile && mobileDrawerOpen}
    <MobileDrawer 
      onClose={() => mobileDrawerOpen = false}
    />
  {/if}
</div>
```

### `src/lib/client/components/Layout/Sidebar.svelte`

```svelte
<script lang="ts">
  import { wsStore, conversations } from '$lib/client/stores/websocketStore';
  
  function handleNewChat() {
    wsStore.createConversation();
  }
  
  function handleSelect(id: string) {
    wsStore.switchConversation(id);
  }
</script>

<aside class="w-64 bg-white dark:bg-gray-800 border-r border-gray-200 dark:border-gray-700 flex flex-col">
  <!-- New Chat Button -->
  <div class="p-3">
    <button
      class="w-full py-2 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition"
      onclick={handleNewChat}
    >
      + New Chat
    </button>
  </div>
  
  <!-- Conversations List -->
  <div class="flex-1 overflow-y-auto">
    <div class="px-3 py-2 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">
      Recent Chats
    </div>
    
    {#each $conversations as conv (conv.id)}
      <button
        class="w-full text-left px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 transition truncate"
        onclick={() => handleSelect(conv.id)}
      >
        {conv.title}
      </button>
    {:else}
      <div class="px-3 py-4 text-sm text-gray-500 dark:text-gray-400 text-center">
        No conversations yet
      </div>
    {/each}
  </div>
  
  <!-- Bottom Navigation -->
  <nav class="border-t border-gray-200 dark:border-gray-700 p-3 space-y-1">
    <a href="/history" class="block py-2 px-3 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">
      📁 History
    </a>
    <a href="/agents" class="block py-2 px-3 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">
      🤖 Agents
    </a>
    <a href="/library" class="block py-2 px-3 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">
      📚 Library
    </a>
    <a href="/settings" class="block py-2 px-3 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">
      ⚙️ Settings
    </a>
  </nav>
</aside>
```

### `src/lib/client/components/Chat/ChatPage.svelte`

```svelte
<script lang="ts">
  import { wsStore, activeConversation } from '$lib/client/stores/websocketStore';
  import MessageList from './MessageList.svelte';
  import ChatInput from './ChatInput.svelte';
  import TypingIndicator from './TypingIndicator.svelte';
</script>

<div class="flex flex-col h-full">
  {#if $activeConversation}
    <!-- Messages -->
    <div class="flex-1 overflow-y-auto">
      <MessageList messages={$activeConversation.messages} />
      
      {#if $activeConversation.isStreaming}
        <TypingIndicator />
      {/if}
    </div>
    
    <!-- Input -->
    <ChatInput 
      conversationId={$activeConversation.id}
      disabled={$activeConversation.isStreaming}
    />
  {:else}
    <!-- Empty State -->
    <div class="flex-1 flex items-center justify-center">
      <div class="text-center">
        <h2 class="text-2xl font-semibold text-gray-700 dark:text-gray-200 mb-2">
          Welcome to Pi
        </h2>
        <p class="text-gray-500 dark:text-gray-400 mb-4">
          Start a new conversation or select an existing one
        </p>
        <button
          class="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium"
          onclick={() => wsStore.createConversation()}
        >
          + New Chat
        </button>
      </div>
    </div>
  {/if}
</div>
```

### `src/lib/client/components/Chat/MessageList.svelte`

```svelte
<script lang="ts">
  import type { DisplayMessage } from '$lib/shared/types/conversation';
  import Message from './Message.svelte';
  
  interface Props {
    messages: DisplayMessage[];
  }
  
  let { messages }: Props = $props();
  let container: HTMLDivElement;
  
  // Auto-scroll on new messages
  $effect(() => {
    if (messages && container) {
      container.scrollTop = container.scrollHeight;
    }
  });
</script>

<div bind:this={container} class="p-4 space-y-4 max-w-4xl mx-auto">
  {#each messages as msg (msg.id)}
    <Message {msg} />
  {/each}
</div>
```

### `src/lib/client/components/Chat/Message.svelte`

```svelte
<script lang="ts">
  import type { DisplayMessage, AssistantMessage } from '$lib/shared/types/conversation';
  import ThinkingBlock from './ThinkingBlock.svelte';
  import ToolCall from './ToolCall.svelte';
  
  interface Props {
    msg: DisplayMessage;
  }
  
  let { msg }: Props = $props();
  
  const isUser = $derived(msg.role === 'user');
</script>

<div class="flex {isUser ? 'justify-end' : 'justify-start'}">
  <div 
    class="max-w-3xl rounded-lg px-4 py-2 {isUser 
      ? 'bg-blue-600 text-white' 
      : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700'}"
  >
    {#if isUser}
      <!-- User Message -->
      <p class="whitespace-pre-wrap">{msg.content}</p>
    {:else}
      <!-- Assistant Message -->
      {@const assistantMsg = msg as AssistantMessage}
      
      {#if assistantMsg.thinking}
        <ThinkingBlock content={assistantMsg.thinking} />
      {/if}
      
      {#if assistantMsg.toolCalls.length > 0}
        <div class="space-y-2 mb-2">
          {#each assistantMsg.toolCalls as tc (tc.id)}
            <ToolCall toolCall={tc} />
          {/each}
        </div>
      {/if}
      
      {#if assistantMsg.content}
        <div class="prose dark:prose-invert max-w-none">
          <!-- Markdown rendering would go here -->
          {assistantMsg.content}
        </div>
      {/if}
      
      {#if assistantMsg.isStreaming}
        <span class="inline-block w-2 h-4 bg-blue-500 animate-pulse ml-1"></span>
      {/if}
    {/if}
  </div>
</div>
```

### `src/lib/client/components/Chat/ChatInput.svelte`

```svelte
<script lang="ts">
  import { wsStore } from '$lib/client/stores/websocketStore';
  
  interface Props {
    conversationId: string;
    disabled?: boolean;
  }
  
  let { conversationId, disabled = false }: Props = $props();
  
  let text = $state('');
  let textarea: HTMLTextAreaElement;
  
  function handleSend() {
    if (!text.trim() || disabled) return;
    
    wsStore.sendMessage(conversationId, text.trim());
    text = '';
  }
  
  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }
</script>

<div class="border-t border-gray-200 dark:border-gray-700 p-4">
  <div class="max-w-4xl mx-auto">
    <div class="relative">
      <textarea
        bind:this={textarea}
        bind:value={text}
        onkeydown={handleKeydown}
        placeholder="Type a message..."
        rows="3"
        class="w-full resize-none rounded-lg border border-gray-300 dark:border-gray-600 
               bg-white dark:bg-gray-800 p-3 pr-12
               focus:outline-none focus:ring-2 focus:ring-blue-500
               disabled:opacity-50"
        {disabled}
      ></textarea>
      
      <button
        onclick={handleSend}
        disabled={!text.trim() || disabled}
        class="absolute right-2 bottom-2 p-2 rounded-lg
               bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400
               text-white transition"
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
        </svg>
      </button>
    </div>
    
    <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
      Press Enter to send, Shift+Enter for new line
    </p>
  </div>
</div>
```

---

## 9. Client: Routes

### `src/routes/+layout.svelte`

```svelte
<script lang="ts">
  import AppShell from '$lib/client/components/Layout/AppShell.svelte';
  import '../app.css';
  
  let { children } = $props();
</script>

<AppShell>
  {@render children()}
</AppShell>
```

### `src/routes/+page.svelte`

```svelte
<script>
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  
  onMount(() => {
    goto('/chat');
  });
</script>

<div class="flex items-center justify-center h-full">
  <p>Redirecting...</p>
</div>
```

### `src/routes/chat/+page.svelte`

```svelte
<script lang="ts">
  import ChatPage from '$lib/client/components/Chat/ChatPage.svelte';
  import { wsStore, activeConversationId } from '$lib/client/stores/websocketStore';
  import { onMount } from 'svelte';
  
  onMount(() => {
    // Create a conversation if none exists
    if (!$activeConversationId) {
      wsStore.createConversation();
    }
  });
</script>

<ChatPage />
```

### `src/routes/chat/[id]/+page.svelte`

```svelte
<script lang="ts">
  import { page } from '$app/stores';
  import ChatPage from '$lib/client/components/Chat/ChatPage.svelte';
  import { wsStore } from '$lib/client/stores/websocketStore';
  import { onMount } from 'svelte';
  
  onMount(() => {
    const id = $page.params.id;
    if (id) {
      wsStore.switchConversation(id);
    }
  });
</script>

<ChatPage />
```

---

## 10. Configuration

### `package.json`

```json
{
  "name": "pi-web-manager",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "vite dev",
    "build": "vite build",
    "preview": "vite preview",
    "check": "svelte-kit sync && svelte-check --tsconfig ./tsconfig.json"
  },
  "dependencies": {
    "@mariozechner/pi-coding-agent": "latest",
    "xstate": "^5.29.0"
  },
  "devDependencies": {
    "@sveltejs/adapter-auto": "^3.0.0",
    "@sveltejs/kit": "^2.0.0",
    "@sveltejs/vite-plugin-svelte": "^4.0.0",
    "autoprefixer": "^10.4.0",
    "postcss": "^8.4.0",
    "svelte": "^5.0.0",
    "svelte-check": "^4.0.0",
    "tailwindcss": "^3.4.0",
    "typescript": "^5.0.0",
    "vite": "^5.0.0",
    "ws": "^8.16.0"
  }
}
```

### `svelte.config.js`

```javascript
import adapter from '@sveltejs/adapter-auto';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter(),
  },
};

export default config;
```

### `vite.config.ts`

```typescript
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [sveltekit()],
  server: {
    port: 3000,
  },
});
```

### `tailwind.config.js`

```javascript
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{html,js,svelte,ts}'],
  darkMode: 'class',
  theme: {
    extend: {},
  },
  plugins: [],
};
```

### `src/app.css`

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

:root {
  --background: #ffffff;
  --foreground: #171717;
}

.dark {
  --background: #0a0a0a;
  --foreground: #ededed;
}

body {
  background: var(--background);
  color: var(--foreground);
}

/* Custom scrollbar */
::-webkit-scrollbar {
  width: 8px;
}

::-webkit-scrollbar-track {
  background: transparent;
}

::-webkit-scrollbar-thumb {
  background: #888;
  border-radius: 4px;
}

::-webkit-scrollbar-thumb:hover {
  background: #666;
}
```

---

## Summary

This Level 2 specification provides:

| Section | Content |
|---------|---------|
| **Project Structure** | Complete file organization |
| **Shared Types** | Full TypeScript interfaces for all messages |
| **Server Machines** | SessionManager, Connection, History machines |
| **WebSocket Handler** | Message routing and client management |
| **SvelteKit Integration** | Hooks, locals, type definitions |
| **Client Store** | WebSocket connection + state management |
| **Client Machines** | App, Chat machines for UI state |
| **Components** | Layout, Chat components with Svelte 5 runes |
| **Routes** | All route files |
| **Configuration** | package.json, configs for all tools |

---

**End of Level 2 Technical Specification**

*Ready for implementation.*
