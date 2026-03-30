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

- [ ] Initialize SvelteKit project: `npm create svelte@latest pi-web-manager`
- [ ] Install dependencies:
  ```bash
  npm install @mariozechner/pi-coding-agent xstate ws
  npm install -D tailwindcss postcss autoprefixer @types/ws
  npx tailwindcss init -p
  ```
- [ ] Configure `tailwind.config.js` (content paths, dark mode)
- [ ] Create `src/app.css` with Tailwind directives
- [ ] Create folder structure:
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

- [ ] Create `src/lib/shared/types/events.ts`
  - [ ] `ClientMessage` union type
  - [ ] `ServerMessage` union type
  - [ ] `ConversationSummary` interface
- [ ] Create `src/lib/shared/types/sdk.ts`
  - [ ] `SdkEvent` union type (all SDK event types)
- [ ] Create `src/lib/shared/types/conversation.ts`
  - [ ] `DisplayMessage` union type
  - [ ] `Conversation` interface

### 1.3 Server: SessionManagerMachine

- [ ] Create `src/lib/server/machines/sessionManagerMachine.ts`
  - [ ] Define `SessionManagerContext` interface
  - [ ] Define `SessionManagerEvent` union type
  - [ ] Implement `registerClient` action
  - [ ] Implement `createConversation` action (creates SDK session)
  - [ ] Implement `forwardMessage` action (calls `session.prompt()`)
  - [ ] Set up SDK subscription (forward events to clients)
  - [ ] Add `conversationExists` guard

### 1.4 Server: WebSocket

- [ ] Create `src/lib/server/websocket.ts`
  - [ ] `handleWebSocket(ws, sessionManager)` function
  - [ ] `routeMessage(clientId, msg, sessionManager)` function
  - [ ] Handle `CREATE_CONVERSATION`
  - [ ] Handle `SEND_MESSAGE`

### 1.5 Server: SvelteKit Integration

- [ ] Create `src/hooks.server.ts`
  - [ ] Initialize `sessionManagerMachine` actor on startup
  - [ ] Create WebSocketServer on port 8080
  - [ ] Localhost-only security check
  - [ ] Pass `sessionManager` to `event.locals`
- [ ] Create `src/app.d.ts`
  - [ ] Add `sessionManager` to `App.Locals`

### 1.6 Client: WebSocket Store

- [ ] Create `src/lib/client/stores/websocketStore.ts`
  - [ ] `connect()` with auto-reconnect
  - [ ] `disconnect()` cleanup
  - [ ] `send(msg)` helper
  - [ ] `createConversation()`
  - [ ] `sendMessage(conversationId, text)`
  - [ ] `handleMessage(msg)` - route incoming messages
  - [ ] `handleSdkEvent(conversationId, event)` - process SDK events
  - [ ] Derived stores: `connected`, `conversations`, `activeConversation`

### 1.7 Client: Components

- [ ] Create `src/lib/client/components/Layout/AppShell.svelte`
  - [ ] Basic flex layout container
- [ ] Create `src/lib/client/components/Chat/ChatPage.svelte`
  - [ ] Empty state (no conversation)
  - [ ] Active conversation view
- [ ] Create `src/lib/client/components/Chat/MessageList.svelte`
  - [ ] Render messages array
  - [ ] Auto-scroll to bottom
- [ ] Create `src/lib/client/components/Chat/Message.svelte`
  - [ ] User message styling
  - [ ] Assistant message styling (text only for now)
  - [ ] Streaming cursor animation
- [ ] Create `src/lib/client/components/Chat/ChatInput.svelte`
  - [ ] Textarea input
  - [ ] Send button
  - [ ] Enter to send, Shift+Enter for newline
  - [ ] Disabled state during streaming

### 1.8 Routes

- [ ] Create `src/routes/+layout.svelte` (AppShell wrapper)
- [ ] Create `src/routes/+page.svelte` (redirect to /chat)
- [ ] Create `src/routes/chat/+page.svelte` (ChatPage, auto-create conversation)

### 1.9 Manual Test: Slice 1

- [ ] Start server: `npm run dev`
- [ ] Open http://localhost:3000
- [ ] WebSocket connects (check console)
- [ ] Conversation auto-created
- [ ] Type message and send
- [ ] See streaming response (text appears character by character)
- [ ] Response completes, input re-enables
- [ ] Send another message (context maintained)

---

## Slice 2: Multiple Conversations

**Goal**: Sidebar with chat list, create new, switch between

### 2.1 Server: SessionManagerMachine Updates

- [ ] Add `unregisterClient` action (client disconnect cleanup)
- [ ] Add `disposeConversation` action
  - [ ] Call `session.dispose()`
  - [ ] Notify clients of disposal
- [ ] Add `switchConversation` action
  - [ ] Add client to conversation's `clientIds`
  - [ ] Update client's `activeConversationId`
- [ ] Track client-to-conversation mapping

### 2.2 Server: WebSocket Updates

- [ ] Handle `CLIENT_DISCONNECTED` (from ws.on('close'))
- [ ] Handle `SWITCH_CONVERSATION` message
- [ ] Handle `DISPOSE_CONVERSATION` message

### 2.3 Client: Store Updates

- [ ] Add `switchConversation(id)` method
- [ ] Add `disposeConversation(id)` method
- [ ] Handle `CONVERSATION_DISPOSED` message
- [ ] Update `getConversationList()` helper

### 2.4 Client: Components

- [ ] Create `src/lib/client/components/Layout/Sidebar.svelte`
  - [ ] "New Chat" button
  - [ ] Conversation list (clickable)
  - [ ] Active conversation highlight
  - [ ] Bottom navigation links
- [ ] Update `AppShell.svelte` to include Sidebar
- [ ] Create `src/lib/client/components/Layout/Header.svelte`
  - [ ] App title
  - [ ] Mobile menu button (placeholder)

### 2.5 Manual Test: Slice 2

- [ ] Create new chat → Appears in sidebar
- [ ] Send message in "Chat A"
- [ ] Click "New Chat" → New conversation created
- [ ] Send message in "Chat B"
- [ ] Click "Chat A" in sidebar → Switches, history preserved
- [ ] Close browser tab
- [ ] Reopen → WebSocket reconnects
- [ ] Conversations still listed (server-side state)

---

## Slice 3: Agents

**Goal**: Select agent per conversation, agent affects behavior

### 3.1 Server: Agent Loading

- [ ] Create `src/lib/server/agents.ts`
  - [ ] `loadAgentSystemPrompt(agentName: string)` function
  - [ ] Read from `~/.pi/agent/agents/{agentName}/SYSTEM.md`
  - [ ] `listAgents()` function (return available agent names)

### 3.2 Server: SessionManagerMachine Updates

- [ ] Update `createConversation` to accept `agent` parameter
  - [ ] Use `systemPromptOverride` in `DefaultResourceLoader`
- [ ] Add `setAgent` action
  - [ ] Dispose old session
  - [ ] Create new session with agent's system prompt
  - [ ] Preserve conversation ID
  - [ ] Notify clients

### 3.3 Server: WebSocket Updates

- [ ] Handle `SET_AGENT` message
- [ ] Add `LIST_AGENTS` message type (optional, or use REST)

### 3.4 Client: Store Updates

- [ ] Add `setAgent(conversationId, agent)` method
- [ ] Track `agent` per conversation
- [ ] Handle agent change in conversation state

### 3.5 Client: Components

- [ ] Create `src/lib/client/components/Agents/AgentPicker.svelte`
  - [ ] Dropdown/select component
  - [ ] "None" option (default)
  - [ ] List available agents
  - [ ] Show currently selected agent
- [ ] Add AgentPicker to ChatPage header
- [ ] Show agent name in Sidebar conversation items
- [ ] Create `src/routes/agents/+page.svelte` (agent browser, optional)

### 3.6 Manual Test: Slice 3

- [ ] Open new chat
- [ ] Select agent from dropdown
- [ ] Send message → Response reflects agent's system prompt
- [ ] Switch to different agent → New session created
- [ ] Agent shown in sidebar
- [ ] Agent persisted across switches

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

- [ ] Add `loadHistory()` method
- [ ] Add `forkSession(sessionPath)` method
- [ ] Store `sessions[]` array
- [ ] Handle `HISTORY_LOADED` message

### 4.5 Client: Components

- [ ] Create `src/routes/history/+page.svelte`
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

- [ ] Create `src/lib/client/components/Chat/ThinkingBlock.svelte`
  - [ ] Collapsible container
  - [ ] "Thinking..." header
  - [ ] Streaming thinking text
  - [ ] Collapse/expand toggle
- [ ] Integrate into `Message.svelte`

### 5.3 Tool Call Display

- [ ] Create `src/lib/client/components/Chat/ToolCall.svelte`
  - [ ] Tool name and status icon
  - [ ] Spinner while running
  - [ ] Collapsible result
  - [ ] Error styling for failed tools
- [ ] Integrate into `Message.svelte`

### 5.4 Loading & Empty States

- [ ] Create `src/lib/client/components/Common/Spinner.svelte`
- [ ] Create `src/lib/client/components/Common/Skeleton.svelte`
- [ ] Add empty state to ChatPage (no conversation)
- [ ] Add empty state to HistoryPage (no sessions)
- [ ] Add loading state to HistoryPage

### 5.5 Error Handling

- [ ] Create `src/lib/client/components/Common/ErrorBanner.svelte`
- [ ] Handle WebSocket disconnect in UI
  - [ ] Show "Reconnecting..." banner
  - [ ] Retry indicator
- [ ] Handle SDK errors
  - [ ] Parse error message
  - [ ] Show user-friendly text
  - [ ] "Retry" button where applicable
- [ ] Add error boundary to layout

### 5.6 Settings Page

- [ ] Create `src/routes/settings/+page.svelte`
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
- [ ] Can create new conversations
- [ ] Can send messages and see streaming responses
- [ ] Can switch between multiple conversations
- [ ] Can select agents per conversation
- [ ] Can browse history
- [ ] Can fork old sessions to new chats

### UI/UX
- [ ] Works on desktop
- [ ] Works on mobile
- [ ] Dark mode works
- [ ] Light mode works
- [ ] All states have appropriate feedback
- [ ] Errors are user-friendly

### Technical
- [ ] WebSocket reconnects automatically
- [ ] Sessions are cleaned up on disconnect
- [ ] No console errors in normal operation
- [ ] TypeScript compiles without errors

---

## Quick Reference: File Creation Order

```
Slice 1:
├── src/lib/shared/types/events.ts
├── src/lib/shared/types/sdk.ts
├── src/lib/shared/types/conversation.ts
├── src/lib/server/machines/sessionManagerMachine.ts
├── src/lib/server/websocket.ts
├── src/hooks.server.ts
├── src/app.d.ts
├── src/lib/client/stores/websocketStore.ts
├── src/lib/client/components/Layout/AppShell.svelte
├── src/lib/client/components/Chat/ChatPage.svelte
├── src/lib/client/components/Chat/MessageList.svelte
├── src/lib/client/components/Chat/Message.svelte
├── src/lib/client/components/Chat/ChatInput.svelte
├── src/routes/+layout.svelte
├── src/routes/+page.svelte
└── src/routes/chat/+page.svelte

Slice 2:
├── src/lib/client/components/Layout/Sidebar.svelte
└── src/lib/client/components/Layout/Header.svelte

Slice 3:
├── src/lib/server/agents.ts
├── src/lib/client/components/Agents/AgentPicker.svelte
└── src/routes/agents/+page.svelte

Slice 4:
├── src/lib/server/machines/historyMachine.ts
├── src/routes/api/history/+server.ts
├── src/routes/history/+page.svelte
└── src/routes/history/[id]/+page.svelte

Slice 5:
├── src/lib/client/machines/appMachine.ts
├── src/lib/client/components/Layout/MobileDrawer.svelte
├── src/lib/client/components/Layout/StatusBar.svelte
├── src/lib/client/components/Chat/ThinkingBlock.svelte
├── src/lib/client/components/Chat/ToolCall.svelte
├── src/lib/client/components/Common/Spinner.svelte
├── src/lib/client/components/Common/Skeleton.svelte
├── src/lib/client/components/Common/ErrorBanner.svelte
└── src/routes/settings/+page.svelte
```

---

**End of Completion Checklist**

*Good luck with the implementation! 🚀*
