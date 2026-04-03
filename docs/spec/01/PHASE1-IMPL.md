# Phase 1 Implementation Spec

**Status:** ✅ Complete  
**Date:** 2026-04-03  
**Features:** Abort Button, Thinking Level Control, Token Usage Display  
**Parent:** `DESIGN-BRIEF.md` (Phase 1)

---

## Overview

Three features that share the same pipeline (server conversationMachine → WS → client conversationMachine → store → ChatPage toolbar). All are small, mechanical changes with no architectural risk.

**Key insight:** Abort is already fully plumbed through the stack (`abort()` in chatStore → ABORT event → chatRouter → WS → sessionRouter → conversationMachine → `session.abort()`). The only missing piece is the Stop ■ button in the toolbar. So this is really "Abort button + 2 new features."

**Final scope:** 12 files modified, 0 new files. +443 lines net.

---

## Commits

| Hash | Description |
|------|-------------|
| `437060f` | Phase 1 core: abort button, thinking level, usage display (Pi-style badge with token breakdown, context %, subscription detection, session resume persistence) |
| `b20dbec` | Fix: model-aware thinking level cycling — query `getAvailableThinkingLevels()` from SDK, show `🧠 —` when unsupported, clamp-on-set read-back |

---

## SDK API Reference (verified against node_modules)

| Method | Signature | Notes |
|--------|-----------|-------|
| `session.setThinkingLevel(level)` | `(level: ThinkingLevel) => void` | Sync, clamps to model capabilities, persists to session file |
| `session.thinkingLevel` | `ThinkingLevel` (getter) | Current level after clamping |
| `session.getAvailableThinkingLevels()` | `() => ThinkingLevel[]` | Returns `["off"]` if model doesn't support reasoning, otherwise `["off","minimal","low","medium","high"]` or `["off","minimal","low","medium","high","xhigh"]` |
| `session.supportsThinking()` | `() => boolean` | Based on `model.reasoning` flag |
| `session.getSessionStats()` | `() => SessionStats` | Cumulative tokens, cost, message counts |
| `session.model` | `Model<any> \| undefined` (getter) | Current model |
| `session.modelRegistry.isUsingOAuth(model)` | `(model) => boolean` | Detects monthly subscription |

---

## Implementation Details

### Step 1: Shared Types — `events.ts`

Added to the wire protocol:

```ts
// ClientMessage
interface SetThinkingLevelMessage {
  type: 'SET_THINKING_LEVEL';
  conversationId: string;
  thinkingLevel: ThinkingLevel;
}

// ServerMessage
interface ThinkingLevelChangedMessage {
  type: 'THINKING_LEVEL_CHANGED';
  conversationId: string;
  thinkingLevel: ThinkingLevel;
  availableThinkingLevels: ThinkingLevel[];  // added in fix commit
}

// ConversationSummary — extended with:
thinkingLevel?: ThinkingLevel;
availableThinkingLevels?: ThinkingLevel[];  // added in fix commit
usage?: UsageData;

// UsageData — new shared interface
interface UsageData {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalCost: number;
  usingSubscription: boolean;
  contextPercent: number | null;
  contextWindow: number;
}
```

### Step 2: Shared Types — `sdk.ts`

Expanded `agent_end` to carry enriched usage payload (attached server-side):

```ts
| { type: 'agent_end'; usage?: UsageData }
```

### Step 3: Shared Types — `conversation.ts`

Extended `Conversation` with:

```ts
export interface Conversation {
  // ... existing ...
  thinkingLevel: ThinkingLevel;
  availableThinkingLevels: ThinkingLevel[];  // added in fix commit
  usage: UsageData;                          // expanded from simple to full
}
```

### Step 4: Business Logic — `conversationReducer.ts`

**`agent_end` case:** Server sends cumulative usage → client SETS it (not accumulates). Server is source of truth.

**`THINKING_LEVEL_CHANGED`:** Handled via `setThinkingLevel` action in conversationMachine — assigns `thinkingLevel` and `availableThinkingLevels`.

### Step 5: Server — `conversationMachine.ts`

**Context:**
```ts
interface ConversationContext {
  // ... existing ...
  thinkingLevel: ThinkingLevel;
  availableThinkingLevels: ThinkingLevel[];  // from session.getAvailableThinkingLevels()
  usage: UsageData;
}
```

**Actions:**

| Action | Type | What |
|--------|------|------|
| `assignThinkingLevel` | assign | Sets `thinkingLevel` + updates `availableThinkingLevels` from session |
| `effectSetThinkingLevel` | effect | Calls `session.setThinkingLevel()`, reads back `session.thinkingLevel` (in case SDK clamped), broadcasts `THINKING_LEVEL_CHANGED` with actual level + available levels |
| `effectBroadcastSdkEvent` | effect | On `agent_end`, enriches event with usage from `extractUsageFromSession()` |

**Usage extraction:** Extracted to `extractUsageFromSession()` helper in `conversationFactory.ts` — reused by both `agent_end` enrichment and session spawn logic.

**SpawnInput** carries `initialUsage`, `initialThinkingLevel`, `initialAvailableThinkingLevels`.

### Step 6: Server — `sessionRouterMachine.ts`

Forwards `SET_THINKING_LEVEL` via existing `forwardToConversation`. At spawn time (create, resume, branch), calls `session.getAvailableThinkingLevels()` and `session.thinkingLevel` to populate initial values.

### Step 7: Server — `websocket.ts`

Routes `SET_THINKING_LEVEL` to sessionRouter. No other changes.

### Step 8: Client — `conversationMachine.ts`

**Context:** Mirrors server — `thinkingLevel`, `availableThinkingLevels`, `usage`.

**Action `setThinkingLevel`:** Assigns `thinkingLevel` and optionally `availableThinkingLevels` (present when triggered by server broadcast).

**Action `handleSdkEvent`:** Delegates to reducer, returns `usage` from updated conversation.

### Step 9: Client — `chatRouterMachine.ts`

- Forwards `SET_THINKING_LEVEL` to transport
- Routes `THINKING_LEVEL_CHANGED` → `SET_THINKING_LEVEL` to child (with `availableThinkingLevels`)
- Spawn actions read `availableThinkingLevels` from `ConversationSummary`

### Step 10: Client Store — `chatStore.ts`

**Derived stores:**

| Store | Source | What |
|-------|--------|------|
| `activeThinkingLevel` | active child context | Current thinking level |
| `activeAvailableThinkingLevels` | active child context | Model's supported levels |
| `activeUsage` | active child context | Cumulative usage data |

**Send helper:** `setThinkingLevel(conversationId, level)`

**Conversation projections** include `thinkingLevel`, `availableThinkingLevels`, `usage`.

### Step 11: UI — `ChatPage.svelte`

**Toolbar layout:**
```
[🧠 med] [agent]                [↑12.4k ↓3.2k R14M 52.7%/128k] [■ Stop] [⚡ Branch] [⚙]
  ↑ cycle  ↑ agent                ↑ Pi-style usage badge           ↑ abort   ↑ branch   ↑ settings
```

**Thinking Level badge (3 states):**

| State | Display | Behavior |
|-------|---------|----------|
| Model supports thinking, level ≠ off | `🧠 med` (purple, clickable) | Cycles through `availableThinkingLevels` |
| Model supports thinking, level = off | `🧠 off` (gray, clickable) | Click enables thinking |
| Model doesn't support thinking | `🧠 —` (dark gray, non-clickable) | No-op, `levels.length <= 1` |

**Usage badge format (Pi-style):**
- `↑12.4k` — input tokens
- `↓3.2k` — output tokens
- `R14M` — cache read tokens (only shown when > 0)
- `W800` — cache write tokens (only shown when > 0)
- `52.7%/128k` — context window usage (when `contextWindow > 0`)
- Cost hidden when `usingSubscription === true` (monthly OAuth plan)

**Stop button:** Red ■ icon, visible only when `$isStreaming`, calls `abort()`.

---

## Design Decisions

| Decision | Rationale |
|----------|-----------|
| **Server as source of truth for usage** | `getSessionStats()` gives cumulative values; client SETS them (not accumulates) to prevent double-counting |
| **`extractUsageFromSession()` shared helper** | Avoids duplicating usage computation between `agent_end` enrichment and session spawn |
| **Read back `session.thinkingLevel` after set** | SDK may clamp the level to model capabilities; broadcasting the requested level would desync UI from reality |
| **`availableThinkingLevels` threaded through pipeline** | Matches Pi terminal behavior — cycle only offers levels the model supports, shows "not supported" indicator |
| **Hide cost entirely on subscription** | User is on monthly OAuth plan → cost is always $0, showing it is noise |
| **UsageData interface in events.ts** | Centralized type reused across `ConversationSummary`, `agent_end` payload, and `Conversation.usage` |

---

## Structural Limits Verification (§8)

| Machine | Actions | Limit | Events | Limit | Lines | Limit |
|---------|---------|-------|--------|-------|-------|-------|
| Server conversationMachine | 10 | ≤15 ✓ | 9 | ≤10 ✓ | ~180 | ≤200 ✓ |
| Client conversationMachine | 6 | ≤15 ✓ | 6 | ≤10 ✓ | ~80 | ≤200 ✓ |
| sessionRouterMachine | forwarder | — | +1 forwarder | — | — | — |
| chatRouterMachine | forwarder | — | +2 forwarders | — | — | — |

No module-level mutable state added. No new collections that grow unbounded.

---

## Manual Verification ✅

- [x] Stop ■ button appears during streaming, disappears when idle
- [x] Abort stops the stream correctly
- [x] Thinking level cycles through model-supported levels only
- [x] `🧠 —` shown when model doesn't support thinking
- [x] Thinking level persists for the session (server calls `session.setThinkingLevel()`)
- [x] SDK clamping respected (read back `session.thinkingLevel` after set)
- [x] Usage badge shows Pi-style format with ↑↓RW prefixes
- [x] Token counts accumulate correctly across messages
- [x] Cost hidden on subscription plans
- [x] Context window % displays when available
- [x] Usage and thinking level persist when resuming from history
- [x] Switch conversation → thinking level and usage reflect correct conversation
- [x] No console errors in browser or server
- [x] `npm run check` passes with 0 errors, 0 warnings
