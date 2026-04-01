# ARA-v5 Development Instructions

This document defines the architecture, rules, and patterns for ARA-v5 (Advanced Resolution Agent).
All code must follow these rules.

---

## 1. Architecture Overview (Actor-Based)

Single-process SvelteKit app using an actor-based system.

```
Client ↔ WebSocket ↔ SessionManager (root actor)
                         ├── ConversationActor (per conversation)
                         │     ├── Agent state
                         │     ├── SDK session
                         │     └── Streaming lifecycle
                         └── (optional) ClientActor
```

**Ports**: HTTP=3000, WS=8080 (localhost only)

**Tech stack**: SvelteKit + Svelte 5, XState v5, TailwindCSS 3, Pi SDK, ws

### Core Principle

> The system is a graph of actors.
> Each domain is isolated, event-driven, and owns its own state.

---

## 2. Actor-First Rule (CRITICAL)

> All business logic lives inside actors (XState machines).
> Machines are not global state containers — they are isolated domains.

### Rules

* Each conversation = one actor
* Actors communicate only via events
* No shared mutable state between actors
* Parent actors orchestrate, children own logic

### Hierarchy

* `sessionManagerMachine` (server root)

  * spawns `ConversationActor`
* `chatMachine` (client root)

  * mirrors server state
* `appMachine`

  * UI-only state

---

## 3. Determinism Rule (CRITICAL)

> A machine must be fully understandable from its definition alone.

### Forbidden

* ❌ Global mutable state (e.g. maps outside machines)
* ❌ External references like `contextRef`
* ❌ Hidden state not in context

### Required

* ✅ All state lives in context
* ✅ All changes happen via events
* ✅ Same input → same result (predictable)

---

## 4. Immutability Rule

> Context must be updated immutably.

### Forbidden

* ❌ Mutating Map/Set directly
* ❌ Object mutation inside `assign`

### Required

* ✅ Always create new copies

Example:

```ts
assign(({ context }) => {
  const newMap = new Map(context.conversations);
  newMap.set(id, conversation);
  return { ...context, conversations: newMap };
});
```

---

## 5. Side Effects Rule

> State updates must be pure. Side effects must be isolated.

### Forbidden

* ❌ API calls inside `assign`
* ❌ WebSocket send inside `assign`
* ❌ Logging mixed with state mutation

### Required

* ✅ Separate actions for effects

Pattern:

```ts
actions: [
  assign(updateContext),
  'broadcastUpdate'
]
```

---

## 6. File Organization

```
src/
├── lib/
│   ├── server/
│   │   ├── websocket.ts
│   │   └── machines/
│   │       ├── sessionManagerMachine.ts
│   │       └── conversationMachine.ts   # NEW (per conversation actor)
│   ├── client/
│   │   ├── machines/
│   │   │   ├── chatMachine.ts
│   │   │   ├── appMachine.ts
│   │   │   └── index.ts
│   │   ├── stores/
│   │   │   ├── chatStore.ts
│   │   │   ├── appStore.ts
│   │   │   └── transportStore.ts
│   │   ├── components/
│   │   └── utils.ts
│   └── shared/
│       └── types/
```

---

## 7. Machine Ownership

| Machine               | Owns                               |
| --------------------- | ---------------------------------- |
| sessionManagerMachine | client connections, actor spawning |
| conversationMachine   | SDK session, agent, streaming      |
| chatMachine           | UI chat state                      |
| appMachine            | UI shell state                     |

---

## 8. Server Architecture

### sessionManagerMachine (root)

Responsibilities:

* Manage WebSocket clients
* Spawn ConversationActors
* Route messages to correct actor

Does NOT:

* Handle SDK logic
* Handle agent logic
* Handle streaming

---

### conversationMachine (per conversation)

Each conversation is isolated.

Owns:

* SDK session lifecycle
* Agent state
* Streaming state
* SDK event subscription

Lifecycle:

```
idle → ready → streaming → ready → disposed
```

---

## 9. SDK Integration Pattern

> SDK is treated as an external event source.

Flow:

```
SDK → adapter → machine event → state update → UI
```

### Rules

* SDK events must be converted into machine events
* No direct SDK logic in UI or stores
* Subscription must be cleaned up on disposal

---

## 10. Agent System

### Principles

* Agent is part of conversation state
* Agent switching is event-driven
* No session recreation required

### Flow

1. `SET_AGENT` event updates conversation context
2. Next `prompt()` uses new agent
3. System prompt injected via `before_agent_start`

### Forbidden

* ❌ Global agent maps
* ❌ Mutable refs outside actor

---

## 11. WebSocket Protocol

All messages are JSON.

### Client → Server

* CREATE_CONVERSATION
* SEND_MESSAGE
* ABORT
* SWITCH_CONVERSATION
* DISPOSE_CONVERSATION
* SET_AGENT

### Server → Client

* CONVERSATION_CREATED
* CONVERSATION_DISPOSED
* CONVERSATION_UPDATED
* SDK_EVENT
* ERROR

---

## 12. Client-Side Rule

> UI is a projection of machine state.

### Forbidden

* ❌ Business logic in Svelte stores
* ❌ SDK parsing in components

### Required

* ✅ Stores are derived projections
* ✅ Components send events only

---

## 13. Naming Conventions

| Category | Convention           |
| -------- | -------------------- |
| Machines | `{domain}Machine.ts` |
| Actors   | `{domain}Machine`    |
| Events   | UPPER_SNAKE_CASE     |
| Context  | camelCase            |
| Actions  | verbNoun             |
| Guards   | is/has prefix        |

---

## 14. Git Rules

* One logical change per commit
* `feat:` / `fix:` / `refactor:` / `docs:`
* Must pass `npx svelte-check`

---

## 15. Before Making Changes Checklist

1. Does this belong in an actor?
2. Is state stored in context?
3. Is mutation immutable?
4. Are side effects isolated?
5. Is logic deterministic?
6. Can the machine alone explain behavior?

If any answer is NO → redesign.

---

## Final Principle

> If the machine definition does not fully describe the system,
> the architecture is incorrect.

Everything must be traceable through:
**Event → Transition → State → Effect**
