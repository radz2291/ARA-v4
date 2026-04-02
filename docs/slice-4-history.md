# Slice 4: History — Spec & Checklist

**Goal**: Browse past sessions, click to resume seamlessly, optionally branch.

---

## UX Philosophy

> Same experience as ChatGPT's sidebar history. Click a conversation, you're in it. No ceremony.

- History page = list of past sessions (from both CLI and web)
- Click a session → opens in the chat view, messages load, input is ready
- It becomes an active conversation in the sidebar
- Behind the scenes: session is reopened from disk, not recreated
- Fork is a secondary action (small "Branch" option in the chat toolbar)
- No "Continue" button. No "Fork" button on the history page. Just click and type.

---

## User Flows

### Flow 1: Browse & Resume (primary)

```
User opens /history
  → Sees list of past sessions (date, first message, message count)
  → Clicks one
  → Navigates to /chat
  → Chat view loads with all past messages
  → Input is active, ready to type
  → Session appears in sidebar
  → New messages append to the same session file
```

### Flow 2: Branch (secondary)

```
User is in a resumed conversation
  → Clicks "Branch" in the chat toolbar
  → System forks the session into a new one
  → User is now in a new conversation with the same history
  → Original session is untouched
  → New conversation appears in sidebar
```

---

## Technical Changes

### 1. Persist Web Sessions to Disk

**File**: `src/lib/server/machines/sessionManagerMachine.ts`

- Change `PiSessionManager.inMemory()` → `PiSessionManager.create(process.cwd())`
- New conversations now get a JSONL file on disk
- They show up in `listAll()` alongside CLI sessions
- They survive server restarts

### 2. Server: Resume Session Handler

**New message types** in `events.ts`:

```
Client → Server:
  RESUME_SESSION { sessionPath: string }

Server → Client:
  SESSION_RESUMED { conversation: ConversationSummary, messages: DisplayMessage[] }
```

**Logic**:
1. `PiSessionManager.open(sessionPath)` — reopen the session file
2. `buildSessionContext()` — get the resolved message list
3. Create a new SDK `AgentSession` from the opened `SessionManager`
4. Subscribe SDK events to the broadcast pipeline
5. Register as an active conversation
6. Send `SESSION_RESUMED` back with conversation summary + full message history

### 3. Server: Branch Handler

**New message types** in `events.ts`:

```
Client → Server:
  BRANCH_SESSION { conversationId: string }

Server → Client:
  CONVERSATION_CREATED { conversation: ConversationSummary }
```

**Logic**:
1. Find the active conversation by `conversationId`
2. Get its session file path
3. `PiSessionManager.forkFrom(sourcePath, process.cwd())` — fork it
4. Create a new SDK `AgentSession` from the forked `SessionManager`
5. Subscribe SDK events
6. Send `CONVERSATION_CREATED` to the client (same as new chat)
7. Client switches to the new conversation, original stays in sidebar

### 4. Server: History Detail — Not Needed

No separate detail page. Click in history list goes straight to chat via RESUME_SESSION.

### 5. Client: chatMachine Updates

**New events**:
- `RESUME_SESSION { sessionPath }` → forwards to server
- `BRANCH_SESSION { conversationId }` → forwards to server
- `LOAD_SESSION_DETAIL { sessionPath }` → forwards to server
- `SESSION_RESUMED` (from server) → add conversation with messages, switch to it
- `SESSION_DETAIL` (from server) → store detail for history view

**New actions**:
- `handleSessionResumed` — creates conversation with existing messages, sets active
- `handleSessionDetail` — stores session detail for the detail page
- `forwardResumeSession` — send RESUME_SESSION to transport
- `forwardBranchSession` — send BRANCH_SESSION to transport

### 6. Client: History List Page

**File**: `src/routes/history/+page.svelte`

- On mount: call `loadHistory()` to fetch session list
- Display sessions in a list/card layout:
  - First message preview (truncated)
  - Date (relative or absolute)
  - Message count badge
  - Project directory (cwd)
- Click a session → navigate to `/history/[id]` for preview, or directly to chat
- Empty state when no sessions
- Loading state while fetching

### 7. Client: No Detail Page

Click history item → straight to chat. No preview page.

### 8. Client: Branch Action

**In ChatPage or toolbar**:
- Small "Branch" button (icon, secondary styling)
- Only shown for resumed conversations (or all conversations?)
- Click → `branchSession(conversationId)` → client sends BRANCH_SESSION
- Server forks, sends CONVERSATION_CREATED → client switches to new conversation

---

## Files to Create or Modify

### Create
- (nothing new — we reuse existing chat page)

### Modify
- `src/lib/shared/types/events.ts` — add RESUME_SESSION, SESSION_RESUMED, BRANCH_SESSION, LOAD_SESSION_DETAIL, SESSION_DETAIL
- `src/lib/server/machines/sessionManagerMachine.ts` — persist to disk, add resume & branch logic
- `src/lib/server/websocket.ts` — route new message types
- `src/lib/client/machines/chatMachine.ts` — handle new events
- `src/lib/client/stores/chatStore.ts` — expose new helpers
- `src/routes/history/+page.svelte` — replace placeholder with real UI

---

## Implementation Order

```
Step 1: Switch from inMemory() to create() — persist web sessions
Step 2: Add new message types to events.ts
Step 3: Server — implement RESUME_SESSION handler
Step 4: Server — implement BRANCH_SESSION handler
Step 5: Server — implement LOAD_SESSION_DETAIL handler
Step 6: Server — wire routes in websocket.ts
Step 7: Client — add new events & actions to chatMachine
Step 8: Client — add helpers to chatStore
Step 9: Client — build history list page
Step 10: Client — build history detail page
Step 11: Client — add branch button to chat toolbar
Step 12: Manual test
```

---

## Manual Test Checklist

- [ ] Start server, create a conversation, send messages, restart server
- [ ] Navigate to /history → see the conversation from before restart
- [ ] See CLI sessions in the list too (if any exist)
- [ ] Click a session → see messages in detail view
- [ ] Click "Open in Chat" → messages load in chat, input is ready
- [ ] Type a message → response streams, new messages append to same session
- [ ] Conversation appears in sidebar
- [ ] Navigate away and back → conversation still there with full history
- [ ] In a resumed conversation, click "Branch"
- [ ] New conversation created with same history
- [ ] Original conversation unchanged in sidebar
- [ ] Both conversations work independently

---

## Design Decisions

1. **Branch button** — small icon in the chat toolbar, next to the agent badge
2. **Click behavior** — straight into chat, no preview page. Like ChatGPT.
3. **Dedup** — if session is already active, switch to it instead of reopening
4. **No detail page** — removed `/history/[id]/+page.svelte` from scope
