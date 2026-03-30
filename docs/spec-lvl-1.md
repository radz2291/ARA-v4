# Level 1 Specification: Pi Web Manager (Revised)

**Version**: 2.0  
**Date**: 2026-03-28  
**Status**: Ready for Implementation

---

## 1. Vision

**Problem**: Pi is a powerful CLI tool, but users want a modern web-based chat experience like ChatGPT or Claude Code.

**Solution**: A web-based chat app built on **Pi SDK** with **XState orchestration**. Users just chat — the complexity of sessions, agents, and streaming is hidden behind a familiar ChatGPT-like interface.

---

## 2. Core Principles

| Principle | Description |
|-----------|-------------|
| **Implicit Sessions** | Users see "Chats", not "Instances" or "Sessions" |
| **ChatGPT UX** | Zero learning curve — familiar conversation interface |
| **XState Orchestration** | You own the coordination logic, not the execution |
| **SDK as Runtime** | Pi SDK handles streaming, tools, persistence — don't recreate |
| **SvelteKit Only** | Single process, no CORS, clean deployment |
| **WebSocket Communication** | Real-time bidirectional between client and server |

---

## 3. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              SVELTEKIT APP                                   │
│                         (Single Process, Port 3000)                          │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │                          BROWSER CLIENT                                │  │
│  │                                                                        │  │
│  │   XState Machines (UI State Only):                                    │  │
│  │   ┌─────────────┐ ┌─────────────┐ ┌─────────────┐                    │  │
│  │   │ AppMachine  │ │ ChatMachine │ │SidebarMachine│                    │  │
│  │   │ (theme)     │ │ (UI state)  │ │ (list)      │                    │  │
│  │   └─────────────┘ └─────────────┘ └─────────────┘                    │  │
│  │                              │                                        │  │
│  │                   WebSocket Store (connection)                        │  │
│  │                              │                                        │  │
│  └──────────────────────────────┼────────────────────────────────────────┘  │
│                                 │ WS                                         │
│  ┌──────────────────────────────▼────────────────────────────────────────┐  │
│  │                          SERVER (Node.js)                              │  │
│  │                                                                        │  │
│  │   XState Machines (Orchestration):                                    │  │
│  │   ┌───────────────────────────────────────────────────────────────┐   │  │
│  │   │                SessionManagerMachine (Core)                    │   │  │
│  │   │                                                               │   │  │
│  │   │   • Create/dispose SDK sessions                               │   │  │
│  │   │   • Route messages from clients → SDK                         │   │  │
│  │   │   • Forward SDK events → clients                              │   │  │
│  │   │   • Track client-to-conversation mapping                      │   │  │
│  │   └───────────────────────────────────────────────────────────────┘   │  │
│  │                              │                                        │  │
│  │          ┌───────────────────┼───────────────────┐                   │  │
│  │          ▼                   ▼                   ▼                   │  │
│  │   ┌────────────┐      ┌────────────┐      ┌────────────┐            │  │
│  │   │Connection  │      │  History   │      │  Settings  │            │  │
│  │   │  Machine   │      │  Machine   │      │  Machine   │            │  │
│  │   └────────────┘      └────────────┘      └────────────┘            │  │
│  │                                                                        │  │
│  │   ┌───────────────────────────────────────────────────────────────┐   │  │
│  │   │                    PI SDK LAYER                               │   │  │
│  │   │                                                               │   │  │
│  │   │   AgentSession[] (one per conversation):                      │   │  │
│  │   │   • prompt() - send message to LLM                            │   │  │
│  │   │   • subscribe() - receive streaming events                    │   │  │
│  │   │   • abort() - cancel current operation                        │   │  │
│  │   │   • messages[] - conversation history                         │   │  │
│  │   │                                                               │   │  │
│  │   │   Events: text_delta, thinking_delta, tool_*, message_*, etc  │   │  │
│  │   └───────────────────────────────────────────────────────────────┘   │  │
│  │                                                                        │  │
│  └────────────────────────────────────────────────────────────────────────┘  │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    │ API calls
                                    ▼
                         ┌─────────────────────┐
                         │   LLM Providers     │
                         │ (Anthropic, OpenAI) │
                         └─────────────────────┘
```

---

## 4. Ownership Model

### You Own (XState)

| Machine | Responsibility |
|---------|----------------|
| **SessionManagerMachine** | SDK session lifecycle, client routing, conversation coordination |
| **ConnectionMachine** | WebSocket health, reconnect strategy, heartbeat |
| **HistoryMachine** | Session browsing, loading states, forking |
| **AppMachine** (client) | Theme, global settings, initialization |
| **ChatMachine** (client) | Active conversation UI state |
| **SidebarMachine** (client) | Conversation list, selection |

### SDK Owns (Don't Recreate)

| Feature | SDK Provides |
|---------|--------------|
| Event streaming | `session.subscribe()` emits all events |
| Tool execution | `tool_execution_start/update/end` events |
| Text/thinking streaming | `message_update` with `text_delta`, `thinking_delta` |
| Message history | `session.messages` array |
| Abort handling | `session.abort()` |
| Session persistence | `SessionManager.create/open/list` |
| Agent loading | `DefaultResourceLoader` with `systemPromptOverride` |

---

## 5. User Experience

### Desktop Layout

```
┌────────────────────────────────────────────────────────────────────────────┐
│  Pi Assistant                                          [Model ▼]  [☰]     │
├────────────┬───────────────────────────────────────────────────────────────┤
│            │                                                                │
│  Chats     │   ┌──────────────────────────────────────────────────────┐   │
│            │   │ 🤖 Thinking: Analyzing your request...              │   │
│  ──────    │   │                                                      │   │
│  + New     │   │ ┌────────────────────────────────────────────────┐  │   │
│            │   │ │ User: What files are in src/?                  │  │   │
│  ▸ Chat 1  │   │ └────────────────────────────────────────────────┘  │   │
│  ▸ Chat 2  │   │                                                      │   │
│  ▸ Chat 3  │   │ ○ read src/index.ts...                              │   │
│            │   │ ✓ Found 15 files                                    │   │
│  ──────    │   │                                                      │   │
│  History   │   │ The src/ directory contains...                      │   │
│            │   │                                                      │   │
│  ▸ Old 1   │   └──────────────────────────────────────────────────────┘   │
│  ▸ Old 2   │                                                                │
│            │   ┌──────────────────────────────────────────────────────┐   │
│            │   │ Type a message...                         [Send →]  │   │
│            │   └──────────────────────────────────────────────────────┘   │
├────────────┴───────────────────────────────────────────────────────────────┤
│ [Agent: none] [Tokens: 12.5k] [Cost: $0.02] [~/project]                    │
└────────────────────────────────────────────────────────────────────────────┘
```

### Mobile Layout

```
┌────────────────────────────────────────┐
│  ☰  Pi Assistant      [current ▼]     │
├────────────────────────────────────────┤
│                                        │
│  Chat Messages + Input                 │
│                                        │
│                                        │
│                                        │
│                                        │
│                                        │
└────────────────────────────────────────┘

Drawer (tap ☰):
┌────────────────────────────────────────┐
│  ← Close                               │
│                                        │
│  💬 Chats                      →      │
│     + New                              │
│     ▸ Chat 1                           │
│     ▸ Chat 2                           │
│                                        │
│  📁 History                    →      │
│                                        │
│  🤖 Agents                     →      │
│                                        │
│  ⚙️ Settings                    →      │
└────────────────────────────────────────┘
```

---

## 6. Data Flow

### Sending a Message

```
1. User types in ChatInput
        │
        ▼
2. chatMachine sends to websocketStore
        │
        ▼
3. WebSocket: { type: 'SEND_MESSAGE', conversationId, text }
        │
        ▼
4. SessionManagerMachine receives event
        │
        ▼
5. conversations.get(id).session.prompt(text)
        │
        ▼
6. SDK calls LLM API
        │
        ▼
7. SDK emits streaming events
        │
        ▼
8. session.subscribe() callback forwards to clients
        │
        ▼
9. WebSocket: { type: 'SDK_EVENT', conversationId, event }
        │
        ▼
10. Client receives, updates store, UI re-renders
```

### Event Flow (SDK → Client)

```
SDK Event                    Server Action                 Client Update
─────────────────────────────────────────────────────────────────────────
message_start          →    Forward to clients      →    Show typing indicator
text_delta             →    Forward to clients      →    Append to message
thinking_delta         →    Forward to clients      →    Update thinking block
tool_execution_start   →    Forward to clients      →    Show tool spinner
tool_execution_end     →    Forward to clients      →    Show tool result
message_end            →    Forward to clients      →    Finalize message
agent_end              →    Forward to clients      →    Enable input again
```

**Key Insight**: Server doesn't process events — it forwards them. XState routes, SDK generates.

---

## 7. WebSocket Protocol

### Client → Server

| Event | Payload | Description |
|-------|---------|-------------|
| `CREATE_CONVERSATION` | `{ agent?: string }` | Create new chat (optionally with agent) |
| `SEND_MESSAGE` | `{ conversationId, text, images? }` | Send message to conversation |
| `ABORT` | `{ conversationId }` | Abort current streaming |
| `SWITCH_CONVERSATION` | `{ conversationId }` | Switch active conversation |
| `DISPOSE_CONVERSATION` | `{ conversationId }` | Close and cleanup conversation |
| `SET_AGENT` | `{ conversationId, agent }` | Switch agent (creates new session) |
| `LOAD_HISTORY` | `{}` | Request session list |
| `FORK_SESSION` | `{ sessionPath }` | Fork old session to new chat |

### Server → Client

| Event | Payload | Description |
|-------|---------|-------------|
| `CONVERSATION_CREATED` | `{ id, title }` | New conversation ready |
| `SDK_EVENT` | `{ conversationId, event }` | Forwarded SDK event |
| `HISTORY_LOADED` | `{ sessions[] }` | List of past sessions |
| `ERROR` | `{ message }` | Error notification |

---

## 8. Routes

| Route | Description |
|-------|-------------|
| `/` | Redirect to `/chat` |
| `/chat` | Active conversation (or new) |
| `/chat/:id` | Specific conversation |
| `/history` | Browse past sessions |
| `/history/:id` | View past session (read-only) |
| `/agents` | Agent browser |
| `/library` | Skills/prompts library |
| `/settings` | App preferences |

---

## 9. Technology Stack

| Layer | Technology |
|-------|------------|
| **Agent Runtime** | `@mariozechner/pi-coding-agent` SDK |
| **Frontend** | Svelte 5 + SvelteKit |
| **State (Client)** | XState v5 |
| **State (Server)** | XState v5 |
| **Communication** | WebSocket (native `ws` or SvelteKit hooks) |
| **Styling** | TailwindCSS |
| **Auth** | Reuse Pi's `~/.pi/agent/auth.json` |
| **Sessions** | Pi SDK's `SessionManager` |

---

## 10. XState Machine Summary

### Server Machines

```
SessionManagerMachine
├── States: idle | ready
├── Context:
│   ├── conversations: Map<id, { session, title, clientIds }>
│   └── clients: Map<clientId, WebSocket>
├── Events:
│   ├── CREATE_CONVERSATION
│   ├── DISPOSE_CONVERSATION
│   ├── SEND_MESSAGE
│   ├── ABORT
│   ├── SWITCH_CONVERSATION
│   ├── SET_AGENT
│   ├── CLIENT_CONNECTED
│   └── CLIENT_DISCONNECTED
└── Actions:
    ├── createSdkSession (calls createAgentSession)
    ├── forwardToSdk (calls session.prompt)
    ├── broadcastToClients (sends to WebSockets)
    └── cleanupSession (calls session.dispose)

ConnectionMachine
├── States: disconnected | connecting | connected | reconnecting
├── Context: reconnectAttempts, lastHeartbeat
└── Events: CONNECT, DISCONNECT, HEARTBEAT

HistoryMachine
├── States: idle | loading | loaded | error
├── Context: sessions[], selectedId
└── Events: LOAD_SESSIONS, SELECT_SESSION, FORK_SESSION
```

### Client Machines

```
AppMachine
├── States: initializing | ready
├── Context: theme, error
└── Events: SET_THEME, ERROR

ChatMachine
├── States: idle | typing | streaming
├── Context: activeConversationId, inputText
└── Events: SEND_MESSAGE, RECEIVE_EVENT, SET_INPUT

SidebarMachine
├── States: idle | expanded (mobile)
├── Context: conversations[], selectedId
└── Events: TOGGLE, SELECT, REFRESH
```

---

## 11. Implementation Phases

| Phase | Focus | Key Files |
|-------|-------|-----------|
| **1** | Server core | `sessionManagerMachine.ts`, `websocket.ts` |
| **2** | Client core | `websocketStore.ts`, `appMachine.ts` |
| **3** | Chat UI | `ChatPage.svelte`, `MessageList.svelte`, `ChatInput.svelte` |
| **4** | Features | `historyMachine.ts`, `AgentPicker.svelte`, `LibraryBrowser.svelte` |
| **5** | Polish | Mobile drawer, settings page, error handling |

---

## 12. Key Design Decisions

### Why XState for Orchestration?

| Reason | Benefit |
|--------|---------|
| **Visualizable** | Can diagram the entire app flow |
| **Inspectable** | DevTools show exactly what's happening |
| **Testable** | Machines can be tested in isolation |
| **Participatory** | You can hook into any transition |
| **Predictable** | State transitions are explicit |

### Why Not Recreate SDK Features?

| If You Recreate | Problem |
|-----------------|---------|
| Event streaming machine | Duplicate logic, sync issues |
| Tool execution tracking | SDK already emits events |
| Message state machine | `session.messages` is source of truth |
| Streaming state | `session.isStreaming` exists |

**Solution**: XState coordinates, SDK executes. Clean separation.

### Why SvelteKit Only?

| Alternative | Problem |
|-------------|---------|
| Express + SvelteKit | Two processes, CORS, deployment complexity |
| Express + Vite SPA | Lose SvelteKit routing, SSR benefits |

**Solution**: SvelteKit handles HTTP + WebSocket in one process.

---

## 13. Security Considerations

| Concern | Solution |
|---------|----------|
| Open WebSocket | Localhost-only binding or origin check |
| API key exposure | Server-side only — client never sees keys |
| Session hijacking | WebSocket connection tied to single machine |

```typescript
// Minimal security (server startup)
wss.on('connection', (ws, req) => {
  const ip = req.socket.remoteAddress;
  if (ip !== '127.0.0.1' && ip !== '::1') {
    ws.close();
    return;
  }
  // ... proceed
});
```

---

## 14. Success Criteria

| Criteria | Measured By |
|----------|-------------|
| Zero-friction chat | User can start chatting immediately, no setup |
| Implicit sessions | User never sees "instance" or "session" terminology |
| Real-time streaming | Text, thinking, tools all stream naturally |
| Agent support | Can select agent per conversation |
| History access | Can browse and continue past conversations |
| Mobile-friendly | Works on phone with drawer navigation |
| XState visibility | All orchestration logic in inspectable machines |

---

## 15. What's Next

1. **Level 2 Spec**: Detailed technical implementation
2. **Project Setup**: Initialize SvelteKit, install dependencies
3. **Phase 1**: Build `SessionManagerMachine` + WebSocket handler
4. **Iterate**: Add features incrementally

---

**End of Level 1 Specification**

*This revision simplifies the original spec by leveraging Pi SDK capabilities and focusing XState on orchestration rather than re-implementing SDK features.*
