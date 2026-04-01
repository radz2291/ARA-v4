# ARA-v4 Development Instructions

This file defines the rules and patterns for working on ARA-v4 (Advanced Resolution Agent).
Read this completely before making any code changes.

---

## 1. Architecture Overview

```
Single-process SvelteKit app
├── HTTP server (port 3000) — serves UI via SvelteKit routes
└── WebSocket server (port 8080) — real-time bidirectional communication

Client ↔ WebSocket ↔ SessionManagerMachine ↔ Pi SDK
```

**Ports**: HTTP=3000, WS=8080. Localhost only.

**Tech stack**: SvelteKit + Svelte 5, XState v5, TailwindCSS 3, Pi SDK, ws

---

## 2. XState-First Rule (CRITICAL)

> **All client state lives in XState machines. Svelte stores are thin read-only projections.**

When you need state:
1. Add it to the appropriate machine's context
2. Add actions/guards that mutate it
3. Add events that trigger those actions
4. Create a thin derived store projection if components need it
5. Components NEVER hold business logic state in `writable()` stores

**Machine ownership:**
- `chatMachine` — conversations, messages, streaming, agents, active conversation
- `appMachine` — theme, sidebar, mobile drawer, initialization
- `sessionManagerMachine` (server) — SDK sessions, clients, conversations

**Forbidden patterns:**
- ❌ `writable()` with business logic inside
- ❌ Handle SDK events in stores (parse in machine actions instead)
- ❌ Duplicated state in both machine and store
- ❌ Smart stores with `update()` callbacks doing business logic

**Required patterns:**
- ✅ Machine actions own all mutations
- ✅ Stores are `derived()` projections: `derived(machineStore, $s => $s.context.field)`
- ✅ Components send events to machines, machines transition, UI reacts
- ✅ Reading a machine's definition = understanding the full behavior of that domain

---

## 3. File Organization

```
src/
├── lib/
│   ├── server/
│   │   ├── agents.ts                          # Agent discovery + SYSTEM.md loading
│   │   ├── websocket.ts                       # WS handler, routes messages to machine
│   │   └── machines/
│   │       └── sessionManagerMachine.ts        # THE server state machine
│   ├── client/
│   │   ├── machines/
│   │   │   ├── chatMachine.ts                 # Chat state (conversations, messages, agents)
│   │   │   ├── appMachine.ts                  # App shell state (theme, sidebar)
│   │   │   └── index.ts                       # Re-exports
│   │   ├── stores/
│   │   │   ├── chatStore.ts                   # Thin projection of chatMachine
│   │   │   ├── appStore.ts                    # Thin projection of appMachine
│   │   │   └── transportStore.ts              # Dumb WS transport only
│   │   ├── components/
│   │   │   ├── Chat/                          # ChatPage, Message, ChatInput, etc.
│   │   │   └── Layout/                        # AppShell, Header, Sidebar
│   │   └── utils.ts                           # Shared helpers (if needed)
│   └── shared/
│       └── types/
│           ├── events.ts                      # ClientMessage, ServerMessage, AgentInfo
│           ├── sdk.ts                          # SdkEvent union
│           ├── conversation.ts                # Conversation, DisplayMessage types
│           └── index.ts                       # Re-exports
├── routes/
│   ├── +layout.svelte                         # AppShell wrapper
│   ├── +page.svelte                           # Redirect to /chat
│   ├── chat/+page.svelte                      # Chat view
│   ├── agents/+page.svelte                    # Agent browser (dual-mode: launch/switch)
│   ├── history/+page.svelte                   # Session history (Slice 4)
│   ├── library/+page.svelte                   # Library (placeholder)
│   └── settings/+page.svelte                  # Settings (placeholder)
└── hooks.server.ts                            # WS server init on startup
```

### File ownership rules

| File | Owns | Does NOT own |
|------|------|-------------|
| `transportStore.ts` | WS connect/send/receive raw JSON | Business logic, state |
| `chatMachine.ts` | ALL chat state + transitions | WebSocket transport |
| `chatStore.ts` | Thin projections of chatMachine | Business logic |
| `appMachine.ts` | Theme, sidebar, mobile drawer | Chat state |
| `appStore.ts` | Thin projections of appMachine | Business logic |
| `sessionManagerMachine.ts` | Server-side sessions, clients | Client state |
| `websocket.ts` | Message routing (client msg → machine event) | State |

---

## 4. WebSocket Protocol

All messages are JSON. Types defined in `src/lib/shared/types/events.ts`.

### Client → Server

| Type | Purpose |
|------|---------|
| `CREATE_CONVERSATION` | Start new chat (optional `agent`, `thinkingLevel`) |
| `SEND_MESSAGE` | User message to active conversation |
| `ABORT` | Cancel streaming response |
| `SWITCH_CONVERSATION` | Change active conversation |
| `DISPOSE_CONVERSATION` | Delete a conversation |
| `SET_AGENT` | Change agent on existing conversation |
| `LIST_AGENTS` | Request agent discovery |
| `LOAD_HISTORY` | Request session history |

### Server → Client

| Type | Purpose |
|------|---------|
| `CONVERSATION_CREATED` | New conversation with summary |
| `CONVERSATION_DISPOSED` | Conversation removed |
| `CONVERSATIONS_LIST` | All conversations (on reconnect) |
| `CONVERSATION_UPDATED` | Agent changed on conversation |
| `SDK_EVENT` | Streaming SDK event (message, tool, thinking) |
| `AGENTS_LIST` | Discovered agents |
| `HISTORY_LOADED` | Past sessions |
| `ERROR` | Server error |

---

## 5. Agent System

### How agents work

Agent switching is **metadata-only**. The session is never recreated.

1. Each SDK session gets a `before_agent_start` extension that closes over a mutable `agentRef`
2. `SET_AGENT` just updates `agentRef.current` — takes effect on next prompt
3. Before each turn, the extension reads `agentRef.current`, loads `SYSTEM.md`, injects into system prompt
4. Conversation history is fully preserved across agent switches

### Agent discovery

`src/lib/server/agents.ts` scans:
- `~/.pi/agent/agents/{category}/{name}/AGENT.yaml` + `SYSTEM.md` (global)
- `.pi/agents/{category}/{name}/AGENT.yaml` + `SYSTEM.md` (project)

Results are cached per `cwd`. Call `invalidateAgentCache()` after filesystem changes.

### Agents page (/agents)

Dual-mode:
- **Launch** (default): direct nav → pick agent → `createConversation({ agent })` → new chat
- **Switch** (`?mode=switch`): from gear icon → pick agent → `setAgent(convId, agent)` → back to chat

---

## 6. UI/UX Patterns

### Color palette
Custom Tailwind color `ara` (sky-blue: ara-100 through ara-900). Use `ara-600` for primary actions, `ara-400` for accents.

### Sidebar
- Chat titles only, no agent names
- Routes: `/chat`, `/agents`, `/history`, `/library`, `/settings`
- Active route highlighted

### Agent toolbar (ChatPage)
- Shows current agent badge (or "Default")
- Gear icon links to `/agents?mode=switch`

### Component patterns
- Use Svelte 5 runes (`$props`, `$derived`, `$effect`)
- XState integration via subscribe + writable stores (not `useMachine`)
- Auto-scroll on new messages
- Responsive: sidebar collapses to drawer on mobile (<768px)

---

## 7. Naming Conventions

| Category | Convention | Example |
|----------|-----------|---------|
| Machine files | `{domain}Machine.ts` | `chatMachine.ts` |
| Store files | `{domain}Store.ts` | `chatStore.ts` |
| Events | UPPER_SNAKE_CASE | `SEND_MESSAGE`, `CONVERSATION_CREATED` |
| Machine context fields | camelCase | `activeConversationId`, `isStreaming` |
| Component files | PascalCase.svelte | `ChatPage.svelte`, `MessageList.svelte` |
| Server message types | Past tense or noun | `CONVERSATION_CREATED`, `AGENTS_LIST` |
| Client message types | Imperative | `CREATE_CONVERSATION`, `SEND_MESSAGE` |
| Action names in machines | verbNoun | `setTheme`, `clearInput`, `selectConversation` |
| Guard names in machines | has/is prefix | `hasInput`, `isStreaming` |

---

## 8. Server-Side Patterns

### sessionManagerMachine

Single machine manages everything on the server:
- Client connections (register/unregister)
- SDK sessions (create/dispose/subscribe)
- Message forwarding (client → SDK prompt → SDK events → client broadcast)
- Agent metadata (per conversation)

### Extensions via Pi SDK

When creating SDK sessions, pass `extensionFactories` to `DefaultResourceLoader`:
```typescript
new DefaultResourceLoader({
  cwd: process.cwd(),
  extensionFactories: [myExtension],
});
```

Use `before_agent_start` hook for per-turn system prompt injection. Never use `systemPromptOverride` for dynamic agent switching.

---

## 9. Git Conventions

- One commit per logical change
- Format: `type: description` (feat/fix/refactor/docs)
- TypeScript must compile clean before commit (`npx svelte-check`)
- Update `docs/completion-checklist.md` after slice completion

---

## 10. Before Making Changes Checklist

Before writing any code, verify:
1. Does this state belong in a machine? (If yes → machine context + actions)
2. Does this require a new event type? (If yes → add to `events.ts`)
3. Is this a server or client concern? (Never mix)
4. Does the machine definition tell the full story? (If not, you're putting logic in the wrong place)
5. After changes: `npx svelte-check --tsconfig ./tsconfig.json` must pass with 0 errors
