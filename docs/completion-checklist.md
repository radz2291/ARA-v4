# Pi Web Manager - Completion Checklist

**Version**: 2.0  
**Date**: 2026-03-28  
**Approach**: Vertical Slice (working increments)

---

## How to Use This Checklist

1. Complete each **Slice** in order
2. Each slice builds on the previous
3. **Definition of Done** = All items checked + manual test passes
4. Commit after each slice is complete

---

## Slice 1: Basic Chat

**Goal**: One conversation, send message, see streaming response

### 1.1 Project Setup

- [x] Initialize SvelteKit project: `npm create svelte@latest pi-web-manager`
- [x] Install dependencies:
  ```bash
  npm install @mariozechner/pi-coding-agent xstate ws
  npm install -D tailwindcss postcss autoprefixer @types/ws
  npx tailwindcss init -p
  ```
- [x] Configure `tailwind.config.js` (content paths, dark mode)
- [x] Create `src/app.css` with Tailwind directives
- [x] Create folder structure:
  ```
  src/lib/
  ├── server/
  │   └── machines/
  ├── client/
  │   ├── machines/
  │   └── stores/
  └── shared/
      └── types/
  ```

### 1.2 Shared Types

- [x] Create `src/lib/shared/types/events.ts`
  - [x] `ClientMessage` union type
  - [x] `ServerMessage` union type
  - [x] `ConversationSummary` interface
- [x] Create `src/lib/shared/types/sdk.ts`
  - [x] `SdkEvent` union type (all SDK event types)
- [x] Create `src/lib/shared/types/conversation.ts`
  - [x] `DisplayMessage` union type
  - [x] `Conversation` interface

### 1.3 Server: SessionManagerMachine

- [x] Create `src/lib/server/machines/sessionManagerMachine.ts`
  - [x] Define `SessionManagerContext` interface
  - [x] Define `SessionManagerEvent` union type
  - [x] Implement `registerClient` action
  - [x] Implement `createConversation` action (creates SDK session)
  - [x] Implement `forwardMessage` action (calls `session.prompt()`)
  - [x] Set up SDK subscription (forward events to clients)
  - [x] Add `conversationExists` guard

### 1.4 Server: WebSocket

- [x] Create `src/lib/server/websocket.ts`
  - [x] `handleWebSocket(ws, sessionManager)` function
  - [x] `routeMessage(clientId, msg, sessionManager)` function
  - [x] Handle `CREATE_CONVERSATION`
  - [x] Handle `SEND_MESSAGE`

### 1.5 Server: SvelteKit Integration

- [x] Create `src/hooks.server.ts`
  - [x] Initialize `SessionManagerMachine` actor on startup
  - [x] Create WebSocketServer on port 8080
  - [x] Localhost-only security check
  - [x] Session manager accessible via websocket module
- [x] Create `src/app.d.ts`
  - [x] App type declarations

### 1.6 Client: WebSocket Store

- [x] Create `src/lib/client/stores/websocketStore.ts`
  - [x] `connect()` with auto-reconnect
  - [x] `disconnect()` cleanup
  - [x] `send(msg)` helper
  - [x] `createConversation()`
  - [x] `sendMessage(conversationId, text)`
  - [x] `handleMessage(msg)` - route incoming messages
  - [x] `handleSdkEvent(conversationId, event)` - process SDK events
  - [x] Derived stores: `connected`, `conversations`, `activeConversation`

### 1.7 Client: Components

- [x] Create `src/lib/client/components/Layout/AppShell.svelte`
  - [x] Basic flex layout container
- [x] Create `src/lib/client/components/Chat/ChatPage.svelte`
  - [x] Empty state (no conversation)
  - [x] Active conversation view
- [x] Create `src/lib/client/components/Chat/MessageList.svelte`
  - [x] Render messages array
  - [x] Auto-scroll to bottom
- [x] Create `src/lib/client/components/Chat/Message.svelte`
  - [x] User message styling
  - [x] Assistant message styling (text only for now)
  - [ ] ~~Streaming cursor animation~~ → **Has thinking block, tool calls, but no explicit cursor animation**
- [x] Create `src/lib/client/components/Chat/ChatInput.svelte`
  - [x] Textarea input
  - [x] Send button
  - [x] Enter to send, Shift+Enter for newline
  - [x] Disabled state during streaming

### 1.8 Routes

- [x] Create `src/routes/+layout.svelte` (AppShell wrapper)
- [x] Create `src/routes/+page.svelte` (redirect to /chat)
- [x] Create `src/routes/chat/+page.svelte` (ChatPage, auto-create conversation)

### 1.9 Manual Test: Slice 1

- [x] Start server: `npm run dev`
- [x] Open http://localhost:3000
- [x] WebSocket connects (check console)
- [x] Conversation auto-created
- [x] Type message and send
- [x] See streaming response (text appears character by character)
- [x] Response completes, input re-enables
- [x] Send another message (context maintained)
- [x] Tool calls visible during streaming
- [x] Stop/Abort button works

---

## Slice 2: Multiple Conversations

**Goal**: Sidebar with chat list, create new, switch between

### 2.1 Server: SessionManager Updates

- [x] Add `unregisterClient` action (client disconnect cleanup)
- [x] Add `disposeConversation` action
  - [x] Call `session.dispose()`
  - [x] Notify clients of disposal
- [x] Add `switchConversation` action
  - [x] Add client to conversation's `clientIds`
  - [x] Update client's `activeConversationId`
- [x] Track client-to-conversation mapping

### 2.2 Server: WebSocket Updates

- [x] Handle `CLIENT_DISCONNECTED` (from ws.on('close'))
- [x] Handle `SWITCH_CONVERSATION` message
- [x] Handle `DISPOSE_CONVERSATION` message

### 2.3 Client: Store Updates

- [x] Add `switchConversation(id)` method
- [x] Add `disposeConversation(id)` method
- [x] Handle `CONVERSATION_DISPOSED` message
- [x] Update `getConversationList()` helper

### 2.4 Client: Components

- [x] Create `src/lib/client/components/Layout/Sidebar.svelte`
  - [x] "New Chat" button
  - [x] Conversation list (clickable)
  - [x] Active conversation highlight
  - [x] Bottom navigation links
- [x] Update `AppShell.svelte` to include Sidebar
- [x] Create `src/lib/client/components/Layout/Header.svelte`
  - [x] App title
  - [x] Mobile menu button (placeholder)

### 2.5 Manual Test: Slice 2

- [x] Create new chat → Appears in sidebar
- [x] Send message in "Chat A"
- [x] Click "New Chat" → New conversation created
- [x] Send message in "Chat B"
- [x] Click "Chat A" in sidebar → Switches, history preserved
- [x] Close browser tab
- [x] Reopen → WebSocket reconnects
- [x] Conversations still listed (server-side state)

---

## Slice 3: Agents

**Goal**: Select agent per conversation, agent affects behavior

### 3.1 Server: Agent Loading

- [x] Create `src/lib/server/agents.ts`
  - [x] `loadAgentSystemPrompt(agentName)` function
  - [x] Read from `~/.pi/agent/agents/{agentName}/SYSTEM.md`
  - [x] `listAgents()` function (return available agent names)

### 3.2 Server: SessionManager Updates

- [x] Update `createConversation` to accept `agent` parameter
  - [x] Agent system prompt injected via `before_agent_start` extension hook (not systemPromptOverride)
- [x] Add `setAgent` action
  - [x] Metadata-only update — no session destruction
  - [x] Updates mutable `agentRef` that `before_agent_start` reads per-turn
  - [x] Conversation history fully preserved on agent switch
  - [x] Notifies clients via `CONVERSATION_UPDATED` message

### 3.3 Server: WebSocket Updates

- [x] Handle `SET_AGENT` message
- [x] Handle `LIST_AGENTS` message → discovers agents → sends AGENTS_LIST back

### 3.4 Client: Store Updates

- [x] Add `setAgent(conversationId, agent)` method
- [x] Track `agent` per conversation
- [x] Handle agent change in conversation state
- [x] Add `listAgents()` method
- [x] Handle `AGENTS_LIST` message
- [x] Store `agents[]` in state

### 3.5 Client: Components

- [x] Add agent toolbar to ChatPage (shows current agent badge + gear icon → `/agents?mode=switch`)
- [x] Create `src/routes/agents/+page.svelte` — dual-mode agent browser:
  - [x] **Launch mode** (default): pick agent → `createConversation({ agent })` → new chat
  - [x] **Switch mode** (via gear icon `?mode=switch`): pick agent → `setAgent()` → update current chat
  - [x] Adaptive header: "Pick an Agent" vs "Switch Agent"
  - [x] "Back to Chat" link only shown in switch mode
  - [x] "No Agent (Default)" card only shown in switch mode
  - [x] Agent cards grouped by category

### 3.6 Manual Test: Slice 3
- [x] Navigate to /agents directly → see "Pick an Agent" header, no back link
- [x] Click agent card → new conversation created with agent → redirected to /chat
- [x] Agent badge shows in chat toolbar
- [x] Send message → Response reflects agent's system prompt
- [x] Click gear icon → /agents?mode=switch → "Switch Agent" header with back link
- [x] Switch to different agent → Current chat agent changes, history preserved
- [x] Switch to "No Agent (Default)" → Agent removed from current chat
- [x] Agent persisted across conversation switches

---

## Slice 4: History

**Goal**: Browse past sessions, view messages, fork to new chat

### 4.1 Server: HistoryMachine

- [ ] Create `src/lib/server/machines/historyMachine.ts`
  - [ ] States: idle, loading, loaded, error
  - [ ] Context: sessions[], selectedId, error
  - [ ] `loadSessions` actor (uses `SessionManager.listAll()`)
  - [ ] Events: LOAD_SESSIONS, SELECT_SESSION

### 4.2 Server: History Endpoint

- [ ] Create `src/routes/api/history/+server.ts` (REST endpoint)
  - [ ] GET: Return session list
  - [ ] Use `SessionManager.listAll()` from Pi SDK
- [ ] Or: Handle via WebSocket with HistoryMachine

### 4.3 Server: Fork Handler

- [ ] Add fork functionality to SessionManagerMachine or separate
- [ ] Use `SessionManager.forkFrom()` to create new session from old

### 4.4 Client: Store Updates

- [x] Add `loadHistory()` method
- [x] Add `forkSession(sessionPath)` method
- [x] Store `sessions[]` array
- [x] Handle `HISTORY_LOADED` message

### 4.5 Client: Components

- [x] Create `src/routes/history/+page.svelte`
  - [ ] Session list with metadata (date, first message, count)
  - [ ] Click to view
- [ ] Create `src/routes/history/[id]/+page.svelte`
  - [ ] Display messages (read-only)
  - [ ] "Continue" button (fork to new chat)

### 4.6 Manual Test: Slice 4
- [ ] Navigate to /history
- [ ] See list of past sessions
- [ ] Click session → View messages
- [ ] Click "Continue" → New chat created with history
- [ ] Can continue conversation from that point

---

## Slice 5: Polish

**Goal**: Production-ready, mobile-friendly, error-handled

### 5.1 Mobile Layout

- [ ] Create `src/lib/client/components/Layout/MobileDrawer.svelte`
  - [ ] Slide-out from left
  - [ ] Backdrop overlay
  - [ ] Close on backdrop click
  - [ ] Animation (CSS transition)
- [ ] Update `AppShell.svelte`
  - [ ] Detect mobile (768px breakpoint)
  - [ ] Show hamburger menu on mobile
  - [ ] Hide sidebar on mobile (use drawer instead)
- [ ] Update `ChatInput.svelte`
  - [ ] Touch-friendly tap targets (44px minimum)
  - [ ] Handle virtual keyboard

### 5.2 Thinking Block Display

- [x] Create `src/lib/client/components/Chat/ReasoningSection.svelte`
  - [x] Collapsible container
  - [x] "Thinking..." header
  - [x] Streaming thinking text
  - [x] Collapse/expand toggle
- [x] Integrate into `Message.svelte` (inline collapsible)

### 5.3 Tool Call Display

- [x] Create `src/lib/client/components/Chat/ToolCall.svelte`
  - [x] Tool name and status icon
  - [x] Spinner while running
  - [x] Collapsible result
  - [x] Error styling for failed tools
- [x] Create `src/lib/client/components/Chat/ToolCallList.svelte`
- [x] Integrate into `Message.svelte` (inline display)

### 5.4 Loading & Empty States

- [ ] Create `src/lib/client/components/Common/Spinner.svelte`
- [ ] Create `src/lib/client/components/Common/Skeleton.svelte`
- [x] Add empty state to ChatPage (no conversation)
- [x] Add empty state to HistoryPage (no sessions)
- [x] Add loading state to HistoryPage

### 5.5 Error Handling

- [ ] Create `src/lib/client/components/Common/ErrorBanner.svelte`
- [x] Handle WebSocket disconnect in UI
  - [x] Show "Reconnecting..." banner
  - [x] Retry indicator
- [x] Handle SDK errors
  - [x] Parse error message
  - [x] Show user-friendly text
  - [ ] "Retry" button where applicable
- [ ] Add error boundary to layout

### 5.6 Settings Page

- [x] Create `src/routes/settings/+page.svelte`
  - [ ] Theme toggle (dark/light/system)
  - [ ] About section (version, links)
  - [ ] Clear cache option (optional)

### 5.7 Status Bar

- [ ] Create `src/lib/client/components/Layout/StatusBar.svelte`
  - [ ] Display active agent
  - [ ] Display token count
  - [ ] Display model name
  - [ ] Display working directory
- [ ] Add to AppShell (bottom of screen)

### 5.8 Auto-Title Conversations

- [ ] Generate title from first user message
  - [ ] Truncate to 50 characters
  - [ ] Update conversation title in store
  - [ ] Update sidebar display

### 5.9 Theme Implementation

- [ ] Create `src/lib/client/machines/appMachine.ts`
  - [ ] Theme state
  - [ ] SET_THEME action
  - [ ] Persist to localStorage
- [ ] Apply theme class to `<html>` element
- [ ] Test all components in dark/light mode

### 5.10 Manual Test: Slice 5
- [ ] Test on mobile device or Chrome DevTools mobile mode
- [ ] Open drawer → Navigate → Close drawer
- [ ] Toggle theme → All components update
- [ ] Trigger error → User-friendly message shown
- [ ] Disconnect network → Reconnecting UI appears
- [ ] View conversation with thinking blocks → Collapsible
- [ ] View conversation with tool calls → Status shown
- [ ] All empty states look good
- [ ] All loading states look good

---

## Final Checklist

### Core Functionality
- [x] Can create new conversations
- [x] Can send messages and see streaming responses
- [x] Can switch between multiple conversations
- [x] Can select agents per conversation
- [ ] Can browse history
- [ ] Can fork old sessions to new chats

### UI/UX
- [x] Works on desktop
- [ ] Works on mobile
- [x] Dark mode works
- [ ] Light mode works
- [x] All states have appropriate feedback
- [x] Errors are user-friendly

### Technical
- [x] WebSocket reconnects automatically
- [x] Sessions are cleaned up on disconnect
- [ ] No console errors in normal operation
- [ ] TypeScript compiles without errors

---

## Quick Reference: File Creation Order

```
Slice 1:
├── src/lib/shared/types/events.ts           ✅
├── src/lib/shared/types/sdk.ts              ✅
├── src/lib/shared/types/conversation.ts     ✅
├── src/lib/server/machines/sessionManagerMachine.ts  ✅ (XState)
├── src/lib/server/machines/connectionMachine.ts      ✅ (XState)
├── src/lib/server/machines/historyMachine.ts         ✅ (XState)
├── src/lib/server/machines/index.ts         ✅
├── src/lib/server/websocket.ts              ✅
├── src/hooks.server.ts                      ✅
├── src/app.d.ts                             ✅
├── src/lib/client/stores/websocketStore.ts  ✅
├── src/lib/client/stores/appStore.ts        ✅ (XState actors)
├── src/lib/client/machines/appMachine.ts    ✅ (XState)
├── src/lib/client/machines/chatMachine.ts   ✅ (XState)
├── src/lib/client/machines/sidebarMachine.ts ✅ (XState)
├── src/lib/client/machines/index.ts         ✅
├── src/lib/client/components/Layout/AppShell.svelte      ✅
├── src/lib/client/components/Chat/ChatPage.svelte        ✅
├── src/lib/client/components/Chat/MessageList.svelte     ✅
├── src/lib/client/components/Chat/Message.svelte         ✅
├── src/lib/client/components/Chat/ChatInput.svelte       ✅
├── src/routes/+layout.svelte                ✅
├── src/routes/+page.svelte                  ✅
└── src/routes/chat/+page.svelte             ✅

Slice 2:
├── src/lib/client/components/Layout/Sidebar.svelte    ✅
└── src/lib/client/components/Layout/Header.svelte     ✅

Slice 3:
├── src/lib/server/agents.ts                  ✅ (ported from multi-agent extension, with caching)
├── src/lib/client/components/Agents/          ❌ (skipped - using /agents page instead)
└── src/routes/agents/+page.svelte            ✅ (dual-mode: launch + switch agent browser)

Slice 4:
├── src/lib/server/machines/historyMachine.ts    ❌ (not created)
├── src/routes/api/history/+server.ts         ❌ (not created)
├── src/routes/history/+page.svelte           ✅ (placeholder)
└── src/routes/history/[id]/+page.svelte      ❌ (not created)

Slice 5:
├── src/lib/client/machines/appMachine.ts        ✅
├── src/lib/client/components/Layout/MobileDrawer.svelte   ❌
├── src/lib/client/components/Layout/StatusBar.svelte       ❌
├── src/lib/client/components/Chat/ReasoningSection.svelte  ✅
├── src/lib/client/components/Chat/ToolCall.svelte          ✅
├── src/lib/client/components/Chat/ToolCallList.svelte      ✅
├── src/lib/client/components/Chat/MarkdownContent.svelte   ✅
├── src/lib/client/components/Common/Spinner.svelte         ❌ (folder exists but empty)
├── src/lib/client/components/Common/Skeleton.svelte        ❌
├── src/lib/client/components/Common/ErrorBanner.svelte     ❌
└── src/routes/settings/+page.svelte            ✅ (placeholder)
```

---

**End of Completion Checklist**

*Good luck with the implementation! 🚀*
