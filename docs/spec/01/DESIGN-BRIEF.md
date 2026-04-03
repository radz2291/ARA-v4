# Design Brief: Pi → ARA Feature Port (Batch 01)

**Status:** Pending Approval  
**Date:** 2026-04-03  
**Scope:** 9 features ported from Pi SDK to ARA frontend

---

## Overview

ARA wraps the Pi SDK into a multi-agent chat UI. The core chat loop (send → stream → display) works, but Pi exposes several control-plane features that ARA users cannot access. This brief covers all 9 features needed to reach parity with Pi's essential UX.

**UI conventions:**
- Toolbar items live in the `ChatPage.svelte` conversation toolbar
- No modal popups or dropdowns — use focus pages (like existing `/agents` pattern)
- Keep it simple

**Implementation order:**

| Phase | Features | Rationale |
|-------|----------|-----------|
| 1 | Abort, Thinking Level, Token Usage | Small changes, same files, immediate UX impact |
| 2 | Model Selection, Compaction UX | New event types + new page/component |
| 3 | Steer Queue | Changes input behavior during streaming |
| 4 | Image Upload, Session Naming | Polish |
| 5 | Tree Navigation | Largest feature, needs most design thought |

---

## Part A — Actor Topology

No new actors. All features are changes to **existing** actors.

### Server Side

#### `conversationMachine` (server)

| Aspect | Current | After |
|--------|---------|-------|
| Responsibility | One SDK session lifecycle | Same + model/thinking/compact/steer dispatch |
| State owned | `session`, `agentRef`, `clientIds`, `title` | Same + `model` (provider + modelId), `thinkingLevel`, `usage` (cumulative tokens/cost) |
| Events received | `SEND_MESSAGE`, `ABORT`, `SET_AGENT`, `ADD_CLIENT`, `REMOVE_CLIENT`, `DISPOSE`, `SDK_EVENT`, `SUBSCRIPTION_ERROR` | Same + `SET_MODEL`, `SET_THINKING_LEVEL`, `STEER`, `COMPACT`, `SET_SESSION_NAME` |
| Events sent (broadcasts) | `SDK_EVENT`, `ERROR`, `CONVERSATION_UPDATED` | Same + `MODEL_CHANGED`, `THINKING_LEVEL_CHANGED`, `SESSION_NAME_CHANGED` |

**Context additions:**
```ts
interface ConversationContext {
  // ... existing ...
  model: { provider: string; modelId: string } | null;  // current model
  thinkingLevel: ThinkingLevel;                           // current thinking level
  usage: { inputTokens: number; outputTokens: number; totalCost: number }; // cumulative
}
```

#### `sessionRouterMachine` (server)

No context changes. New forwarded events only.

#### `historyMachine` (server)

No changes.

#### Shared module: `modelRegistry.ts` (NEW FILE, not an actor)

An initialization root that provides model listing. Created once in `websocket.ts` alongside the router actor.

```ts
// Singleton — created once, read-only after creation
let registry: ModelRegistry | null = null;
export function getModelRegistry(): ModelRegistry { ... }
export function getAvailableModels(): Promise<ModelInfo[]> { ... }
```

This is NOT an actor — it's a read-only data accessor. Justified under §8.4 exception: singleton, no growth, explicit lifecycle tied to server process.

### Client Side

#### `clientConversationMachine` (client)

| Aspect | Current | After |
|--------|---------|-------|
| State owned | `messages`, `isStreaming`, `title`, `agent` | Same + `model`, `thinkingLevel`, `usage`, `compactionStatus` |
| Events received | `SDK_EVENT`, `ADD_USER_MESSAGE`, `ABORT`, `SET_TITLE`, `SET_AGENT` | Same + `SET_MODEL`, `SET_THINKING_LEVEL`, `STEER_QUEUED`, `SET_SESSION_NAME` |

**Context additions:**
```ts
interface ClientConversationContext {
  // ... existing ...
  model: { provider: string; modelId: string } | null;
  thinkingLevel: ThinkingLevel;
  usage: { inputTokens: number; outputTokens: number; totalCost: number };
  compactionStatus: 'idle' | 'compacting' | null;
  queuedMessages: string[];  // steer queue
}
```

#### `chatRouterMachine` (client)

No context changes. New forwarded events + new route-level events.

#### New route pages (not actors — Svelte pages):

- `/models` — Model selection page
- `/tree` — Session tree navigation page

Both follow the existing `/agents` pattern: navigate to page → select → navigate back to `/chat`.

---

## Part B — Event Catalog

### New ClientMessage Types

#### 1. `SET_MODEL`

```
Payload:    { conversationId: string; provider: string; modelId: string }
Sent by:    ChatRouter → WS → SessionRouter → ConversationMachine
Handled by: server conversationMachine → session.setModel()
State:      context.model = { provider, modelId }
Broadcast:  MODEL_CHANGED to all clients of this conversation
```

#### 2. `SET_THINKING_LEVEL`

```
Payload:    { conversationId: string; thinkingLevel: ThinkingLevel }
Sent by:    ChatRouter → WS → SessionRouter → ConversationMachine
Handled by: server conversationMachine → session.setThinkingLevel()
State:      context.thinkingLevel = thinkingLevel
Broadcast:  THINKING_LEVEL_CHANGED to all clients of this conversation
```

#### 3. `STEER`

```
Payload:    { conversationId: string; text: string }
Sent by:    ChatRouter → WS → SessionRouter → ConversationMachine
Handled by: server conversationMachine → session.steer(text)
State:      None (server-side only, steer is a queue operation)
Broadcast:  None (the effect appears as normal SDK events when delivered)
```

#### 4. `COMPACT`

```
Payload:    { conversationId: string; customInstructions?: string }
Sent by:    ChatRouter → WS → SessionRouter → ConversationMachine
Handled by: server conversationMachine → session.compact(customInstructions)
State:      None (compaction runs async, results come via SDK events)
Broadcast:  None (compaction_start/end arrive via normal SDK_EVENT pipeline)
```

#### 5. `SET_SESSION_NAME`

```
Payload:    { conversationId: string; name: string }
Sent by:    ChatRouter → WS → SessionRouter → ConversationMachine
Handled by: server conversationMachine → sessionManager.appendSessionInfo(name)
State:      context.title = name
Broadcast:  SESSION_NAME_CHANGED to all clients
```

#### 6. `LIST_MODELS`

```
Payload:    { } (no conversationId — global query)
Sent by:    ChatRouter → WS → websocket.ts routeMessage()
Handled by: websocket.ts → getAvailableModels() → reply MODELS_LIST
State:      None
Broadcast:  MODELS_LIST to requesting client only
```

### New ServerMessage Types

#### 1. `MODEL_CHANGED`

```
Payload:    { conversationId: string; provider: string; modelId: string }
Sent by:    server conversationMachine → broadcast
Handled by: client chatRouter → child conversationMachine
State:      child context.model = { provider, modelId }
```

#### 2. `THINKING_LEVEL_CHANGED`

```
Payload:    { conversationId: string; thinkingLevel: ThinkingLevel }
Sent by:    server conversationMachine → broadcast
Handled by: client chatRouter → child conversationMachine
State:      child context.thinkingLevel = thinkingLevel
```

#### 3. `MODELS_LIST`

```
Payload:    { models: ModelInfo[] }
Where ModelInfo = { id: string; provider: string; name: string; thinkingSupported: boolean }
Sent by:    websocket.ts → requesting client
Handled by: client chatRouter → assign to context.models
State:      router context.models = ModelInfo[]
```

#### 4. `SESSION_NAME_CHANGED`

```
Payload:    { conversationId: string; name: string }
Sent by:    server conversationMachine → broadcast
Handled by: client chatRouter → child conversationMachine
State:      child context.title = name
```

### New SDK Event Types (in sdk.ts known types)

Currently ARA only recognizes 7 SDK event types. Adding 2 more:

#### `compaction_start`

```
Payload:    { type: 'compaction_start' }
Handled by: client conversationMachine → set compactionStatus = 'compacting'
            → insert CompactionBanner into messages
```

#### `compaction_end`

```
Payload:    { type: 'compaction_end'; tokensBefore: number }
Handled by: client conversationMachine → set compactionStatus = 'idle'
            → update CompactionBanner with final token count
```

### Existing SDK Event Payload Expansion

#### `agent_end` — add usage payload

```
Current:  { type: 'agent_end' }
After:    { type: 'agent_end'; usage?: { input: number; output: number; cacheRead: number; cacheWrite: number; totalTokens: number; cost: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number } } }
```

This data IS already present in the Pi SDK event — ARA's type definition just discards it. Fix the type, then accumulate in `context.usage`.

### Client-Only Events (not sent over WS)

#### `STEER_QUEUED`

```
Payload:    { text: string }
Handled by: client conversationMachine → append to context.queuedMessages
State:      context.queuedMessages = [...queuedMessages, text]
Trigger:    User presses Enter while streaming
```

---

## Part C — File Change Map

### Shared Types

| File | Change | New/Modified |
|------|--------|--------------|
| `src/lib/shared/types/events.ts` | Add 6 ClientMessage types, 4 ServerMessage types, `ModelInfo` type | Modified |
| `src/lib/shared/types/sdk.ts` | Add `compaction_start`, `compaction_end` to known types. Expand `agent_end` to carry `usage` payload | Modified |
| `src/lib/shared/types/conversation.ts` | Add `CompactionBannerMessage` to `DisplayMessage` union. Add usage fields to `Conversation` | Modified |
| `src/lib/shared/conversationReducer.ts` | Handle `compaction_start`, `compaction_end`, `agent_end` (usage). Handle `STEER_QUEUED` | Modified |

### Server

| File | Change | New/Modified |
|------|--------|--------------|
| `src/lib/server/modelRegistry.ts` | New file — singleton model registry accessor | **New** |
| `src/lib/server/websocket.ts` | Add route cases for `SET_MODEL`, `SET_THINKING_LEVEL`, `STEER`, `COMPACT`, `SET_SESSION_NAME`, `LIST_MODELS`. Init model registry. | Modified |
| `src/lib/server/machines/sessionRouterMachine.ts` | Add forwarded events: `SET_MODEL`, `SET_THINKING_LEVEL`, `STEER`, `COMPACT`, `SET_SESSION_NAME` | Modified |
| `src/lib/server/machines/conversationMachine.ts` | Add context fields (`model`, `thinkingLevel`, `usage`). Add actions for new events. Handle `agent_end` usage extraction. Handle compaction events. | Modified |
| `src/lib/server/sessionFactory.ts` | No changes needed — model/thinking level are set on the session after creation via `setModel()`/`setThinkingLevel()` | — |

### Client

| File | Change | New/Modified |
|------|--------|--------------|
| `src/lib/client/machines/chatRouterMachine.ts` | Add forwarded events + `MODELS_LIST` assign. Add `models` to context. | Modified |
| `src/lib/client/machines/conversationMachine.ts` | Add context fields (`model`, `thinkingLevel`, `usage`, `compactionStatus`, `queuedMessages`). Add actions for new events. | Modified |
| `src/lib/client/stores/chatStore.ts` | Expose `models`, `activeModel`, `activeThinkingLevel`, `activeUsage` derived stores. Add `setModel()`, `setThinkingLevel()`, `steer()`, `compact()`, `setSessionName()`, `listModels()` helpers. | Modified |
| `src/lib/client/components/Chat/ChatPage.svelte` | Toolbar: add model badge, thinking level toggle, usage badge, stop button, compact button. Wire abort. | Modified |
| `src/lib/client/components/Chat/ChatInput.svelte` | Enable textarea during streaming. Enter during streaming = steer. Show queued message count. Paste/drop images + preview. | Modified |
| `src/lib/client/components/Chat/MessageList.svelte` | Render `CompactionBannerMessage` entries | Modified |
| `src/lib/client/components/Chat/CompactionBanner.svelte` | Inline banner for compaction status | **New** |
| `src/lib/client/components/Layout/Sidebar.svelte` | Inline edit on double-click conversation title | Modified |
| `src/routes/models/+page.svelte` | Model selection focus page (list available models, select, navigate back) | **New** |
| `src/routes/tree/+page.svelte` | Session tree navigation page (Phase 5 only) | **New** |

---

## Feature-by-Feature UI Specification

### Feature 1: Abort Streaming

**Placement:** ChatPage toolbar — Stop button (■ icon), visible only when `$isStreaming`

```
Toolbar:  [model badge] [🧠 med] [agent]  [12.4k · $0.03]  [■ Stop] [⚡ Branch] [⚙]
                                                        ↑ only when streaming
```

**Behavior:**
- Clicking Stop calls `abort()` (already exists in store)
- Button hidden when not streaming

**Files:** `ChatPage.svelte` only

---

### Feature 2: Model Selection

**Placement:** Clickable model badge in toolbar → navigates to `/models` focus page

**Toolbar badge:**
```
[model: claude-sonnet-4]  ← clickable, navigates to /models
```

**/models page** (follows /agents pattern):
```
┌─────────────────────────────────────────┐
│ ← Back to Chat            Model Selection│
│                                          │
│ Select a model for this conversation     │
│                                          │
│ ┌─ Anthropic ──────────────────────────┐ │
│ │ ○ claude-sonnet-4    ✓ current       │ │
│ │ ○ claude-opus-4                      │ │
│ │ ○ claude-haiku-4                     │ │
│ └──────────────────────────────────────┘ │
│ ┌─ OpenAI ─────────────────────────────┐ │
│ │ ○ gpt-4o                             │ │
│ │ ○ gpt-4.1                            │ │
│ └──────────────────────────────────────┘ │
│ ┌─ Google ─────────────────────────────┐ │
│ │ ○ gemini-2.5-pro                     │ │
│ └──────────────────────────────────────┘ │
└─────────────────────────────────────────┘
```

**Behavior:**
- Click model → calls `setModel(conversationId, provider, modelId)` → navigates back to `/chat`
- Groups models by provider
- Current model highlighted
- Only shown when conversation is active

**Files:** `ChatPage.svelte` (badge), `/models/+page.svelte` (new), `chatStore.ts`, `Header.svelte` or `Sidebar.svelte` (nav link)

---

### Feature 3: Thinking Level Control

**Placement:** Cycle button in toolbar

```
[🧠 med]  ← click to cycle: off → minimal → low → medium → high → xhigh → off
```

**Behavior:**
- Single click cycles through levels
- Badge shows current level (abbreviated)
- Calls `setThinkingLevel(conversationId, level)` immediately on click
- No navigation — instant toggle

**Files:** `ChatPage.svelte` only

---

### Feature 4: Token Usage / Cost Display

**Placement:** Read-only badge in toolbar, right side

```
[12.4k · $0.03]  ← cumulative for this conversation
```

**Behavior:**
- Updates after each `agent_end` event
- Shows: total tokens (abbreviated: `12.4k`, `1.2M`) and cumulative cost
- Starts at `0 · $0.00`
- Read-only — no interaction

**Files:** `ChatPage.svelte`, `conversationReducer.ts` (accumulate usage), `sdk.ts` (expand `agent_end` type)

---

### Feature 5: Compaction UX

**Placement:** Inline banner in message stream

```
Messages:

  [user] Fix the bug in auth.ts
  [assistant] I'll look at the file...
  ─── ✦ Context compressed (was 52.3k tokens) ───
  [user] Now update the tests
  [assistant] ...
```

**Behavior:**
- `compaction_start` → insert banner with spinner: `⏳ Compressing context...`
- `compaction_end` → update banner with final state: `✦ Context compressed (was X tokens)`
- Banner is a `DisplayMessage` with role `system` — not user or assistant
- Manual trigger via compact button in toolbar (appears when conversation has > 5 messages)

**Manual trigger button in toolbar:**
```
[🔧 Compact]  ← only visible when conversation has history
```

**Files:** `CompactionBanner.svelte` (new), `MessageList.svelte`, `conversationReducer.ts`, `conversation.ts` (add system message type), `ChatPage.svelte` (compact button)

---

### Feature 6: Message Queue (Steer)

**Placement:** ChatInput — textarea stays enabled during streaming

```
When streaming:

  [ textarea: type to queue...          ] [Send ▶] ← queues as steer
   📋 "Check also the tests" ×                  ← queued message, dismissable

When not streaming:

  [ textarea: type a message...         ] [Send ▶] ← sends immediately
```

**Behavior:**
- Textarea is always enabled
- When streaming: Enter / Send → calls `steer(text)`, shows queued message below textarea
- Queued messages shown as dismissable chips
- Stop button in toolbar kills the current turn (existing abort behavior)
- When steer message is delivered by SDK, it appears as normal user message in stream — remove from queue at that point

**Files:** `ChatInput.svelte`, `clientConversationMachine.ts` (queue state), `chatStore.ts` (steer helper)

---

### Feature 7: Image Paste / Upload

**Placement:** ChatInput — paste/drop handlers + preview thumbnails

```
[ textarea                              ] [Send ▶]
  🖼 screenshot.png ×   🖁 photo.png ×         ← preview thumbnails with remove
```

**Behavior:**
- Ctrl+V with clipboard image → capture, show preview
- Drag and drop image file → capture, show preview
- Previews shown as small thumbnails below textarea with × to remove
- On send, images passed in `SendMessageMessage.images` array (protocol already supports this)
- Images stored as `ImageContent[]` in component state, cleared on send

**Files:** `ChatInput.svelte` only

---

### Feature 8: Session Naming

**Placement:** Sidebar — inline edit on conversation title

```
Normal:   💬 Fix the bug in auth.ts  🗑
Editing:  💬 [Renamed title____] ✅ 🗑  ← double-click to enter edit mode
```

**Behavior:**
- Double-click conversation title → enters edit mode (inline text input)
- Enter saves → calls `setSessionName(conversationId, name)`
- Escape cancels → reverts to previous title
- Click elsewhere (blur) saves

**Files:** `Sidebar.svelte` only

---

### Feature 9: Session Tree Navigation

**Placement:** Focus page at `/tree` — accessed via toolbar button or sidebar

```
Toolbar:  [🌳 Tree]  ← navigates to /tree

/tree page:

┌──────────────────────────────────────────────┐
│ ← Back to Chat          Session Tree          │
│                                               │
│ ○ Fix the bug in auth.ts                      │
│ ├── ○ I'll check the auth module              │
│ │   ├── ○ Found the issue in line 42          │
│ │   │   └── ○ Now update the tests ← current  │
│ │   └── ○ Try a different approach            │
│ │       └── ○ That worked better              │
│ └── ○ Let me look at the router instead       │
│     └── ○ Router looks fine                   │
│                                               │
│ Click any node to navigate there              │
└──────────────────────────────────────────────┘
```

**Behavior:**
- Shows tree of entries for active conversation's session
- Each node shows truncated message content
- Current position highlighted
- Click a node → calls `navigateTree(targetId)` → session rewinds to that point
- Node types visually distinguished: user messages, assistant responses, tool calls
- Labels/bookmarks shown if present

**Server requirements:**
- New `GET_TREE` ClientMessage → returns tree structure from `sessionManager.getTree()`
- New `NAVIGATE_TREE` ClientMessage with `{ conversationId, targetId }` → calls `session.navigateTree(targetId)`
- After navigation, client needs to rebuild message display from the new position

**This is the most complex feature. Recommend a dedicated design session before implementation.**

**Files:** `/tree/+page.svelte` (new), `chatStore.ts`, `sessionRouterMachine.ts`, `conversationMachine.ts`, `events.ts`, `websocket.ts`

---

## Updated Toolbar Layout (All Features Combined)

```
┌─────────────────────────────────────────────────────────────────────────┐
│ [claude-sonnet-4 ↗] [🧠 med] [Default]  │  [12.4k · $0.03]  [🔧] [■] [⚡] [⚙] │
│       ↑ /models     ↑ cycle  ↑ agent     ↑ usage        compact stop branch set │
└─────────────────────────────────────────────────────────────────────────┘
```

Left side: conversation identity (model, thinking, agent)  
Right side: actions and status (usage, compact, stop, branch, settings)

---

## Action Count Check (§8.3 — max 15 per machine)

### Server conversationMachine — current: 8 actions

Existing: `effectSendMessage`, `effectAbort`, `assignSetAgent`, `effectSetAgent`, `assignAddClient`, `assignRemoveClient`, `effectBroadcastSdkEvent`, `effectBroadcastError`

Adding: `effectSetModel` (+1), `effectSetThinkingLevel` (+1), `effectSteer` (+1), `effectCompact` (+1), `effectSetSessionName` (+1)

**Total: 13 actions.** Under the 15 limit. ✓

### Client conversationMachine — current: 5 actions

Existing: `handleSdkEvent`, `addUserMessage`, `abortConversation`, `setTitle`, `setAgent`

Adding: `setModel` (+1), `setThinkingLevel` (+1), `queueSteer` (+1), `setSessionName` (+1)

**Total: 9 actions.** Under the 15 limit. ✓

### Event count check (§8.2 — max 10 for entity machines)

Server conversationMachine current: 8 events. Adding 5 new: `SET_MODEL`, `SET_THINKING_LEVEL`, `STEER`, `COMPACT`, `SET_SESSION_NAME`.

**Total: 13 events.** Over the 10-event limit. ⚠️

**Mitigation:** `STEER` and `COMPACT` are passthrough operations with trivial handlers (call SDK method, no state change). They could be collapsed into a single `SESSION_ACTION` event with a discriminated action field:

```ts
type SessionAction =
  | { action: 'steer'; text: string }
  | { action: 'compact'; customInstructions?: string };

{ type: 'SESSION_ACTION'; payload: SessionAction }
```

This keeps the event count at 10 (replacing 2 events with 1). The handler is still trivial — switch on `payload.action` and call the corresponding SDK method. No business logic enters the machine.

**Revised total: 10 events.** At the limit. ✓

---

## New Shared Types Summary

### events.ts additions

```ts
// ClientMessage additions
interface SetModelMessage {
  type: 'SET_MODEL';
  conversationId: string;
  provider: string;
  modelId: string;
}

interface SetThinkingLevelMessage {
  type: 'SET_THINKING_LEVEL';
  conversationId: string;
  thinkingLevel: ThinkingLevel;
}

interface SteerMessage {
  type: 'STEER';
  conversationId: string;
  text: string;
}

interface CompactMessage {
  type: 'COMPACT';
  conversationId: string;
  customInstructions?: string;
}

interface SetSessionNameMessage {
  type: 'SET_SESSION_NAME';
  conversationId: string;
  name: string;
}

interface ListModelsMessage {
  type: 'LIST_MODELS';
}

// ServerMessage additions
interface ModelChangedMessage {
  type: 'MODEL_CHANGED';
  conversationId: string;
  provider: string;
  modelId: string;
}

interface ThinkingLevelChangedMessage {
  type: 'THINKING_LEVEL_CHANGED';
  conversationId: string;
  thinkingLevel: ThinkingLevel;
}

interface ModelsListMessage {
  type: 'MODELS_LIST';
  models: ModelInfo[];
}

interface SessionNameChangedMessage {
  type: 'SESSION_NAME_CHANGED';
  conversationId: string;
  name: string;
}

// Supporting types
interface ModelInfo {
  id: string;
  provider: string;
  name: string;
  thinkingSupported: boolean;
}
```

### conversation.ts additions

```ts
// System banner for compaction events
interface SystemMessage {
  role: 'system';
  id: string;
  content: string;
  systemType: 'compaction';
  status: 'running' | 'completed';
  tokensBefore?: number;
  timestamp: number;
}

// Updated DisplayMessage union
type DisplayMessage = UserMessage | AssistantMessage | SystemMessage;
```

### sdk.ts additions

```ts
// Add to known types
| { type: 'compaction_start' }
| { type: 'compaction_end'; tokensBefore: number }

// Expand agent_end
| { type: 'agent_end'; usage?: UsagePayload }

interface UsagePayload {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  totalTokens: number;
  cost: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    total: number;
  };
}
```

---

## Risks and Open Questions

1. **Model listing requires ModelRegistry on server.** Currently each session creates its own `ModelRegistry`. We need a shared one for `LIST_MODELS`. The singleton pattern is safe (read-only, no growth) but needs the `auth.json` to have valid credentials.

2. **agent_end usage payload structure** — I assumed it matches Pi's `Usage` type from the session docs. This needs verification against the actual SDK event shape at implementation time.

3. **Steer queue synchronization** — When a steer message is queued client-side but the session ends before delivery, the queue should be cleared. The `agent_end` event handler on the client should clear `queuedMessages`.

4. **Tree navigation rebuilds the message list.** After `navigateTree()`, the client's DisplayMessage[] is stale (it was built incrementally from streaming). The server needs to send a `SESSION_NAVIGATED` message with rebuilt DisplayMessage[] so the client can replace its state.

5. **Session name in sidebar vs router.** The session name is stored in the Pi session file via `appendSessionInfo()`. On server restart / reconnect, the history list needs to surface session names instead of first-message excerpts. This may require updating `historyMachine.ts` to read session names.
