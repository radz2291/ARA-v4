# Level 1 Specification (Final): Pi Web Manager

---

## 1. Vision

**Problem**: Pi is a powerful CLI tool, but users want a modern chat experience like Claude Code or ChatGPT - simple, conversational, no technical concepts exposed.

**Solution**: A web-based chat app built on **Pi SDK** (like OpenClaw) that feels like ChatGPT - you just chat. Under the hood it's powered by Pi's SDK, but users never see the complexity.

---

## 2. Paradigm: Pi SDK + Implicit Sessions

**Reference**: OpenClaw proves this approach works at scale.

**Key Insight**: Users don't need to know about "instances" or "sessions" - they just want to chat.

| User Sees | What Actually Happens |
|-----------|----------------------|
| Click "New Chat" | `createAgentSession()` creates SDK session |
| Click past conversation | Load session file, continue chatting |
| Switch between chats | Subscribe to different SDK session events |
| See "Chats" in sidebar | All active SDK sessions |
| See "History" in sidebar | Saved session files from disk |

**User Experience**: Just like ChatGPT. **Under the hood**: Pi SDK.

---

## 3. Design Philosophy

### UX Principles

| Principle | Description |
|-----------|-------------|
| **Familiar** | Like ChatGPT/Claude Code - zero learning curve |
| **Chat-first** | Just start typing, that's it |
| **Implicit** | No "instances", "sessions", "processes" exposed to users |
| **Mobile-first** | Works naturally on phone |
| **Zero-friction** | No forms, no setup, just chat |

### Visual Layout

```
Desktop:                              Mobile:
┌─────────┬───────────────────┐      ┌─────────────────────────┐
│ Sidebar │   Chat Area       │      │ Header + Chat           │
│         │                   │      │                         │
│ Chats   │   (messages)      │      │ (drawer on tap ☰)       │
│ History │                   │      │                         │
│         │   ─────────────   │      │                         │
│         │   (input)         │      │ (input at bottom)        │
└─────────┴───────────────────┘      └─────────────────────────┘
```

---

## 4. Goals

| Goal | Description |
|------|-------------|
| **G1** | Pi SDK - built on `@mariozechner/pi-coding-agent` |
| **G2** | Conversational UX - like ChatGPT, not a management console |
| **G3** | Real-time streaming - thinking, tools, text all flow naturally |
| **G4** | Agent support - select agent per conversation (optional) |
| **G5** | Library support - access skills/prompts within chat |
| **G6** | Two-layer XState - client (UI) + server (SDK) separation |
| **G7** | WebSocket communication - real-time bidirectional |
| **G8** | Page-based navigation - no modals, clean pages |
| **G9** | Mobile-first - responsive from start |
| **G10** | Implicit sessions - users never see "instance" concept |

---

## 5. Scope

### User Experience (Visible)

- **Conversational UI** - ChatGPT/Claude style, zero technical concepts
- **Chat sidebar** - "Chats" (active) + "History" (past conversations)
- **Just chat** - Click new chat, start typing, done
- **Agent selector** - Per-conversation, optional dropdown
- **Library access** - Skills/prompts available within chat
- **Settings** - Preferences only (theme, model defaults)

### Under The Hood (Hidden from Users)

- **Pi SDK integration** - `createAgentSession()` powers each conversation
- **Multiple SDK sessions** - One per active chat
- **Session persistence** - SDK's SessionManager + file storage
- **Resource loading** - SDK's DefaultResourceLoader for agents/skills

### Out of Scope

- Cloud/remote deployment
- User authentication (uses Pi's existing `~/.pi/agent/auth.json`)
- Built-in IDE features
- Collaborative editing
- Explicit "instance management" UI

---

## 6. User Experience

### 6.1 Main Chat View

```
┌────────────────────────────────────────────────────────────────┐
│  Pi Assistant                                    [Model ▼] [☰]│
├──────────┬─────────────────────────────────────────────────────┤
│          │                                                      │
│ Chats    │  ┌──────────────────────────────────────────────┐  │
│          │  │ 🤖 Thinking: Analyzing codebase...         │  │
│ ───────  │  │                                              │  │
│ ▸ + New  │  │ ┌──────────────────────────────────────────┐  │  │
│ ▸ Login  │  │ │ What files are in src/?                  │  │  │
│ ▸ Refact │  │ └──────────────────────────────────────────┘  │  │
│          │  │                                              │  │
│ ───────  │  │ ○ Reading file index.ts...                 │  │
│ History  │  │ ✓ Completed - 45 lines                      │  │
│          │  │                                              │  │
│          │  │ The src/ directory contains:                 │  │
│          │  │ - index.ts (main entry)                      │  │
│          │  │                                              │  │
│          │  └──────────────────────────────────────────────┘  │
│          │  ┌──────────────────────────────────────────────┐  │
│          │  │ Type a message...              [Send →]     │  │
│          │  └──────────────────────────────────────────────┘  │
├──────────┴─────────────────────────────────────────────────────┤
│ [Agent: none] [Tokens: 12.5k] [Cost: $0.02] [Project: ~/]      │
└────────────────────────────────────────────────────────────────┘
```

### 6.2 Sidebar Structure

```
Sidebar:
├── Chats (active conversations)
│   ├── + New Chat  ← Primary action
│   ├── Login form refactor  ← Auto-titled from first message
│   └── API documentation    ← Auto-titled
│
├── History (past conversations)
│   ├── Project X review
│   ├── Bug investigation
│   └── ...
│
└── (Bottom section)
    ├── Agents    ← Optional per-chat selection
    ├── Library   ← Skills/prompts access
    └── Settings  ← App preferences
```

### 6.3 New Chat Flow (Zero Friction)

```
User clicks "+ New Chat"
        │
        ▼
Empty chat window opens
        │
        ▼
User types message
        │
        ▼
Server creates SDK session automatically (hidden)
        │
        ▼
Response streams in real-time
        │
        ▼
Chat auto-titled from first message
```

**No forms. No setup. Just chat.**

### 6.4 Mobile Layout

```
┌────────────────────────────────────────┐
│  ☰ Pi Assistant     [current chat ▼]  │
│  ← Drawer        ← Quick switcher     │
├────────────────────────────────────────┤
│                                        │
│  Chat Messages + Input                 │
│                                        │
└────────────────────────────────────────┘

Drawer (tap ☰):
┌────────────────────────────────────────┐
│  ← Close                               │
│                                        │
│  💬 Chats                      →      │
│  📁 History                   →      │
│  🤖 Agents                   →      │
│  📚 Library                  →       │
│  ⚙️ Settings                 →       │
└────────────────────────────────────────┘
```

---

## 7. Architecture (Two-Layer XState)

```
Client (Svelte)              Server (Node.js)              Pi SDK
┌────────────────┐          ┌────────────────┐          ┌────────────────┐
│                │          │                │          │                │
│  AppMachine    │          │ SessionManager │          │                │
│  NavMachine    │◄── WS ──►│ Conversation   │◄── SDK ─►│ createAgent    │
│  SidebarMachine│          │ EventStream    │          │ Session        │
│  AgentPicker   │          │ AgentActivation│          │                │
│                │          │                │          │                │
└────────────────┘          └────────────────┘          └────────────────┘

     UI only                  SDK orchestration           Agent runtime
     (no SDK access)          (single SDK contact point)  (source of truth)
```

**Key Principle**: Client NEVER connects to SDK directly. All SDK access goes through server via WebSocket.

---

## 8. Data Flow

```
User types message
        │
        ▼
Client: { type: 'SEND_MESSAGE', text: 'Hello' }
        │
        ▼
WebSocket ─────────────────────────────────► Server
        │
        ▼
Server (ConversationMachine):
        session.prompt('Hello')
        │
        ▼
Pi SDK processes → streams events
        │
        ▼
Server receives: { type: 'text_delta', delta: 'H' }
        │
        ▼
WebSocket forwards ──────────────────────► Client
        │
        ▼
Client displays: "H" → "He" → "Hello"
```

---

## 9. Routes

| Route | Description |
|-------|-------------|
| `/` | Redirect to active chat or new chat |
| `/chat` | Active conversation (default) |
| `/chat/:id` | Specific conversation |
| `/history` | Past conversations (read-only) |
| `/history/:id` | View past conversation |
| `/agents` | Agent management |
| `/library` | Library browser (skills/prompts) |
| `/settings` | App settings |

**Note**: No `/instances` route - concept doesn't exist for users.

---

## 10. SDK Integration

### User Action → SDK Call Mapping

| User Action | Server SDK Call |
|-------------|-----------------|
| Click "+ New Chat" | `createAgentSession()` |
| Type message | `session.prompt(message)` |
| Switch chat | Unsubscribe current, subscribe target session |
| Continue old chat | `SessionManager.open(path)` |
| Close chat | `session.dispose()` |

### SDK Components Used

```typescript
import { 
  createAgentSession,
  SessionManager,
  AuthStorage,
  ModelRegistry,
  DefaultResourceLoader,
} from "@mariozechner/pi-coding-agent";

// One SDK session per conversation (server-side only)
const { session } = await createAgentSession({
  sessionManager: SessionManager.create(cwd),
  authStorage: AuthStorage.create(),
  modelRegistry: new ModelRegistry(authStorage),
  resourceLoader: new DefaultResourceLoader({ cwd }),
});

// Subscribe to streaming events
session.subscribe((event) => {
  // Forward to client via WebSocket
});
```

---

## 11. Technology Stack

| Layer | Technology |
|-------|------------|
| **Core Engine** | `@mariozechner/pi-coding-agent` SDK |
| **Frontend** | Svelte + SvelteKit |
| **State (Client)** | XState v5 |
| **State (Server)** | XState v5 |
| **Backend** | Node.js (Express + WebSocket) |
| **Communication** | WebSocket (ws) |
| **Styling** | TailwindCSS |
| **Auth** | Reuse Pi's `~/.pi/agent/auth.json` |
| **Sessions** | SDK's SessionManager |

---

## 12. Success Criteria

| Criteria | How to Measure |
|----------|----------------|
| Zero-friction chat | User can start chatting without any setup |
| Implicit sessions | User never sees "instance" or "session" concept |
| Natural switching | Click chat → instant load |
| ChatGPT feel | Users immediately know how to use it |
| Streaming | Thinking + text + tools display naturally |
| History | Past conversations accessible |
| Mobile | Works on phone |

---

## 13. Phases

| Phase | Focus |
|-------|-------|
| **1** | Server core - SessionManager, Conversation, EventStream machines |
| **2** | Client core - App, Navigation, WebSocket connection |
| **3** | Chat UI - Messages, Input, Sidebar |
| **4** | Features - Agents, Library, History |
| **5** | Polish - Styling, Mobile, Settings |

---

## 14. Summary

This app is **ChatGPT for Pi**:
- Users just chat - no technical concepts
- Under the hood: Pi SDK with multiple sessions
- Two-layer XState: client (UI) + server (SDK)
- WebSocket communication between layers
- Matches familiar Claude/ChatGPT UX
- Mobile-friendly, page-based, no modals

**The "instance" concept is entirely hidden from users. They just chat.**

---

**Level 1: Vision & User Experience - COMPLETE**

Next: Level 2 (Technical Implementation Details)
