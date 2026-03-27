# Level 2 Technical Specification (Final): ARA v4 - Pi Web Manager

---

## 1. Project Structure

```
ARA-v4/                                # Monorepo root
├── docs/                              # Specification documents
│   ├── SPEC-COMPLETE.md
│   ├── final-intent.md
│   ├── spec-lvl-1-final.md
│   ├── spec-lvl-2-final.md
│   └── completion-checklist.md
│
├── packages/
│   ├── server/                        # @ara-v4/server
│   │   ├── src/
│   │   │   ├── index.ts              # Express + WebSocket entry
│   │   │   ├── websocket.ts          # WebSocket message routing
│   │   │   └── lib/
│   │   │       └── machines/
│   │   │           ├── sessionManagerMachine.ts  # SDK session management
│   │   │           └── types.ts      # Server types
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── client/                        # @ara-v4/client
│   │   ├── src/
│   │   │   ├── app.css               # Global styles (Tailwind)
│   │   │   ├── app.html              # HTML template
│   │   │   ├── routes/
│   │   │   │   ├── +layout.svelte    # Root layout
│   │   │   │   ├── +page.svelte      # Home (redirect)
│   │   │   │   ├── chat/
│   │   │   │   │   └── +page.svelte  # Chat view
│   │   │   │   ├── history/
│   │   │   │   │   └── +page.svelte  # Session history
│   │   │   │   ├── agents/
│   │   │   │   │   └── +page.svelte  # Agent browser
│   │   │   │   ├── library/
│   │   │   │   │   └── +page.svelte  # Skills/prompts
│   │   │   │   └── settings/
│   │   │   │       └── +page.svelte  # Settings
│   │   │   ├── components/
│   │   │   │   ├── Layout/
│   │   │   │   │   └── Sidebar.svelte
│   │   │   │   └── Chat/
│   │   │   │       ├── Message.svelte
│   │   │   │       └── ChatInput.svelte
│   │   │   └── lib/
│   │   │       └── stores/
│   │   │           └── websocketStore.ts  # WebSocket + state
│   │   ├── package.json
│   │   ├── svelte.config.js
│   │   ├── vite.config.ts
│   │   ├── tailwind.config.js
│   │   └── tsconfig.json
│   │
│   └── shared/                        # @ara-v4/shared
│       ├── src/
│       │   ├── index.ts              # Re-exports
│       │   └── types/
│       │       └── events.ts         # Shared types
│       ├── package.json
│       └── tsconfig.json
│
├── package.json                       # Root workspace config
├── package-lock.json
└── .gitignore
```

---

## 2. Monorepo Configuration

### Root `package.json`

```json
{
  "name": "@ara-v4/root",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "workspaces": [
    "packages/*"
  ],
  "scripts": {
    "dev": "concurrently \"npm run dev:server\" \"npm run dev:client\"",
    "dev:client": "npm run dev --workspace=@ara-v4/client",
    "dev:server": "npm run dev --workspace=@ara-v4/server",
    "build": "npm run build --workspace=@ara-v4/client",
    "start": "npm run start --workspace=@ara-v4/server"
  },
  "devDependencies": {
    "concurrently": "^9.0.0",
    "typescript": "^5.6.0"
  }
}
```

### Package Dependencies

**@ara-v4/server:**
```json
{
  "name": "@ara-v4/server",
  "dependencies": {
    "@ara-v4/shared": "*",
    "@mariozechner/pi-coding-agent": "latest",
    "express": "^4.21.0",
    "ws": "^8.18.0",
    "xstate": "^5.29.0"
  }
}
```

**@ara-v4/client:**
```json
{
  "name": "@ara-v4/client",
  "dependencies": {
    "@ara-v4/shared": "*",
    "svelte": "^5.0.0"
  },
  "devDependencies": {
    "@sveltejs/adapter-node": "^5.2.0",
    "@sveltejs/kit": "^2.0.0",
    "tailwindcss": "^3.4.0",
    "vite": "^6.0.0"
  }
}
```

**@ara-v4/shared:**
```json
{
  "name": "@ara-v4/shared",
  "main": "./src/index.ts",
  "exports": {
    ".": "./src/index.ts"
  }
}
```

---

## 3. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         @ara-v4/client (Svelte)                         │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │  Svelte Stores (Reactive State)                                 │   │
│  │  ┌──────────────────┐ ┌──────────────────┐                    │   │
│  │  │ connection       │ │ appState         │                    │   │
│  │  │ (ws status)      │ │ (conversations,  │                    │   │
│  │  │                  │ │  messages, etc)  │                    │   │
│  │  └──────────────────┘ └──────────────────┘                    │   │
│  │  ┌──────────────────┐ ┌──────────────────┐                    │   │
│  │  │ activeMessages   │ │ isStreaming      │                    │   │
│  │  │ (derived)        │ │ (derived)        │                    │   │
│  │  └──────────────────┘ └──────────────────┘                    │   │
│  └─────────────────────────────────────────────────────────────────┘   │
│                                    │                                    │
│                              WebSocket                                  │
│                          ws://localhost:8080                           │
│                                    │                                    │
└────────────────────────────────────┼────────────────────────────────────┘
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        @ara-v4/server (Node.js)                         │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │  XState Machine (SDK Orchestration)                             │   │
│  │  ┌──────────────────────────────────────────────────────────┐   │   │
│  │  │ SessionManagerMachine                                     │   │   │
│  │  │ - Creates/disposes SDK sessions                           │   │   │
│  │  │ - Routes messages to correct conversation                 │   │   │
│  │  │ - Broadcasts SDK events to WebSocket clients              │   │   │
│  │  │ - Scans history, agents, library                          │   │   │
│  │  └──────────────────────────────────────────────────────────┘   │   │
│  └─────────────────────────────────────────────────────────────────┘   │
│                                    │                                    │
│                              Pi SDK ONLY                                │
│                                    │                                    │
└────────────────────────────────────┼────────────────────────────────────┘
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     Pi SDK (@mariozechner/pi-coding-agent)              │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │  createAgentSession()  →  AgentSession                          │   │
│  │  SessionManager        →  File persistence                      │   │
│  │  DefaultResourceLoader →  Skills, prompts, agents               │   │
│  │  AuthStorage           →  API keys, OAuth                       │   │
│  └─────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────┘
```

**Key Principle**: Client NEVER touches SDK. Server is the ONLY SDK contact point.

---

## 4. Shared Types

### `packages/shared/src/types/events.ts`

```typescript
// Client → Server
export type ClientMessage =
  | { type: 'CREATE_CONVERSATION'; config: ConversationConfig }
  | { type: 'SEND_MESSAGE'; conversationId: string; text: string; images?: Image[] }
  | { type: 'SWITCH_CONVERSATION'; conversationId: string }
  | { type: 'ABORT'; conversationId: string }
  | { type: 'SET_AGENT'; conversationId: string; agentName: string | null }
  | { type: 'DISPOSE_CONVERSATION'; conversationId: string }
  | { type: 'LIST_HISTORY' }
  | { type: 'LOAD_HISTORY'; sessionId: string }
  | { type: 'LIST_AGENTS' }
  | { type: 'LIST_LIBRARY' };

// Server → Client
export type ServerMessage =
  | { type: 'CONNECTED'; message: string }
  | { type: 'CONVERSATION_CREATED'; conversation: ConversationSummary }
  | { type: 'CONVERSATION_STATE'; conversationId: string; messages: AgentMessage[] }
  | { type: 'CONVERSATION_DISPOSED'; conversationId: string }
  | { type: 'ERROR'; message: string; conversationId?: string }
  | { type: 'HISTORY_LIST'; sessions: SessionInfo[] }
  | { type: 'HISTORY_LOADED'; session: SessionInfo; messages: AgentMessage[] }
  | { type: 'AGENTS_LIST'; agents: AgentInfo[] }
  | { type: 'LIBRARY_LIST'; skills: LibraryItem[]; prompts: LibraryItem[] }
  // SDK events (forwarded with conversationId)
  | { type: 'text_delta'; conversationId: string; delta: string }
  | { type: 'thinking_delta'; conversationId: string; delta: string }
  | { type: 'tool_execution_start'; conversationId: string; toolCallId: string; toolName: string }
  | { type: 'tool_execution_end'; conversationId: string; toolCallId: string; result: any }
  | { type: 'message_start'; conversationId: string }
  | { type: 'message_end'; conversationId: string }
  | { type: 'agent_start'; conversationId: string }
  | { type: 'agent_end'; conversationId: string; messages: AgentMessage[] };

export interface ConversationConfig {
  cwd?: string;
  model?: string;
  thinkingLevel?: 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
  agent?: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  cwd?: string;
}

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  thinking?: string;
}

export interface SessionInfo {
  id: string;
  path: string;
  firstMessage: string;
  messageCount: number;
  cwd: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentInfo {
  name: string;
  description: string;
  path: string;
}

export interface LibraryItem {
  name: string;
  description: string;
  path: string;
  type: 'skill' | 'prompt';
}

export interface Image {
  type: 'image';
  data: string;
  mimeType: string;
}
```

---

## 5. Server: Entry Point

### `packages/server/src/index.ts`

```typescript
import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { createActor } from 'xstate';
import { sessionManagerMachine } from './lib/machines/sessionManagerMachine';
import { handleWebSocket } from './websocket';

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;
const WS_PORT = process.env.WS_PORT ? parseInt(process.env.WS_PORT) : 8080;

const app = express();
app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', version: '0.1.0' });
});

// API info
app.get('/api', (req, res) => {
  res.json({
    name: 'ARA v4 - Pi Web Manager',
    websocket: `ws://localhost:${WS_PORT}`,
  });
});

const server = createServer(app);

// Create SessionManager actor (manages all SDK sessions)
const sessionManager = createActor(sessionManagerMachine).start();

// WebSocket server
const wss = new WebSocketServer({ port: WS_PORT });

wss.on('connection', (ws, req) => {
  console.log(`[WS] Client connected: ${req.socket.remoteAddress}`);
  handleWebSocket(ws, sessionManager);
  
  ws.send(JSON.stringify({
    type: 'CONNECTED',
    message: 'Welcome to ARA v4',
  }));
});

server.listen(PORT, () => {
  console.log(`ARA v4 Server`);
  console.log(`  HTTP: http://localhost:${PORT}`);
  console.log(`  WS:   ws://localhost:${WS_PORT}`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  wss.close();
  sessionManager.stop();
  server.close();
});
```

---

## 6. Server: WebSocket Handler

### `packages/server/src/websocket.ts`

```typescript
import type { ActorRefFrom } from 'xstate';
import type { sessionManagerMachine } from './lib/machines/sessionManagerMachine';
import type { ClientMessage } from '@ara-v4/shared';
import { WebSocket } from 'ws';

const clients = new Set<WebSocket>();

export function handleWebSocket(
  ws: WebSocket,
  sessionManager: ActorRefFrom<typeof sessionManagerMachine>
) {
  clients.add(ws);
  
  ws.on('message', (data: Buffer) => {
    try {
      const msg: ClientMessage = JSON.parse(data.toString());
      routeMessage(msg, ws, sessionManager);
    } catch {
      sendError(ws, 'Invalid message format');
    }
  });
  
  ws.on('close', () => {
    clients.delete(ws);
    sessionManager.send({ type: 'CLIENT_DISCONNECTED', ws });
  });
}

function routeMessage(
  msg: ClientMessage,
  ws: WebSocket,
  sessionManager: ActorRefFrom<typeof sessionManagerMachine>
) {
  switch (msg.type) {
    case 'CREATE_CONVERSATION':
      sessionManager.send({ type: 'CREATE_CONVERSATION', config: msg.config, ws });
      break;
    case 'SEND_MESSAGE':
      sessionManager.send({ type: 'SEND_MESSAGE', conversationId: msg.conversationId, text: msg.text, images: msg.images, ws });
      break;
    case 'ABORT':
      sessionManager.send({ type: 'ABORT', conversationId: msg.conversationId, ws });
      break;
    case 'SET_AGENT':
      sessionManager.send({ type: 'SET_AGENT', conversationId: msg.conversationId, agentName: msg.agentName, ws });
      break;
    case 'DISPOSE_CONVERSATION':
      sessionManager.send({ type: 'DISPOSE_CONVERSATION', conversationId: msg.conversationId });
      break;
    case 'LIST_HISTORY':
      sessionManager.send({ type: 'LIST_HISTORY', ws });
      break;
    case 'LOAD_HISTORY':
      sessionManager.send({ type: 'LOAD_HISTORY', sessionId: msg.sessionId, ws });
      break;
    case 'LIST_AGENTS':
      sessionManager.send({ type: 'LIST_AGENTS', ws });
      break;
    case 'LIST_LIBRARY':
      sessionManager.send({ type: 'LIST_LIBRARY', ws });
      break;
  }
}

function sendError(ws: WebSocket, message: string) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify({ type: 'ERROR', message }));
  }
}
```

---

## 7. Server: SessionManagerMachine

### `packages/server/src/lib/machines/sessionManagerMachine.ts`

The SessionManagerMachine is a **simplified single machine** that directly manages SDK sessions (no separate ConversationMachine needed).

**Key responsibilities:**
1. Create/dispose SDK sessions via `createAgentSession()`
2. Route messages to correct conversation
3. Subscribe to SDK events and broadcast to WebSocket clients
4. Scan Pi directories for history, agents, library

```typescript
import { setup, assign } from 'xstate';
import { WebSocket } from 'ws';
import {
  createAgentSession,
  SessionManager as PiSessionManager,
  AuthStorage,
  ModelRegistry,
  DefaultResourceLoader,
  type AgentSession,
} from '@mariozechner/pi-coding-agent';

// Conversation entry with SDK session
interface ConversationEntry {
  id: string;
  title: string;
  cwd: string;
  createdAt: Date;
  sdkSession: AgentSession | null;
  messages: AgentMessage[];
  clients: Set<WebSocket>;
  streaming: boolean;
  currentText: string;
  currentThinking: string;
}

// Store outside XState context for async access
const conversationStore = new Map<string, ConversationEntry>();

// SDK session factory
const createSdkSession = async (cwd: string): Promise<AgentSession> => {
  const authStorage = AuthStorage.create();
  const modelRegistry = new ModelRegistry(authStorage);
  
  const { session } = await createAgentSession({
    sessionManager: PiSessionManager.inMemory(),
    authStorage,
    modelRegistry,
    resourceLoader: new DefaultResourceLoader({ cwd }),
    thinkingLevel: 'medium',
  });
  
  return session;
};

// Handle SDK events and broadcast to clients
const handleSdkEvent = (entry: ConversationEntry, event: any) => {
  switch (event.type) {
    case 'message_update':
      if (event.assistantMessageEvent?.type === 'text_delta') {
        entry.currentText += event.assistantMessageEvent.delta;
        broadcastToConversation(entry, {
          type: 'text_delta',
          delta: event.assistantMessageEvent.delta,
        });
      }
      if (event.assistantMessageEvent?.type === 'thinking_delta') {
        broadcastToConversation(entry, {
          type: 'thinking_delta',
          delta: event.assistantMessageEvent.delta,
        });
      }
      break;
      
    case 'tool_execution_start':
      broadcastToConversation(entry, {
        type: 'tool_execution_start',
        toolCallId: event.toolCallId,
        toolName: event.toolName,
      });
      break;
      
    case 'tool_execution_end':
      broadcastToConversation(entry, {
        type: 'tool_execution_end',
        toolCallId: event.toolCallId,
        result: event.result,
      });
      break;
      
    case 'agent_end':
      entry.streaming = false;
      if (entry.sdkSession) {
        entry.messages = entry.sdkSession.messages.map(convertSdkMessage);
      }
      broadcastToConversation(entry, {
        type: 'agent_end',
        messages: entry.messages,
      });
      break;
  }
};

export const sessionManagerMachine = setup({
  types: {
    context: {} as SessionManagerContext,
    events: {} as SessionManagerEvent,
  },
  actions: {
    createConversation: ({ event }) => {
      if (event.type !== 'CREATE_CONVERSATION') return;
      
      const id = crypto.randomUUID();
      const cwd = event.config?.cwd ?? process.cwd();
      
      const entry: ConversationEntry = {
        id, title: 'New Chat', cwd,
        createdAt: new Date(),
        sdkSession: null,
        messages: [],
        clients: new Set([event.ws]),
        streaming: false,
        currentText: '', currentThinking: '',
      };
      
      conversationStore.set(id, entry);
      
      sendToClient(event.ws, {
        type: 'CONVERSATION_CREATED',
        conversation: { id, title: entry.title, createdAt: entry.createdAt.toISOString(), cwd },
      });
      
      // Create SDK session async
      createSdkSession(cwd).then(sdkSession => {
        entry.sdkSession = sdkSession;
        sdkSession.subscribe((sdkEvent) => handleSdkEvent(entry, sdkEvent));
      }).catch(err => {
        broadcastToConversation(entry, { type: 'ERROR', message: err.message });
      });
    },
    
    sendMessage: ({ event }) => {
      if (event.type !== 'SEND_MESSAGE') return;
      const entry = conversationStore.get(event.conversationId);
      if (!entry?.sdkSession) return;
      
      entry.clients.add(event.ws);
      entry.messages.push({
        id: crypto.randomUUID(),
        role: 'user',
        content: event.text,
        timestamp: new Date().toISOString(),
      });
      
      broadcastToConversation(entry, { type: 'CONVERSATION_STATE', messages: entry.messages });
      
      if (entry.title === 'New Chat') {
        entry.title = event.text.slice(0, 50);
      }
      
      entry.streaming = true;
      entry.currentText = '';
      
      entry.sdkSession.prompt(event.text, { images: event.images });
    },
    
    // ... other actions
  },
}).createMachine({
  id: 'session-manager',
  initial: 'ready',
  context: {
    maxConversations: 20,
    historySessions: [],
    agents: [],
    library: { skills: [], prompts: [] },
  },
  states: {
    ready: {
      entry: ['scanResources'],
      on: {
        CREATE_CONVERSATION: { actions: ['createConversation'] },
        SEND_MESSAGE: { actions: ['sendMessage'] },
        ABORT: { actions: ['abortConversation'] },
        DISPOSE_CONVERSATION: { actions: ['disposeConversation'] },
        CLIENT_DISCONNECTED: { actions: ['handleDisconnect'] },
        LIST_HISTORY: { actions: ['sendHistoryList'] },
        LIST_AGENTS: { actions: ['sendAgentsList'] },
        LIST_LIBRARY: { actions: ['sendLibraryList'] },
      },
    },
  },
});
```

---

## 8. Client: WebSocket Store

### `packages/client/src/lib/stores/websocketStore.ts`

```typescript
import { writable, derived } from 'svelte/store';
import type { 
  ClientMessage, ServerMessage, ConversationSummary, AgentMessage,
  SessionInfo, AgentInfo, LibraryItem,
} from '@ara-v4/shared';

// Connection state
export const connection = writable<{ connected: boolean; connecting: boolean; error: string | null }>({
  connected: false, connecting: false, error: null,
});

// App state
export const appState = writable<{
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  messages: Record<string, AgentMessage[]>;
  streaming: Record<string, boolean>;
  currentText: Record<string, string>;
  history: SessionInfo[];
  agents: AgentInfo[];
  skills: LibraryItem[];
  prompts: LibraryItem[];
}>({
  conversations: [],
  activeConversationId: null,
  messages: {},
  streaming: {},
  currentText: {},
  history: [],
  agents: [],
  skills: [],
  prompts: [],
});

// Derived stores
export const activeMessages = derived(appState, ($s) => 
  $s.activeConversationId ? $s.messages[$s.activeConversationId] ?? [] : []
);

export const isStreaming = derived(appState, ($s) => 
  $s.activeConversationId ? $s.streaming[$s.activeConversationId] ?? false : false
);

let ws: WebSocket | null = null;

export function connect() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${protocol}//${window.location.host}:8080`;
  
  ws = new WebSocket(url);
  
  ws.onopen = () => connection.update(s => ({ ...s, connected: true, connecting: false }));
  ws.onmessage = (event) => handleMessage(JSON.parse(event.data));
  ws.onclose = () => {
    connection.update(s => ({ ...s, connected: false }));
    setTimeout(connect, 3000);
  };
}

function handleMessage(msg: ServerMessage) {
  switch (msg.type) {
    case 'CONVERSATION_CREATED':
      appState.update(s => ({
        ...s,
        conversations: [...s.conversations, msg.conversation],
        activeConversationId: msg.conversation.id,
        messages: { ...s.messages, [msg.conversation.id]: [] },
      }));
      break;
      
    case 'text_delta':
      appState.update(s => {
        const current = s.currentText[msg.conversationId] ?? '';
        return { ...s, currentText: { ...s.currentText, [msg.conversationId]: current + msg.delta } };
      });
      break;
      
    case 'agent_end':
      appState.update(s => ({
        ...s,
        streaming: { ...s.streaming, [msg.conversationId]: false },
        currentText: { ...s.currentText, [msg.conversationId]: '' },
        messages: { ...s.messages, [msg.conversationId]: msg.messages },
      }));
      break;
      
    case 'HISTORY_LIST':
      appState.update(s => ({ ...s, history: msg.sessions }));
      break;
      
    case 'AGENTS_LIST':
      appState.update(s => ({ ...s, agents: msg.agents }));
      break;
      
    case 'LIBRARY_LIST':
      appState.update(s => ({ ...s, skills: msg.skills, prompts: msg.prompts }));
      break;
  }
}

function send(msg: ClientMessage) {
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
    return true;
  }
  return false;
}

// Actions
export const createConversation = (config = {}) => send({ type: 'CREATE_CONVERSATION', config });
export const sendMessage = (id: string, text: string) => {
  appState.update(s => ({
    ...s,
    messages: { ...s.messages, [id]: [...(s.messages[id] ?? []), {
      id: crypto.randomUUID(), role: 'user' as const, content: text, timestamp: new Date().toISOString()
    }]},
  }));
  return send({ type: 'SEND_MESSAGE', conversationId: id, text });
};
export const abort = (id: string) => send({ type: 'ABORT', conversationId: id });
export const disposeConversation = (id: string) => send({ type: 'DISPOSE_CONVERSATION', conversationId: id });
export const listHistory = () => send({ type: 'LIST_HISTORY' });
export const listAgents = () => send({ type: 'LIST_AGENTS' });
export const listLibrary = () => send({ type: 'LIST_LIBRARY' });

// Auto-connect on load
if (typeof window !== 'undefined') {
  setTimeout(connect, 100);
}
```

---

## 9. Client: Components

### Sidebar

`packages/client/src/components/Layout/Sidebar.svelte`

- New Chat button
- Conversations list
- Navigation links (History, Agents, Library, Settings)

### Chat Page

`packages/client/src/routes/chat/+page.svelte`

- Message list with auto-scroll
- ChatInput component
- Empty state

### Message

`packages/client/src/components/Chat/Message.svelte`

- User/assistant styling
- Markdown rendering (future)

### ChatInput

`packages/client/src/components/Chat/ChatInput.svelte`

- Textarea with Enter to send
- Disabled during streaming

---

## 10. Routes

| Route | File | Description |
|-------|------|-------------|
| `/` | `+page.svelte` | Redirect to `/chat` |
| `/chat` | `chat/+page.svelte` | Active conversation |
| `/history` | `history/+page.svelte` | Past sessions from `~/.pi/agent/sessions/` |
| `/agents` | `agents/+page.svelte` | Agents from `~/.pi/agent/agents/` |
| `/library` | `library/+page.svelte` | Skills/prompts from `~/.pi/agent/` |
| `/settings` | `settings/+page.svelte` | App settings |

---

## 11. Data Flow

```
User types message
        │
        ▼
sendMessage(conversationId, text)
        │
        ▼
appState.update() → optimistic UI update
        │
        ▼
WebSocket.send({ type: 'SEND_MESSAGE', ... })
        │
        ▼
Server: sessionManagerMachine receives event
        │
        ▼
conversationStore.get(conversationId)
        │
        ▼
sdkSession.prompt(text)
        │
        ▼
Pi SDK processes → streams events
        │
        ▼
handleSdkEvent() → broadcastToConversation()
        │
        ▼
WebSocket.send({ type: 'text_delta', delta: 'H', conversationId })
        │
        ▼
Client: handleMessage() → appState.update()
        │
        ▼
UI displays: "H" → "He" → "Hello"
```

---

## 12. Pi Integration Points

| Feature | Pi SDK Component | Location |
|---------|------------------|----------|
| **Auth** | `AuthStorage` | `~/.pi/agent/auth.json` |
| **Sessions** | `SessionManager` | `~/.pi/agent/sessions/` |
| **Agents** | `DefaultResourceLoader` | `~/.pi/agent/agents/` |
| **Skills** | `DefaultResourceLoader` | `~/.pi/agent/skills/` |
| **Prompts** | `DefaultResourceLoader` | `~/.pi/agent/prompts/` |
| **Extensions** | `DefaultResourceLoader` | `~/.pi/agent/extensions/` |

---

## 13. Implementation Status

| Component | Status | Notes |
|-----------|--------|-------|
| Monorepo setup | ✅ Complete | Workspaces configured |
| Shared types | ✅ Complete | ClientMessage, ServerMessage |
| Server entry | ✅ Complete | Express + WebSocket |
| WebSocket handler | ✅ Complete | Message routing |
| SessionManagerMachine | ✅ Complete | SDK integration |
| History scanning | ✅ Complete | `~/.pi/agent/sessions/` |
| Agent scanning | ✅ Complete | `~/.pi/agent/agents/` |
| Library scanning | ✅ Complete | Skills/prompts |
| WebSocket store | ✅ Complete | Reactive state |
| Chat page | ✅ Complete | Messages + input |
| Sidebar | ✅ Complete | Navigation |
| Routes | ✅ Complete | All pages created |
| Mobile drawer | 🔲 Todo | Responsive layout |
| Thinking blocks | 🔲 Todo | Collapsible UI |
| Tool call display | 🔲 Todo | Status + result |
| Markdown rendering | 🔲 Todo | Code highlighting |
| Settings persistence | 🔲 Todo | Local storage |

---

## 14. Running the Project

```bash
# Install dependencies
npm install

# Development (both server + client)
npm run dev

# Or run separately
npm run dev:server   # Server on :3000, WS on :8080
npm run dev:client   # Client on :5173

# Build for production
npm run build
npm run start
```

---

## 15. Summary

**Architecture:**
- **Monorepo**: `@ara-v4/server`, `@ara-v4/client`, `@ara-v4/shared`
- **Server**: XState SessionManagerMachine + Pi SDK
- **Client**: SvelteKit + Svelte stores (reactive)
- **Communication**: WebSocket on port 8080

**Key Principles:**
1. Client NEVER touches SDK
2. Server is the ONLY SDK contact point
3. WebSocket for all real-time communication
4. Svelte stores for reactive UI state
5. Implicit sessions - users see "Chats"

---

**Level 2: Technical Specification - UPDATED**

*Last Updated: 2026-03-28*
