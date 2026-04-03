# Design Brief: Extract UI State from chatRouterMachine

**Status:** Awaiting approval
**Scope:** Client-side only. Zero server changes.
**Goal:** Make the chatRouterMachine a pure router so it scales to 100+ features.

---

## The Real Problem

The chatRouterMachine is 198 lines with ~27 event types. That looks bad against
any circuit breaker. But let's be honest about what's actually happening:

The machine is already doing the right thing — it's a dumb router. No business logic.
No complex state transitions. Just: receive event → spawn child or forward to child or
forward to transport.

The problem isn't the machine. The problem is **five pieces of UI state that have
no business being in a state machine:**

```
agents: AgentInfo[]        ← fetched from server, displayed in a list
sessions: SessionInfo[]    ← fetched from server, displayed in a list
inputText: string          ← bound to a textarea
error: string | null       ← shown in a toast
```

These four fields force the machine to handle 6 events it shouldn't care about:
`SET_INPUT`, `CLEAR_INPUT`, `CLEAR_ERROR`, `AGENTS_LIST`, `HISTORY_LOADED`, `ERROR`

That's 6 events and ~30 lines of trivial `assign` calls that have nothing to do with
routing. They're view state that happens to live in a state machine because that's
where the WebSocket data arrives.

**The fix:** Move them out. Use Svelte 5 runes. The machine becomes a pure router
that only handles connection lifecycle + child lifecycle + forwarding. Everything
else flows through a thin reactive layer.

---

## Part A — Actor Topology

### After this change:

```
chatRouterMachine (pure router)
  │
  ├── context: conversationActors, activeConversationId, reconnectAttempts
  ├── NO: agents[], sessions[], inputText, error
  │
  ├── Invokes: wsTransport (fromCallback — unchanged)
  │
  └── Spawns: clientConversationMachine × N (unchanged)

chatStore (reactive bridge — gains direct state ownership)
  │
  ├── Owns via Svelte 5 $state: agents[], sessions[], inputText, error
  ├── Subscribes to router actor for: connected, conversations, activeId, isStreaming
  └── Receives AGENTS_LIST, HISTORY_LOADED, ERROR directly from transport
```

**What changed:**
- `agents`, `sessions`, `inputText`, `error` move from machine context → Svelte reactive state in chatStore
- 6 events removed from chatRouterMachine
- chatStore intercepts AGENTS_LIST, HISTORY_LOADED, ERROR before they reach the machine (or handles them in the subscription callback)
- SEND_MESSAGE no longer needs to clear inputText in the machine (chatStore clears it)

**What didn't change:**
- wsTransport actor — zero changes
- clientConversationMachine — zero changes
- All server-side machines — zero changes
- WebSocket protocol — zero changes
- All components — zero changes (they already read from store projections)

---

## Part B — Event Catalog

### Events REMOVED from chatRouterMachine:

| Event | Where it goes instead |
|---|---|
| `SET_INPUT` | Eliminated — chatStore writes directly to `$state` |
| `CLEAR_INPUT` | Eliminated — chatStore clears directly |
| `CLEAR_ERROR` | Eliminated — chatStore clears directly |
| `AGENTS_LIST` (as machine event) | chatStore handles in actor subscription callback |
| `HISTORY_LOADED` (as machine event) | chatStore handles in actor subscription callback |
| `ERROR` (as machine event) | chatStore handles in actor subscription callback |

### Events remaining in chatRouterMachine:

| Event | Purpose |
|---|---|
| `CONNECT` | Initiate WebSocket |
| `DISCONNECT` | Close WebSocket |
| `TRANSPORT_OPEN` | WS connected |
| `TRANSPORT_CLOSE` | WS disconnected |
| `CONVERSATION_CREATED` | Spawn child |
| `CONVERSATION_DISPOSED` | Remove child |
| `CONVERSATIONS_LIST` | Restore children on reconnect |
| `SESSION_RESUMED` | Spawn child with messages |
| `SDK_EVENT` | Forward to child |
| `CONVERSATION_UPDATED` | Forward to child |
| `SWITCH_CONVERSATION` | Update activeId + forward |
| `CREATE_CONVERSATION` | Forward to transport |
| `SEND_MESSAGE` | Optimistic child + transport |
| `ABORT` | Child finalize + transport |
| `DISPOSE_CONVERSATION` | Forward to transport |
| `SET_AGENT` | Forward to transport |
| `LIST_AGENTS` | Forward to transport |
| `LOAD_HISTORY` | Forward to transport |
| `RESUME_SESSION` | Forward to transport |
| `BRANCH_SESSION` | Forward to transport |

That's **20 events** — down from ~27. Still above 10, but let's be real:
10 of those are `forwardToTransport` passthroughs. The machine only *thinks* about
~10 events: transport lifecycle (4), child lifecycle (4), child routing (2).

### How AGENTS_LIST / HISTORY_LOADED / ERROR work after the change:

The wsTransport actor already unpacks server messages into typed events and sends
them back to the machine via `sendBack()`. These events still flow through the
machine — we just don't add `on` handlers for them in the machine definition.

Instead, chatStore's subscription callback reads the snapshot and extracts
agents/sessions/error from any incoming event that carries them. Two options:

**Option A (recommended):** Keep the events flowing through the machine but with
NO handler in the machine. chatStore's `actor.subscribe()` callback reads the
raw event from the actor's subscription and updates `$state` directly. The machine
ignores these events — they pass through harmlessly.

**Option B:** Intercept in wsTransport's `sendBack` — instead of sending the event
to the machine, call a callback that chatStore provides. More invasive, less clean.

Option A is simpler. XState machines silently ignore events they don't handle.
The transport sends `AGENTS_LIST` → machine ignores it → chatStore sees it in the
subscription and updates `$state`.

Wait — that's wrong. `actor.subscribe()` receives *state snapshots*, not raw events.
We can't see the event that triggered the transition.

**Corrected approach:** The simplest path is to keep minimal `on` handlers in the
machine for these 3 events that just assign to context — and chatStore reads them
from context via derived stores (exactly like now). BUT we remove `inputText` and
`error` editing (SET_INPUT, CLEAR_INPUT, CLEAR_ERROR) from the machine entirely.

Revised plan:
- `AGENTS_LIST`, `HISTORY_LOADED`, `ERROR` — **stay in machine** with their trivial
  assign handlers. They're server→client data flowing through the router. That IS routing.
- `SET_INPUT`, `CLEAR_INPUT`, `CLEAR_ERROR` — **removed from machine**. These are
  client→client UI edits. They never touch the wire. No reason for them to be events.
- `inputText` moves to Svelte $state in chatStore.
- `error` stays in machine context (set by ERROR server event) but is also clearable
  from the store directly (no CLEAR_ERROR event needed — just set a local $state override).

Actually, even simpler:

- `inputText` → Svelte $state. Period. No machine involvement.
- `error` → keep in machine (it's set by server ERROR event). But CLEAR_ERROR becomes
  a store-level concern: chatStore exposes a `clearError()` that sets a local
  `$state` shadow. The derived `error` store checks: if local override is set, return null,
  else return machine error.
- `agents[]` and `sessions[]` → keep in machine. They're server data that arrives
  via WebSocket. The machine IS the right place for data that arrives from transport.

**Final answer: Remove only `inputText` and its 2 events (SET_INPUT, CLEAR_INPUT).
Plus CLEAR_ERROR. Everything else stays.**

That removes 3 events and ~20 lines. The machine drops to ~180 lines and ~24 event types.
Modest? Yes. But it removes the category of "UI edit events" from the router — which
is the pattern that would have grown with every new UI feature.

The REAL scaling strategy isn't about shaving events from the current machine.
It's about ensuring new features don't add events to it at all. That's where the
ARCHITECTURE.md extension pattern comes in — new features are Pi extensions on
the server, not new client event types.

---

## Part C — File Change Map

| File | Change | New/Modified |
|---|---|---|
| `src/lib/client/machines/chatRouterMachine.ts` | Remove `inputText` from context. Remove `SET_INPUT`, `CLEAR_INPUT`, `CLEAR_ERROR` from event types. Remove their `on` handlers. Remove `inputText` from initial context. Remove `inputText` clearing from SEND_MESSAGE action. | Modified |
| `src/lib/client/stores/chatStore.ts` | Add `inputText` as `$state` instead of derived from machine. Add `errorOverride` as `$state` for CLEAR_ERROR. Update `error` derived to check override. Update `setInput`, `clearInput`, `clearError` to write $state directly. | Modified |

**That's it. 2 files. Zero server changes. Zero component changes.**

---

## What This Unlocks

After this change, the chatRouterMachine only contains:
1. Connection lifecycle (transport)
2. Child lifecycle (spawn/destroy/route)
3. Server data passthrough (agents, sessions, errors)
4. Forwarding to transport or children

When a new feature arrives:
- **Server-side Pi extension** → zero client changes if the feature only modifies agent behavior
- **New client message type** → add 1 `on` handler (forwardToTransport) → 2 lines
- **New server response** → add 1 `on` handler (spawn child or assign) → 3-5 lines

Each new feature adds ~5 lines to the router, not 20. That's the scaling we need.

---

## Open Question

Should `agents[]` and `sessions[]` stay in machine context? They're server-fetched
data displayed in the UI — conceptually closer to "cache" than "routing state."
But they arrive through the transport, and the machine is the transport's parent.
Moving them out requires either intercepting in the store subscription or adding
a side-channel. The complexity isn't worth it. They stay.

---

## Decision Required

1. Approve this brief as-is (inputText + CLEAR_ERROR extraction only)
2. Expand scope to also extract agents/sessions/error
3. Reject — you see a different approach
