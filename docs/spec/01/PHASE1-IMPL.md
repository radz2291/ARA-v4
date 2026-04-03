# Phase 1 Implementation Spec

**Status:** Ready for Implementation  
**Date:** 2026-04-03  
**Features:** Abort Button, Thinking Level Control, Token Usage Display  
**Parent:** `DESIGN-BRIEF.md` (Phase 1)

---

## Overview

Three features that share the same pipeline (server conversationMachine → WS → client conversationMachine → store → ChatPage toolbar). All are small, mechanical changes with no architectural risk.

**Key insight:** Abort is already fully plumbed through the stack (`abort()` in chatStore → ABORT event → chatRouter → WS → sessionRouter → conversationMachine → `session.abort()`). The only missing piece is the Stop ■ button in the toolbar. So this is really "Abort button + 2 new features."

**Estimated scope:** ~11 files modified, 0 new files. ~150 lines of net new code.

---

## SDK API Reference (verified against node_modules)

These are the actual Pi SDK methods we'll call:

| Method | Signature | Notes |
|--------|-----------|-------|
| `session.setThinkingLevel(level)` | `(level: ThinkingLevel) => void` | Sync, clamps to model capabilities |
| `session.thinkingLevel` | `ThinkingLevel` (getter) | Current level: `'off' \| 'minimal' \| 'low' \| 'medium' \| 'high' \| 'xhigh'` |
| `session.getSessionStats()` | `() => SessionStats` | Returns cumulative tokens + cost |
| `session.model` | `Model<any> \| undefined` (getter) | Current model |
| `session.cycleThinkingLevel()` | `() => ThinkingLevel \| undefined` | Returns new level, undefined if unsupported |

**Usage data source:** The core `agent_end` event from Agent carries `{ type: "agent_end"; messages: AgentMessage[] }`. Each `AgentMessage` that is an `AssistantMessage` has a `usage: Usage` field. But in ARA's pipeline, the SDK subscription in `conversationMachine` receives the `AgentSessionEvent`, not the raw `AgentEvent`. The `AgentSession` layer re-emits `{ type: "agent_end" }` without messages (stripped by the session layer).

**Decision:** Use `session.getSessionStats()` to pull usage data on `agent_end` instead of trying to extract it from the event. This is simpler and gives cumulative data directly.

```
SessionStats = {
  tokens: { input, output, cacheRead, cacheWrite, total },
  cost: number,
  // ... other fields
}
```

---

## Implementation Steps

### Step 1: Shared Types — `events.ts`

**What:** Add `SET_THINKING_LEVEL` ClientMessage + `THINKING_LEVEL_CHANGED` ServerMessage. Add `SET_THINKING_LEVEL` to the `ClientMessage` union and `THINKING_LEVEL_CHANGED` to the `ServerMessage` union.

**Why types first:** Every other file imports from here. Getting the contract right first prevents cascading type errors.

```ts
// NEW: ClientMessage types to add

interface SetThinkingLevelMessage {
  type: 'SET_THINKING_LEVEL';
  conversationId: string;
  thinkingLevel: ThinkingLevel;  // ThinkingLevel already defined in this file
}

// Add to ClientMessage union

// NEW: ServerMessage types to add

interface ThinkingLevelChangedMessage {
  type: 'THINKING_LEVEL_CHANGED';
  conversationId: string;
  thinkingLevel: ThinkingLevel;
}

// Add to ServerMessage union
```

**No new files.** `ThinkingLevel` type already exists in `events.ts`.

---

### Step 2: Shared Types — `sdk.ts`

**What:** Expand the `agent_end` known type to carry usage payload. The SDK already sends this data — ARA just discards it.

```ts
// BEFORE:
| { type: 'agent_end' }

// AFTER:
| { type: 'agent_end'; usage?: { inputTokens: number; outputTokens: number; totalCost: number } }
```

Also add `agent_end` to the `knownTypes` set — it's already there, so no change needed there.

**Note:** The actual SDK event from AgentSession may or may not carry usage in the event itself. We'll extract usage server-side from `session.getSessionStats()` and attach it to the forwarded event. So the `usage` field here is what the *server* attaches, not what the SDK provides.

---

### Step 3: Shared Types — `conversation.ts`

**What:** Add `usage` field to `Conversation` type. This is what the client conversationMachine tracks.

```ts
export interface Conversation {
  id: string;
  title: string;
  messages: DisplayMessage[];
  agent: string | null;
  isStreaming: boolean;
  createdAt: Date;
  updatedAt: Date;
  // NEW:
  thinkingLevel: ThinkingLevel;
  usage: { inputTokens: number; outputTokens: number; totalCost: number };
}
```

Import `ThinkingLevel` from `./events`.

---

### Step 4: Business Logic — `conversationReducer.ts`

**What:** Handle `agent_end` usage extraction and `THINKING_LEVEL_CHANGED` in the reducer. Pure function, no XState dependency.

Two changes:

1. **`agent_end` case:** Extract `usage` from the event payload and accumulate it.
2. **Add `applyThinkingLevelChange` function** (used by client conversationMachine action).

```ts
// In applyKnownSdkEventToConv, agent_end case:

case 'agent_end': {
  // ... existing: finalize streaming message, update title ...

  // NEW: accumulate usage
  let newUsage = conv.usage;
  if (sdkEvent.usage) {
    newUsage = {
      inputTokens: conv.usage.inputTokens + sdkEvent.usage.inputTokens,
      outputTokens: conv.usage.outputTokens + sdkEvent.usage.outputTokens,
      totalCost: conv.usage.totalCost + sdkEvent.usage.totalCost,
    };
  }

  return {
    ...conv,
    messages: newMessages,
    isStreaming: newIsStreaming,
    title: newTitle,
    usage: newUsage,           // NEW
    updatedAt: new Date(),
  };
}
```

```ts
// NEW: exported helper
export function applyThinkingLevelChange(
  conv: Conversation,
  thinkingLevel: ThinkingLevel,
): Conversation {
  return { ...conv, thinkingLevel };
}
```

---

### Step 5: Server — `conversationMachine.ts`

**What:** Add `thinkingLevel` and `usage` to context. Add new actions for `SET_THINKING_LEVEL`. Enrich `agent_end` events with usage data before broadcasting.

**Context changes:**
```ts
interface ConversationContext {
  // ... existing ...
  thinkingLevel: ThinkingLevel;  // NEW
  usage: { inputTokens: number; outputTokens: number; totalCost: number };  // NEW
}
```

**New actions:**

| Action | Type | What |
|--------|------|------|
| `assignThinkingLevel` | assign | `context.thinkingLevel = event.thinkingLevel` |
| `effectSetThinkingLevel` | effect | `session.setThinkingLevel(level)`, broadcast `THINKING_LEVEL_CHANGED` |

**Modified action:**

| Action | Change |
|--------|--------|
| `effectBroadcastSdkEvent` | On `agent_end`, call `session.getSessionStats()`, attach usage to the SDK event before broadcasting |

**New event types in `ConversationEvent`:**
```ts
| { type: 'SET_THINKING_LEVEL'; thinkingLevel: ThinkingLevel }
```

**State transitions:** Add to `active` and `error` states' `on` block:
```ts
SET_THINKING_LEVEL: { actions: ['assignThinkingLevel', 'effectSetThinkingLevel'] }
```

**Action count check:**
- Current: 8 actions
- Adding: 2 (`assignThinkingLevel`, `effectSetThinkingLevel`)
- Total: 10 ✓ (under 15 limit)

**Event count check:**
- Current: 8 events
- Adding: 1 (`SET_THINKING_LEVEL`)
- Total: 9 ✓ (under 10 limit)

**SpawnInput changes:** Add `thinkingLevel` and `usage` to `ConversationSpawnInput` with defaults.

---

### Step 6: Server — `sessionRouterMachine.ts`

**What:** Forward `SET_THINKING_LEVEL` to the conversation child. Pure routing — the `forwardToConversation` action already handles any event with a `conversationId` field.

**Changes:**

1. Add `SET_THINKING_LEVEL` to `SessionRouterEvent` union:
```ts
| { type: 'SET_THINKING_LEVEL'; conversationId: string; thinkingLevel: ThinkingLevel }
```

2. Add `conversationExists` guard check for `SET_THINKING_LEVEL` in the guard:
```ts
// In conversationExists guard, add:
event.type === 'SET_THINKING_LEVEL'
```

3. Add handler in `ready` state's `on` block:
```ts
SET_THINKING_LEVEL: {
  guard: 'conversationExists',
  actions: ['forwardToConversation'],
}
```

No new actions. Reuses `forwardToConversation` — a forwarder, doesn't count under §8.3.

---

### Step 7: Server — `websocket.ts`

**What:** Add `SET_THINKING_LEVEL` case to `routeMessage()`.

```ts
case 'SET_THINKING_LEVEL':
  sessionRouter.send({
    type: 'SET_THINKING_LEVEL',
    conversationId: msg.conversationId,
    thinkingLevel: msg.thinkingLevel,
  });
  break;
```

One new case in the existing switch statement. No structural changes.

---

### Step 8: Client — `conversationMachine.ts`

**What:** Add `thinkingLevel` and `usage` to context. Add action for `SET_THINKING_LEVEL` and `THINKING_LEVEL_CHANGED`. Handle `agent_end` usage in the `handleSdkEvent` action.

**Context changes:**
```ts
interface ClientConversationContext {
  // ... existing ...
  thinkingLevel: ThinkingLevel;  // NEW
  usage: { inputTokens: number; outputTokens: number; totalCost: number };  // NEW
}
```

**New actions:**

| Action | Type | What |
|--------|------|------|
| `setThinkingLevel` | assign | `context.thinkingLevel = event.thinkingLevel` |

The `handleSdkEvent` action already delegates to `applySdkEventToConversation()` — which will now handle `agent_end` usage and `THINKING_LEVEL_CHANGED` via the reducer. No changes to `handleSdkEvent` itself needed.

**New event type:**
```ts
| { type: 'SET_THINKING_LEVEL'; thinkingLevel: ThinkingLevel }
```

**Root-level handler:**
```ts
on: {
  SET_TITLE: { actions: 'setTitle' },
  SET_AGENT: { actions: 'setAgent' },
  SET_THINKING_LEVEL: { actions: 'setThinkingLevel' },  // NEW
}
```

**Action count check:**
- Current: 5 actions
- Adding: 1 (`setThinkingLevel`)
- Total: 6 ✓ (under 15 limit)

**Input changes:** Add `thinkingLevel` and `usage` to `ClientConversationInput`.

---

### Step 9: Client — `chatRouterMachine.ts`

**What:** Forward `SET_THINKING_LEVEL` to transport. Route `THINKING_LEVEL_CHANGED` to child.

**Changes:**

1. Add `SET_THINKING_LEVEL` to `ClientActionEvent` union (it matches wire shape):
```ts
| { type: 'SET_THINKING_LEVEL'; conversationId: string; thinkingLevel: ThinkingLevel }
```

2. Add `THINKING_LEVEL_CHANGED` to `ServerEvent` union:
```ts
| { type: 'THINKING_LEVEL_CHANGED'; conversationId: string; thinkingLevel: ThinkingLevel }
```

3. Add to `unpackServerMessage` switch:
```ts
case 'THINKING_LEVEL_CHANGED': return { ...msg } as ServerEvent;
```

4. Add transport forwarder in `online` state's `on` block:
```ts
SET_THINKING_LEVEL: {
  guard: 'hasConversation',
  actions: ['forwardToTransport'],
}
```
Note: `SET_THINKING_LEVEL` has `conversationId` — needs `hasConversation` guard. Actually, for transport forwarding the guard checks local state which may not have the conversationId. Use same pattern as `SET_AGENT`.

5. Add child routing for `THINKING_LEVEL_CHANGED`:
```ts
THINKING_LEVEL_CHANGED: {
  guard: 'targetConversationExists',
  actions: [sendTo(
    ({ context, event }) => {
      if (event.type !== 'THINKING_LEVEL_CHANGED') return undefined as any;
      return context.conversationActors.get(event.conversationId)!;
    },
    ({ event }) => {
      if (event.type !== 'THINKING_LEVEL_CHANGED') return {} as any;
      return { type: 'SET_THINKING_LEVEL', thinkingLevel: event.thinkingLevel };
    },
  )],
}
```

6. Update `targetConversationExists` guard to handle `THINKING_LEVEL_CHANGED`:
```ts
if (event.type === 'SDK_EVENT' || event.type === 'CONVERSATION_UPDATED' || event.type === 'THINKING_LEVEL_CHANGED') {
```

7. Update `hasConversation` guard to handle `SET_THINKING_LEVEL`:
```ts
event.type === 'SET_THINKING_LEVEL'
```

---

### Step 10: Client Store — `chatStore.ts`

**What:** Add derived stores and send helpers for thinking level and usage.

**New derived stores:**

```ts
const activeThinkingLevel = derived(
  { subscribe },
  ($s): ThinkingLevel => {
    const id = $s.snapshot.context.activeConversationId;
    if (!id) return 'off';
    const ref = $s.snapshot.context.conversationActors.get(id);
    if (!ref) return 'off';
    return ref.getSnapshot().context.thinkingLevel;
  },
);

const activeUsage = derived(
  { subscribe },
  ($s): { inputTokens: number; outputTokens: number; totalCost: number } => {
    const id = $s.snapshot.context.activeConversationId;
    if (!id) return { inputTokens: 0, outputTokens: 0, totalCost: 0 };
    const ref = $s.snapshot.context.conversationActors.get(id);
    if (!ref) return { inputTokens: 0, outputTokens: 0, totalCost: 0 };
    return ref.getSnapshot().context.usage;
  },
);
```

**New send helpers:**

```ts
function setThinkingLevel(conversationId: string, thinkingLevel: ThinkingLevel) {
  actor.send({ type: 'SET_THINKING_LEVEL', conversationId, thinkingLevel });
}
```

**Export:** Add to return object and module-level exports.

**Also update `conversations` and `activeConversation` derived stores** to include `thinkingLevel` and `usage` fields when building `Conversation` objects.

---

### Step 11: UI — `ChatPage.svelte`

**What:** Add three toolbar items: Stop button, Thinking Level cycle badge, Usage badge.

**Stop button (■):**
- Visible only when `$isStreaming` is true
- Calls existing `abort()` from chatStore
- Red-ish icon, right side of toolbar

**Thinking Level cycle badge:**
- Shows current level abbreviation (e.g., `🧠 med`)
- Click cycles through: `off → minimal → low → medium → high → xhigh → off`
- Calls `setThinkingLevel(activeConversationId, nextLevel)` immediately
- Left side of toolbar, after agent badge

**Usage badge:**
- Read-only, right side of toolbar
- Format: `[12.4k · $0.03]` (abbreviated tokens + cost)
- Updates after each `agent_end`
- Starts at `0 · $0.00`

**Updated toolbar layout:**
```
[🧠 med] [agent]                    [12.4k · $0.03] [■ Stop] [⚡ Branch] [⚙]
  ↑ cycle  ↑ agent                    ↑ usage          ↑ abort   ↑ branch   ↑ settings
```

**Imports needed:**
```ts
import {
  activeConversation,
  activeConversationId,
  isStreaming,
  activeThinkingLevel,    // NEW
  activeUsage,            // NEW
  abort,
  setThinkingLevel,       // NEW
  branchSession,
} from '$lib/client/stores/chatStore';
```

**Helper function:**
```ts
const thinkingLevels: ThinkingLevel[] = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh'];

function cycleThinkingLevel() {
  if (!$activeConversationId) return;
  const current = $activeThinkingLevel;
  const idx = thinkingLevels.indexOf(current);
  const next = thinkingLevels[(idx + 1) % thinkingLevels.length];
  setThinkingLevel($activeConversationId, next);
}

function formatUsage(usage: { inputTokens: number; outputTokens: number; totalCost: number }): string {
  const total = usage.inputTokens + usage.outputTokens;
  let tokenStr: string;
  if (total >= 1_000_000) tokenStr = (total / 1_000_000).toFixed(1) + 'M';
  else if (total >= 1_000) tokenStr = (total / 1_000).toFixed(1) + 'k';
  else tokenStr = String(total);
  return `${tokenStr} · $${usage.totalCost.toFixed(2)}`;
}

function thinkingLabel(level: ThinkingLevel): string {
  if (level === 'off') return '';
  return `🧠 ${level}`;
}
```

---

## Final Checklist

### Structural Limits (§8)

- [ ] Server conversationMachine ≤ 200 lines of machine definition
- [ ] Server conversationMachine ≤ 15 actions (currently 8, adding 2 → 10)
- [ ] Server conversationMachine ≤ 10 events (currently 8, adding 1 → 9)
- [ ] Client conversationMachine ≤ 15 actions (currently 5, adding 1 → 6)
- [ ] Client conversationMachine ≤ 10 events (currently 5, adding 1 → 6)
- [ ] sessionRouterMachine: new event is a forwarder (reuses `forwardToConversation`)
- [ ] chatRouterMachine: new events are forwarders (transport + child)
- [ ] No module-level mutable state added
- [ ] No new collections that grow unbounded

### Mirror Pairs Consistency

- [ ] `SET_THINKING_LEVEL` flows: client → WS → sessionRouter → conversationMachine (server)
- [ ] `THINKING_LEVEL_CHANGED` flows: conversationMachine (server) → WS → chatRouter → conversationMachine (client)
- [ ] `agent_end` usage: extracted server-side, accumulated client-side
- [ ] Both conversationMachine files have matching context fields

### Type Safety

- [ ] All new event types in `events.ts`
- [ ] `sdk.ts` type updated for enriched `agent_end`
- [ ] `conversation.ts` updated with new fields
- [ ] No `as any` casts introduced
- [ ] `npm run check` passes

### Feature Completeness

- [ ] Stop ■ button visible only when streaming, calls `abort()`
- [ ] Thinking Level badge shows current level, click cycles through levels
- [ ] Thinking Level change persists for the session (server calls `session.setThinkingLevel()`)
- [ ] Usage badge shows cumulative tokens + cost
- [ ] Usage updates after each `agent_end`
- [ ] Usage formats nicely (12.4k, 1.2M)

### Manual Verification

- [ ] Start a conversation, send a message → Stop button appears during streaming
- [ ] Click Stop → streaming stops, button disappears
- [ ] Click 🧠 badge → cycles through thinking levels
- [ ] Send a message → after response, usage badge shows non-zero values
- [ ] Usage accumulates across multiple messages
- [ ] Switch conversation → thinking level and usage reflect correct conversation
- [ ] No console errors in browser or server
