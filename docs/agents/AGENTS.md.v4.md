# ARA-v4 — Operational Instructions

Read this file completely before making any changes.

---

## 1. System Overview

ARA-v4 is a SvelteKit app wrapping the Pi SDK into a multi-agent chat interface.

```
Single process, two servers:
  HTTP (port 3000)  → SvelteKit routes → SSR + static UI
  WS   (port 8080)  → WebSocket       → real-time bidirectional events

Data flow:
  Browser ↔ WebSocket ↔ SessionManagerMachine ↔ Pi SDK ↔ LLM API

Agent injection:
  Agents are discovered from ~/.pi/agent/agents/ and .pi/agents/.
  System prompts are injected per-turn via before_agent_start extension hook.
  Agent switching is metadata-only — no session disposal.
```

Tech stack: SvelteKit, Svelte 5 (runes), XState v5, TailwindCSS 3, Pi SDK, ws

---

## 2. Project File Map

Memorize this structure. Always read relevant files before editing.

```
src/
├── hooks.server.ts                          ← WS server init, localhost-only
├── lib/
│   ├── server/
│   │   ├── agents.ts                        ← Agent discovery (AGENT.yaml + SYSTEM.md)
│   │   ├── websocket.ts                     ← WS handler, routes ClientMessage → machine
│   │   └── machines/
│   │       ├── sessionManagerMachine.ts      ← CORE: session lifecycle, SDK orchestration
│   │       ├── historyMachine.ts             ← Session history from disk
│   │       └── index.ts
│   ├── client/
│   │   ├── machines/
│   │   │   ├── chatMachine.ts               ← CORE: connection, conversations, streaming
│   │   │   ├── appMachine.ts                ← App-level state
│   │   │   └── index.ts
│   │   ├── stores/                          ← Svelte stores (projections of machine state)
│   │   │   ├── chatStore.ts
│   │   │   └── appStore.ts
│   │   ├── components/
│   │   │   ├── Chat/                        ← Chat UI: messages, input, tool calls
│   │   │   └── Layout/                      ← Shell, header, sidebar
│   │   └── utils.ts
│   └── shared/
│       └── types/
│           ├── events.ts                    ← ClientMessage + ServerMessage protocol
│           ├── conversation.ts              ← Display types (DisplayMessage, Conversation)
│           ├── sdk.ts                       ← SdkEvent type discriminated union
│           └── index.ts
└── routes/
    ├── +layout.svelte
    ├── +page.svelte
    ├── chat/+page.svelte
    ├── agents/+page.svelte
    ├── history/+page.svelte
    ├── library/+page.svelte
    └── settings/+page.svelte
```

---

## 3. Mandatory Pre-Edit Procedure

Before writing ANY code change, execute these steps IN ORDER:

1. **Read the target file** — the file you are about to modify
2. **Read the types file** — `src/lib/shared/types/events.ts` or `conversation.ts` or `sdk.ts` depending on what you're touching
3. **Read the counterpart machine** — if editing sessionManagerMachine, read chatMachine. If editing chatMachine, read sessionManagerMachine. They are mirrors.
4. **Read the WS handler** — `src/lib/server/websocket.ts` if you're adding client message types
5. **State the change plan** — briefly describe what events, states, actions, and files your change touches before writing code

Do NOT skip step 5. Stating the plan prevents cascading errors.

---

## 4. Architecture Conventions

### 4.1 Naming Patterns

```
Assign actions (pure):  assignClientConnected, assignPendingClient
Effect actions (impure): effectSendMessage, effectAbort
Guards:                  belowMaxConversations, conversationExists, isAgentEnd
Events:                  CLIENT_CONNECTED, SEND_MESSAGE, SET_AGENT (SCREAMING_SNAKE)
Machine states:          ready, creatingConversation, streaming, idle
```

### 4.2 Pure vs Impure Separation (CRITICAL)

State changes and side effects live in SEPARATE actions:

```ts
// ✅ CORRECT — assign for state, plain action for effects
on: {
  CLIENT_CONNECTED: {
    actions: ['assignClientConnected', 'effectClientConnected'],
  },
}

// ❌ WRONG — mixing state mutation and side effects
actions: {
  handleConnect: ({ context, event }) => {
    // mutate context AND send websocket message in the same action
  }
}
```

Assign actions return new context. Effect actions read context and perform I/O. Never combine them.

### 4.3 Immutability

Always create new Maps, Sets, and arrays. Never mutate:

```ts
// ✅
const newConversations = new Map(context.conversations);
newConversations.set(id, { ...conv, agent: newAgent });

// ❌
context.conversations.set(id, conv);
```

### 4.4 States, Not Flags

Use XState states for behavior modeling. Do not add boolean flags to context for control flow that belongs in the state chart.

### 4.5 Agent System Prompt Injection

Agents are NOT recreated on switch. The `sessionAgentRefs` WeakMap stores the current agent name keyed by AgentSession. The `before_agent_start` extension hook reads this ref and appends the SYSTEM.md content per-turn.

When changing agent behavior, modify the agent's SYSTEM.md file — not the machine code.

---

## 5. Change Patterns by Layer

### Adding a new ClientMessage type:

1. Add type to `src/lib/shared/types/events.ts` (ClientMessage union)
2. Add corresponding ServerMessage type if the server responds
3. Add route case in `src/lib/server/websocket.ts` → `routeMessage()`
4. Add event type to SessionManagerMachine (event union + handler)
5. Add event type to ChatMachine (event union + handler)
6. Add forwarder action in ChatMachine if client-initiated
7. Update Svelte component to dispatch the event

### Adding a new state to a machine:

1. Read BOTH the machine and its counterpart
2. Add the state to the machine definition
3. Add entry/exit actions if needed (separate assign and effect)
4. Update the guard list if the state affects routing
5. Check if the counterpart machine needs a corresponding state change
6. Verify the SDK event handling in `applyKnownSdkEvent` if the state is streaming-related

### Adding a new Svelte component:

1. Place in the correct directory under `src/lib/client/components/`
2. Use Svelte 5 runes ($state, $derived, $effect) — not legacy Svelte stores directly
3. Import types from `$lib/shared/types/` — never define local duplicates
4. Dispatch events to the chatMachine via the store, never call WebSocket directly

---

## 6. Common Pitfalls

- **Do not use `(context as any)._tempData`** — the existing code does this in one place for resume messages. This is a known hack. Do not replicate it. Use the assign+effect pattern properly.
- **Do not recreate SDK sessions on agent switch** — agent switching is metadata-only via `updateSessionAgent()`.
- **Do not add business logic to Svelte components** — components are projections of machine state. Logic lives in machines.
- **Do not skip the types files** — every machine event and message must be typed in the shared types. Untyped events are the fastest path to runtime errors.
- **Do not use `as any` casts** — if TypeScript complains, fix the types, don't suppress them.
- **Do not modify Pi SDK internals** — treat `AgentSession`, `SessionManager`, `ModelRegistry`, etc. as black boxes.

---

## 7. Error Recovery

When a change causes type errors or runtime failures:

1. Read the full error message
2. Identify whether it's a type error (compile-time) or runtime error
3. For type errors: read the relevant type definition in `src/lib/shared/types/`, then fix the usage site
4. For runtime errors: check the machine state chart — the error is almost always a missing event handler or a wrong transition target
5. Never attempt to fix errors by widening types to `any` — narrow the problem instead

---

## 8. Testing

Run `npm run check` to verify TypeScript compilation after any change.
The project has no automated test suite — verify changes manually through the UI.
