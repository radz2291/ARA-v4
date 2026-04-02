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

# Universal Actor-System Development Guidelines (xstate v5)

This document defines how to design and implement scalable, event-driven systems using the actor model.

It is divided into two layers:

* **Part 1 — System Rules (framework-agnostic)**
* **Part 2 — XState v5 Implementation Mapping**

---

# Part 1 — System Rules (Framework-Agnostic)

---

## 1. Core Philosophy

> Systems are networks of actors reacting to events over time.

An **actor**:

* owns its own state
* reacts to events
* can send events
* runs independently

---

## 2. Actor-First Architecture (CRITICAL)

> Every domain is modeled as an actor.

### Rules

* Each domain = one actor
* No shared mutable state
* Communication via events only
* Actors may spawn child actors

---

## 3. Determinism Rule (CRITICAL)

> Behavior must be explainable through event flow.

### Required

* All state inside actor context
* All changes triggered by events
* Same input → same output

### Forbidden

* Global mutable state
* Hidden variables outside actors

---

## 4. Event-Driven Model

> Events are the only way state changes.

### Rules

* Events represent intent
* No implicit behavior
* Explicit transitions only

---

## 5. State Ownership

> Each piece of state has exactly one owner.

* No duplicated state
* Other actors must request via events

---

## 6. Immutability Rule

> State updates must not mutate existing values.

* Always return new values for reference types
* Never modify objects/arrays/maps in place

---

## 7. Side Effects Rule

> State transitions must remain pure.

* State updates ≠ side effects
* Effects must be explicitly separated

See Part 2 §3 for concrete implementation patterns.

---

## 8. Actor Communication

> Actors communicate only via events.

* No direct state access
* No shared references
* Parent ↔ child via messaging

---

## 9. External Systems

> External systems are event sources.

Flow:

```id="flow2"
External → Adapter → Event → Actor → State → Effect
```

---

## 10. Lifecycle

> Every actor has a lifecycle.

Typical phases:

* idle
* active
* processing
* error
* terminated (XState: `type: 'final'`)

Actors must:

* clean up resources
* stop subscriptions

---

## 11. Separation of Concerns

| Layer     | Responsibility   |
| --------- | ---------------- |
| Actors    | State + logic    |
| Transport | Messaging        |
| UI        | Rendering        |
| Adapter   | External systems |

---

## 12. UI Principle

> UI is a projection of state.

* UI sends events
* UI reads state
* UI owns no business logic

---

## 13. States, Not Flags (CRITICAL)

> Model behavior using states, not boolean flags.

❌ Bad:

```ts id="bad1"
{ isLoading: true, hasError: false }
```

✅ Good:

```ts id="good1"
states: {
  idle: {},
  loading: {},
  error: {},
}
```

---

## 14. Anti-Patterns

* ❌ God objects (one actor does everything)
* ❌ Hidden mutable state
* ❌ Business logic in UI
* ❌ Implicit side effects
* ❌ Flag-based state modeling

---

## 15. Design Checklist

Before building:

1. What are the actors?
2. What events exist?
3. Who owns each state?
4. How do actors communicate?
5. Where do effects live?
6. Can behavior be replayed?

---

## Final Principle

> If you cannot trace:
> Event → Actor → State → Effect
> the system is incorrectly designed.

---

# Part 2 — XState v5 Implementation Mapping

---

## 1. Machine Setup (Typed)

```ts id="setup1"
import { setup } from 'xstate';

const machine = setup({
  types: {
    context: {} as Context,
    events: {} as Events,
  },
  actions: {},
  guards: {},
  actors: {},
}).createMachine({
  // machine config
});
```

---

## 2. Context Updates (assign)

```ts id="assign1"
import { assign } from 'xstate';

assign({
  count: ({ context }) => context.count + 1,
  items: ({ context, event }) => [...context.items, event.item],
});
```

> `assign()` replaces fields. You must return new values for arrays/objects.

---

## 3. Side Effects (Correct Patterns)

### A. Synchronous (actions)

```ts id="effect1"
actions: ({ context, event }) => {
  console.log('side effect');
}
```

---

### B. Async (fromPromise)

```ts id="effect2"
import { fromPromise } from 'xstate';

invoke: {
  src: fromPromise(async ({ input }) => {
    return await fetchData(input);
  }),
  onDone: { target: 'success' },
  onError: { target: 'error' },
}
```

---

### C. Streams / Subscriptions (fromCallback)

```ts id="effect3"
import { fromCallback } from 'xstate';

const streamActor = fromCallback(({ sendBack }) => {
  const interval = setInterval(() => {
    sendBack({ type: 'TICK' });
  }, 1000);

  return () => clearInterval(interval);
});
```

---

## 4. Actor Communication

```ts id="actor1"
import { spawnChild, sendTo, stopChild } from 'xstate';

// spawn
spawnChild(childMachine, { id: 'child-1' });

// send event
sendTo('child-1', { type: 'UPDATE' });

// stop
stopChild('child-1');
```

---

## 5. Invoked Actor Lifecycle

```ts id="invoke1"
states: {
  connected: {
    invoke: {
      src: 'wsActor',
    },
    on: {
      DISCONNECT: 'disconnected',
    },
  },
  disconnected: {},
}
```

> Invoked actors start on entry and stop on exit automatically.

---

## 6. Final States

```ts id="final1"
states: {
  done: {
    type: 'final',
  },
}
```

---

## 7. External System Integration

```ts id="external1"
const apiActor = fromCallback(({ sendBack, receive }) => {
  const socket = new WebSocket('ws://example');

  socket.onmessage = (msg) => {
    sendBack({ type: 'DATA', data: msg.data });
  };

  receive((event) => {
    if (event.type === 'SEND') {
      socket.send(event.payload);
    }
  });

  return () => socket.close();
});
```

---

## 8. UI Integration Pattern

```ts id="ui1"
const actor = createActor(machine);
const store = writable(actor.getSnapshot());

actor.subscribe((snapshot) => {
  store.set(snapshot);
});

actor.start();
```

> Store = projection only. No business logic.

---

## 9. Guard Example & Naming

```ts id="guard1"
guards: {
  isValid: ({ context }) => context.value > 0,
  hasPermission: ({ context }) => context.role === 'admin',
  isStreaming: ({ context }) => context.status === 'streaming',
}
```

### Guard Naming Convention

- Use `isX` / `hasX` prefixes
- Examples: `isValid`, `hasPermission`, `isStreaming`

---

## 10. Event Type Narrowing (TypeScript)

Use `assertEvent()` to safely narrow event types inside actions:

```ts id="assert1"
import { assertEvent } from 'xstate';

actions: {
  handleSend: assign({
    messages: ({ context, event }) => {
      assertEvent(event, 'SEND_MESSAGE');
      // event.text is now fully typed
      return [...context.messages, event.text];
    },
  }),
}
```

This ensures correct typing and prevents unsafe event access.

---

## 11. Action Naming

* `setX`, `updateX`
* `sendX`
* `logX`

---

# Final Thought

> XState is not the architecture.
> It is the implementation of the architecture.
>
> If you cannot design the system without XState,
> you cannot implement it correctly with XState.
>
> Design the system first.
> Then map it to XState correctly.
