# Universal Actor-System Development Guidelines (v1)

This document defines the architectural principles, rules, and patterns for building scalable, event-driven systems using actors (state machines).

These rules are **project-agnostic** and apply to any system (UI apps, backends, agent systems, automation pipelines).

---

## 1. Core Philosophy

> Systems are not collections of functions.
> Systems are **networks of actors reacting to events over time**.

An **actor**:

* owns its own state
* reacts to events
* can send events to other actors
* runs independently

---

## 2. Actor-First Architecture (CRITICAL)

> Every domain is modeled as an actor.

### Rules

* Each domain = one actor
* Actors are isolated (no shared mutable state)
* Communication happens only via events
* Actors can spawn child actors

### Example hierarchy

```id="m2a1"
RootActor
 ├── DomainActorA
 │     ├── ChildActorA1
 │     └── ChildActorA2
 └── DomainActorB
```

---

## 3. Determinism Rule (CRITICAL)

> A system must be fully understandable from its event flow.

### Forbidden

* ❌ Global mutable state
* ❌ Hidden variables outside actors
* ❌ Side effects that change logic unpredictably

### Required

* ✅ All state inside actor context
* ✅ All changes triggered by events
* ✅ Same input → same output

---

## 4. Event-Driven Model

> Events are the only way state changes.

### Event structure

* Named clearly (UPPER_SNAKE_CASE)
* Represent intent, not implementation

Examples:

* `CREATE_ITEM`
* `PROCESS_STARTED`
* `ERROR_OCCURRED`

### Rules

* Events must be explicit
* No implicit state changes
* Avoid “magic behavior”

---

## 5. State Ownership

> Each piece of state has exactly one owner.

### Rules

* State belongs to a single actor
* Other actors must request changes via events
* No duplicated state across actors

---

## 6. Immutability Rule

> State must be updated immutably.

### Forbidden

* ❌ Direct mutation of objects, arrays, Map, Set

### Required

* ✅ Create new copies on update

---

## 7. Side Effects Rule

> State transitions must be pure.

### Forbidden

* ❌ API calls inside state updates
* ❌ Logging mixed with mutation
* ❌ IO operations inside pure logic

### Required

* ✅ Separate effects from state updates

Pattern:

```id="ex1"
assign(updateState),
effect(doSomething)
```

---

## 8. Actor Communication

> Actors communicate only via events.

### Rules

* No direct state access between actors
* No shared references
* Parent ↔ child via messaging only

---

## 9. External Systems Integration

> External systems are treated as event sources.

Examples:

* APIs
* SDKs
* Databases
* WebSockets

### Pattern

```id="flow1"
External System → Adapter → Event → Actor → State → Effect
```

### Rules

* Convert external data into events
* Never leak external logic into actors
* Handle cleanup explicitly

---

## 10. Lifecycle Management

> Every actor has a lifecycle.

Common states:

* `idle`
* `active`
* `processing`
* `error`
* `terminated`

### Rules

* Actors must handle cleanup
* Subscriptions must be disposed
* No orphan processes

---

## 11. Separation of Concerns

> Each layer has a single responsibility.

### Typical layers

| Layer     | Responsibility       |
| --------- | -------------------- |
| Actors    | State + logic        |
| Transport | Message passing      |
| UI        | Rendering only       |
| Adapters  | External integration |

---

## 12. UI Integration (if applicable)

> UI is a projection of state.

### Rules

* UI does not own business logic
* UI sends events to actors
* UI reacts to state changes

---

## 13. Naming Conventions

| Category     | Convention       |
| ------------ | ---------------- |
| Actors       | `{domain}Actor`  |
| Events       | UPPER_SNAKE_CASE |
| State fields | camelCase        |
| Actions      | verbNoun         |
| Guards       | is/has prefix    |

---

## 14. Anti-Patterns

### Avoid at all cost

* ❌ God objects (one actor doing everything)
* ❌ Hidden mutable state
* ❌ Tight coupling between domains
* ❌ Business logic in UI or transport
* ❌ Implicit side effects

---

## 15. Design Checklist

Before implementing:

1. What are the actors?
2. What events exist?
3. Who owns each piece of state?
4. How do actors communicate?
5. Where do side effects live?
6. Can this system be replayed deterministically?

If unclear → redesign.

---

## 16. Mental Model

Think of your system as:

* A **living system**
* Actors = organs
* Events = signals
* State = memory
* Effects = actions

---

## Final Principle

> If you cannot trace a behavior through:
> **Event → Actor → State → Effect**
>
> then the system is incorrectly designed.
