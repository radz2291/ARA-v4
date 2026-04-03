# ARA-v4 — Operational Instructions

Read this file completely before making any changes.

The constraints in §8 are **non-negotiable hard limits**, not guidelines.
Violating them requires an explicit override from the user.
If you detect a constraint is about to be breached during normal growth, stop and propose a decomposition BEFORE writing the code that would breach it.

§0 defines the Design Protocol — a mandatory design review gate before writing machine code.
This is not optional. It prevents bad architectural decisions from being baked into code
before you have a chance to review them.

---

## 0. Design Protocol (MANDATORY)

This protocol applies to ANY task that involves creating a new machine,
adding a new domain of behavior to an existing machine, or building a new
feature that spans more than one file.

### 0.1 What You Must Do Before Writing Machine Code

Before writing ANY machine code, you MUST produce a **Design Brief** and
present it to the user. A Design Brief has three parts:

**Part A — Actor Topology:**
```
List every actor that will exist for this feature.
For each actor:
  - Name
  - Responsibility (one sentence)
  - Who spawns it (parent)
  - What state it owns
  - What events it receives
  - What events it sends
```

**Part B — Event Catalog:**
```
List every new event type.
For each event:
  - Name
  - Payload shape
  - Who sends it
  - Who handles it
  - What state change it triggers
```

**Part C — File Change Map:**
```
List every file that will be modified or created.
For each file:
  - Path
  - What changes (one sentence)
  - Whether it's a new file or modification
```

### 0.2 When This Protocol Triggers

| Situation | Design Brief Required? |
|---|---|
| New machine from scratch | YES — full brief (A + B + C) |
| New domain added to existing machine | YES — full brief (A + B + C) |
| New event type added to existing machine | YES — Part B + C only |
| New action/guard in existing machine | NO — but state plan in §3 step 5 |
| New Svelte component (no new events) | NO — follow §5.3 |
| Bug fix or refactoring (no new behavior) | NO — follow §7 |

### 0.3 The Gate Rule

**Do NOT write machine code until the user explicitly approves the Design Brief.**

If the user says "go ahead" or "looks good" — proceed.
If the user requests changes — update the brief, present again.
If the user skips review ("just do it") — the brief is considered approved.

### 0.4 Why This Exists

Design decisions made implicitly while coding are invisible and unreviewable.
This protocol makes decisions explicit and reviewable BEFORE they become
structural debt. It costs 30 seconds of planning to save hours of refactoring.

---

## 1. System Overview

ARA-v4 is a SvelteKit app wrapping the Pi SDK into a multi-agent chat interface.

```
Single process, two servers:
  HTTP (port 3000)  → SvelteKit routes → SSR + static UI
  WS   (port 8080)  → WebSocket       → real-time bidirectional events

Data flow:
  Browser ↔ WebSocket ↔ SessionRouterMachine ↔ Pi SDK ↔ LLM API

Agent injection:
  Agents are discovered from ~/.pi/agent/agents/ and .pi/agents/.
  System prompts are injected per-turn via before_agent_start extension hook.
  Agent switching is metadata-only — no session disposal.
```

Tech stack: SvelteKit, Svelte 5 (runes), XState v5, TailwindCSS 3, Pi SDK, ws

**Architecture:** Decomposed into routing-only parent machines + per-conversation child actors.
New features plug in as Pi extension factories — no custom pipeline needed.
See `docs/ARCHITECTURE.md` for the full design.

---

## 2. Project File Map

This map shows the target structure. It may drift from filesystem reality as features
are added — when it does, update this map as part of the change. If a file exists in
the filesystem but not here, read it before editing and add it to the map.

```
src/
├── hooks.server.ts                          ← WS server init, localhost-only
├── lib/
│   ├── server/
│   │   ├── agents.ts                        ← Agent discovery (AGENT.yaml + SYSTEM.md)
│   │   ├── websocket.ts                     ← WS handler, routes ClientMessage → router
│   │   ├── sessionFactory.ts                ← SDK session creation + Pi extension composition
│   │   ├── conversationFactory.ts           ← Domain types, WS utils, context helpers
│   │   ├── machines/
│   │   │   ├── sessionRouterMachine.ts       ← ROUTER: client connections, spawns children
│   │   │   ├── conversationMachine.ts        ← CHILD: one SDK session lifecycle
│   │   │   ├── historyMachine.ts             ← Session history from disk
│   │   │   └── index.ts
│   ├── client/
│   │   ├── machines/
│   │   │   ├── chatRouterMachine.ts          ← ROUTER: WS transport, spawns children
│   │   │   ├── conversationMachine.ts        ← CHILD: one conversation's messages + streaming
│   │   │   ├── appMachine.ts                ← App-level state (theme, sidebar)
│   │   │   └── index.ts
│   │   ├── stores/                          ← Svelte stores (projections of machine state)
│   │   │   ├── chatStore.ts                 ← Bridges router + children to Svelte reactivity
│   │   │   └── appStore.ts
│   │   ├── components/
│   │   │   ├── Chat/                        ← Chat UI: messages, input, tool calls
│   │   │   └── Layout/                      ← Shell, header, sidebar
│   │   └── utils.ts
│   └── shared/
│       ├── types/
│       │   ├── events.ts                    ← ClientMessage + ServerMessage protocol
│       │   ├── conversation.ts              ← Display types (DisplayMessage, Conversation)
│       │   ├── sdk.ts                       ← SdkEvent type discriminated union
│       │   └── index.ts
│       ├── conversationReducer.ts           ← Pure: SDK event → conversation state transform
│       └── displayMapper.ts                 ← Pure: SDK messages → DisplayMessage[]
└── routes/
    ├── +layout.svelte
    ├── +page.svelte
    ├── chat/+page.svelte
    ├── agents/+page.svelte
    ├── history/+page.svelte
    ├── library/+page.svelte
    └── settings/+page.svelte
```

> **Mirror pairs:** sessionRouterMachine ↔ chatRouterMachine are mirrors.
> conversationMachine (server) ↔ conversationMachine (client) are mirrors.
> When editing one side, always read the counterpart.

---

## 3. Mandatory Pre-Edit Procedure

Before writing ANY code change, execute these steps IN ORDER:

1. **Read the target file** — the file you are about to modify
2. **Read the types file** — `src/lib/shared/types/events.ts` or `conversation.ts` or `sdk.ts` depending on what you're touching
3. **Read the counterpart machine** — if editing sessionRouterMachine, read chatRouterMachine (and vice versa). If editing server conversationMachine, read client conversationMachine. They are mirrors.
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

### 4.2 Machine Logic vs Business Logic (CRITICAL)

Machines must be **dumb declarative orchestrators**. They define states, transitions,
and wiring. They must NOT contain business logic — domain computations that can be
expressed as pure functions independent of XState.

**Machine logic** (belongs in the machine):
- State definitions and transitions
- Which action to call on which event
- Which actor to invoke in which state
- Guards that check machine state ("are we streaming?")

**Business logic** (belongs in separate files):
- How messages transform given an SDK event
- How conversations are constructed from parts
- How display messages are derived from SDK messages
- How titles are extracted from message content

Pattern:
```ts
// ✅ CORRECT — machine delegates to business logic
// conversationReducer.ts (pure, no XState dependency, independently testable)
export function applySdkEvent(messages: Message[], event: SdkEvent): Message[] {
  switch (event.type) {
    case 'message_start': return [...messages, createAssistantMessage()];
    case 'message_update': return applyDelta(messages, event);
    // ...
  }
}

// chatRouterMachine.ts or conversationMachine.ts (dumb orchestrator)
actions: {
  handleSdkEvent: assign({
    messages: ({ context, event }) => applySdkEvent(context.messages, event)
  })
}
```

```ts
// ❌ WRONG — business logic baked into assign action
assign({
  messages: ({ context, event }) => {
    const newMessages = [...context.messages];
    const lastIdx = newMessages.length - 1;
    const lastMsg = newMessages[lastIdx];
    if (lastMsg?.role === 'assistant' && lastMsg.isStreaming) {
      // 50 lines of domain computation inline in the machine
      if (event.assistantMessageEvent.type === 'text_delta') {
        newMessages[lastIdx] = { ...lastMsg, content: lastMsg.content + ... };
      }
    }
    return newMessages;
  }
})
```

Test for violation: can you unit-test the function without importing anything from XState?
If no, business logic is tangled with machine logic.

File convention: business logic functions live in files named after the domain,
NOT in the machine file. Examples:
- `src/lib/shared/conversationReducer.ts` — message transformation logic
- `src/lib/server/conversationFactory.ts` — conversation creation logic
- `src/lib/shared/displayMapper.ts` — SDK message → display message mapping

### 4.3 Pure vs Impure Separation (CRITICAL)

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

### 4.4 Immutability

Always create new Maps, Sets, and arrays. Never mutate:

```ts
// ✅
const newConversations = new Map(context.conversations);
newConversations.set(id, { ...conv, agent: newAgent });

// ❌
context.conversations.set(id, conv);
```

### 4.5 States, Not Flags

Use XState states for behavior modeling. Do not add boolean flags to context for control flow that belongs in the state chart.

### 4.6 Agent System Prompt Injection

Agents are NOT recreated on switch. The `agentRef` object (`{ current: string | null }`) lives
in the conversationMachine's context. The `before_agent_start` Pi extension hook closes over this
ref and reads `agentRef.current` each turn. Switching agents mutates `agentRef.current` — no new
session, no new extension factory.

This is an intentional exception to §4.3: the assign action `assignSetAgent` mutates
`context.agentRef.current` alongside returning the new context. This is acceptable because:
1. The mutation is to a ref object specifically designed for this pattern
2. The ref is owned by this actor — not shared across actors
3. The alternative (WeakMap) was a §8.4 violation

When changing agent behavior, modify the agent's SYSTEM.md file — not the machine code.

---

## 5. Change Patterns by Layer

### Adding a new ClientMessage type:

1. Add type to `src/lib/shared/types/events.ts` (ClientMessage union)
2. Add corresponding ServerMessage type if the server responds
3. Add route case in `src/lib/server/websocket.ts` → `routeMessage()`
4. Add event type to SessionRouterMachine (event union + handler)
5. Add event type to ChatRouterMachine (event union + handler)
6. Add forwarder action in ChatRouterMachine if client-initiated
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
4. Dispatch events to the chatRouterMachine via the store, never call WebSocket directly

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

## 8. Structural Circuit Breakers (HARD CONSTRAINTS)

These rules prevent architectural decay during incremental development.
They are enforced at edit time, not retroactively.
When any threshold is reached, you MUST decompose before adding new functionality.

### 8.1 Machine Size Limit

**Maximum 200 lines of machine definition (the `createMachine({...})` body).**

This counts the `createMachine()` call itself — states, transitions, entry/exit, invoke blocks.
Type definitions, helpers, and actor factories outside the machine definition do not count.

If a machine exceeds 200 lines, decompose domains into child actors.
A machine that manages multiple entities (conversations, clients, sessions) MUST spawn
a child actor per entity rather than managing entity state inline.

Decomposition pattern:
```
// BEFORE (violation): parent holds entity state in Maps
context: {
  conversations: Map<string, { ... state ... }>
}

// AFTER (correct): parent spawns children, holds references
context: {
  conversationActors: Map<string, ActorRef>
}
```

### 8.2 Event Handler Limit

**Entity machines: maximum 10 event types. Router machines: no hard limit, but apply the forwarder test.**

An **entity machine** owns domain state (messages, streaming, session) and makes decisions.
These MUST stay under 10 event types. If you exceed 10, a domain is leaking into the machine
that belongs in a child actor.

A **router machine** owns no domain state — it spawns children and forwards events.
Routers naturally handle many event types because forwarding IS the job. Instead of counting
events, apply the **forwarder test**: for each event in a router's `on` block, the handler
MUST be one of:

1. **Forward to child** — `sendTo(childRef, event)`
2. **Forward to transport** — `sendTo('transport', { type: 'TRANSPORT_SEND', payload })`
3. **Spawn/destroy child** — assign that adds/removes from `conversationActors` Map
4. **Trivial assign** — single-field context update with no branching logic

If a handler does anything beyond these 4 categories (business logic, complex branching,
state transitions beyond active/inactive), it's a domain concern that belongs in a child.

**The smell to watch for:** a router handler that contains a `switch` statement, a loop
with conditional logic, or more than 3 lines of code. That's an entity hiding in a router.

### 8.3 Action Count Limit

**Maximum 15 named actions in a machine's setup block.**

This includes assign actions, effect actions, and forwarder actions.
If you need more than 15, the machine is doing too much — decompose.

Exception: generic forwarders that collapse multiple message types into one
action (e.g., a single `forwardToTransport` that handles any ClientMessage)
do not count individually.

### 8.4 No Module-Level Mutable State

**Mutable state lives inside actors. Module-level state is forbidden except for initialization roots.**

This includes:
- Module-level `WeakMap`, `Map`, `Set`, arrays, or objects that accumulate state
- Closures that capture and mutate variables across invocations
- Singleton caches that grow unbounded

**Initialization roots** are the ONE exception. These are module-level variables that
give the actor system its entry points. They are acceptable IF they meet ALL three criteria:

1. **Singleton** — created once, lives for the process lifetime (or explicitly stopped)
2. **No growth** — does not accumulate entries over time (not a cache, not a registry)
3. **Explicit lifecycle** — has a documented create/stop/shutdown path

Examples of valid initialization roots:
```ts
// ✅ Singleton actor — created once, stopped on shutdown
let routerActor: ActorRef | null = null;
export function getRouter() { if (!routerActor) routerActor = createActor(routerMachine); return routerActor; }
export function shutdown() { routerActor?.stop(); routerActor = null; }

// ✅ Factory closure — mutable state encapsulated, not at module scope
function createStore() {
  let actor = createActor(machine); // inside closure, not module-level
  return { start: () => actor.start(), stop: () => { actor.stop(); actor = null; } };
}
```

Examples of violations:
```ts
// ❌ Accumulates without bound
class SessionCache { sessions: Map<string, Session> = new Map(); }  // module-level

// ❌ WeakMap escape hatch that bypasses actor context
const sessionRefs = new WeakMap<AgentSession, string>();  // outside any actor

// ❌ Shared mutable state accessed by multiple actors
let currentAgent: string | null = null;  // should be in the owning actor's context
```

### 8.5 Unbounded Collection Guard

**Every collection (Map, Set, array) in context that grows during runtime
MUST have an explicit eviction or cleanup mechanism defined at creation time.**

Before adding a `.set()` or `.push()` to a context collection, answer:
1. When is this entry removed?
2. What triggers removal?
3. What cleanup runs on removal (dispose, unsubscribe, close)?

Write the cleanup as part of the same change that adds the collection entry.
Do not leave cleanup for "later" — later never comes.

### 8.6 Cross-Machine Change Awareness

**When modifying a machine that has a counterpart mirror (sessionRouter ↔ chatRouter),
count the number of files your change touches. If the answer is > 4 files, you MUST
extract the feature into its own child actor on both sides rather than adding it inline
to both parent machines.**

This threshold catches features that would add event types, actions, and handlers
across both machines simultaneously — the exact pattern that created the current
monolith. If the feature genuinely cannot be extracted (requires deep integration with
both parents), document the exception and request user approval before proceeding.

---

## 9. Testing

Run `npm run check` to verify TypeScript compilation after any change.
The project has no automated test suite — verify changes manually through the UI.
