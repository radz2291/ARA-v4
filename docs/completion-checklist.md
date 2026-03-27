# Pi Web Manager - Completion Checklist

---

## Project Overview

**Name**: Pi Web Manager
**Purpose**: Web-based ChatGPT-style interface for Pi
**Stack**: Svelte + SvelteKit, XState v5, TailwindCSS, Node.js + WebSocket, Pi SDK
**Core Philosophy**: ChatGPT UX, two-layer XState, server-only SDK access

---

## Phase 1: Server Core (SDK Orchestration)

### 1.1 Project Setup
- [ ] Initialize Node.js project with TypeScript
- [ ] Install dependencies (`@mariozechner/pi-coding-agent`, `xstate`, `express`, `ws`)
- [ ] Set up folder structure (server/, shared/)
- [ ] Configure TypeScript

### 1.2 Shared Types
- [ ] Create `shared/types/events.ts` - ClientMessage, ServerMessage types
- [ ] Create `shared/types/conversation.ts` - Conversation types
- [ ] Create `shared/types/agent.ts` - Agent types
- [ ] Create `shared/types/library.ts` - Library types

### 1.3 SessionManagerMachine
- [ ] Create `server/lib/machines/sessionManagerMachine.ts`
- [ ] Implement CREATE_CONVERSATION action (spawn ConversationMachine)
- [ ] Implement DISPOSE_CONVERSATION action (stop actor, cleanup)
- [ ] Implement SEND_MESSAGE forwarding to ConversationMachine
- [ ] Implement ABORT forwarding
- [ ] Implement SET_AGENT forwarding
- [ ] Implement max conversations guard
- [ ] Track client WebSocket connections per conversation

### 1.4 ConversationMachine
- [ ] Create `server/lib/machines/conversationMachine.ts`
- [ ] Implement CONNECT state (call `createAgentSession()`)
- [ ] Store SDK session reference
- [ ] Implement SEND_MESSAGE action (`session.prompt()`)
- [ ] Implement ABORT action (`session.abort()`)
- [ ] Subscribe to SDK events and forward to parent
- [ ] Handle state transitions: disconnected → connecting → connected → streaming

### 1.5 WebSocket Handler
- [ ] Create `server/websocket.ts`
- [ ] Handle WebSocket connections
- [ ] Route client messages to SessionManagerMachine
- [ ] Forward server events to connected clients
- [ ] Handle client disconnect cleanup

### 1.6 Server Entry Point
- [ ] Create `server/index.ts`
- [ ] Set up Express server
- [ ] Set up WebSocket server
- [ ] Start SessionManagerMachine actor
- [ ] Wire WebSocket handler to SessionManager

---

## Phase 2: Client Core (UI State + WebSocket)

### 2.1 Project Setup
- [ ] Initialize SvelteKit project
- [ ] Install dependencies (xstate, tailwindcss)
- [ ] Set up folder structure (client/, shared/ symlinked)
- [ ] Configure TailwindCSS

### 2.2 WebSocket Store
- [ ] Create `client/lib/stores/websocketStore.ts`
- [ ] Implement WebSocket connection with auto-reconnect
- [ ] Handle incoming ServerMessage types
- [ ] Implement send() helper
- [ ] Implement createConversation()
- [ ] Implement sendMessage()
- [ ] Implement switchConversation()
- [ ] Implement abort()
- [ ] Implement setAgent()
- [ ] Store conversations list
- [ ] Store messages per conversation
- [ ] Track active conversation ID

### 2.3 AppMachine
- [ ] Create `client/lib/machines/appMachine.ts`
- [ ] Initialize state (theme, settings)
- [ ] Handle theme switching
- [ ] Handle global errors

### 2.4 Responsive Layout
- [ ] Create `client/components/Layout/ResponsiveWrapper.svelte`
- [ ] Detect screen size (768px breakpoint)
- [ ] Create `client/components/Layout/DesktopLayout.svelte`
- [ ] Create `client/components/Layout/MobileLayout.svelte`
- [ ] Create `client/components/Layout/Header.svelte`

---

## Phase 3: Chat UI

### 3.1 Sidebar
- [ ] Create `client/components/Layout/Sidebar.svelte`
- [ ] Display "Chats" section (active conversations)
- [ ] Display "History" section (past conversations)
- [ ] New Chat button
- [ ] Click to switch conversation
- [ ] Highlight active conversation

### 3.2 Mobile Drawer
- [ ] Create `client/components/Layout/MobileDrawer.svelte`
- [ ] Slide-out from left
- [ ] Same content as sidebar
- [ ] Close button
- [ ] Backdrop click to close

### 3.3 Chat Page
- [ ] Create `client/routes/chat/+page.svelte`
- [ ] Create `client/routes/chat/[id]/+page.svelte`
- [ ] Display active conversation
- [ ] Handle no conversation state

### 3.4 Message List
- [ ] Create `client/components/Chat/MessageList.svelte`
- [ ] Scrollable message container
- [ ] Auto-scroll to bottom on new message
- [ ] Display user messages
- [ ] Display assistant messages
- [ ] Display streaming message

### 3.5 Message Component
- [ ] Create `client/components/Chat/Message.svelte`
- [ ] User message styling
- [ ] Assistant message styling
- [ ] Markdown rendering
- [ ] Code block syntax highlighting
- [ ] Copy button for code blocks

### 3.6 Thinking Block
- [ ] Create `client/components/Chat/ThinkingBlock.svelte`
- [ ] Collapsible thinking display
- [ ] Streaming thinking text
- [ ] Collapse/expand toggle

### 3.7 Tool Call Display
- [ ] Create `client/components/Chat/ToolCall.svelte`
- [ ] Show tool name and status
- [ ] Show partial output during execution
- [ ] Show final result
- [ ] Error state styling

### 3.8 Chat Input
- [ ] Create `client/components/Chat/ChatInput.svelte`
- [ ] Textarea for message input
- [ ] Send button
- [ ] Enter to send, Shift+Enter for new line
- [ ] Disable while streaming
- [ ] Image paste support (optional)

### 3.9 Typing Indicator
- [ ] Create `client/components/Chat/TypingIndicator.svelte`
- [ ] Animated dots during streaming

---

## Phase 4: Features

### 4.1 Agent Activation
- [ ] Create `server/lib/machines/agentActivationMachine.ts`
- [ ] Load agent definitions from `~/.pi/agent/agents/`
- [ ] Inject agent system prompt into SDK session
- [ ] Track active agent per conversation

### 4.2 Agent Picker UI
- [ ] Create `client/components/Agents/AgentPicker.svelte`
- [ ] Dropdown to select agent
- [ ] Display agent name and description
- [ ] "None" option
- [ ] Call wsStore.setAgent() on selection

### 4.3 Library Scanner
- [ ] Create `server/lib/machines/libraryScanMachine.ts`
- [ ] Scan `~/.pi/agent/library/skills/`
- [ ] Scan `~/.pi/agent/library/protocols/`
- [ ] Scan `~/.pi/agent/library/knowledge/`
- [ ] Parse frontmatter
- [ ] Expose via WebSocket

### 4.4 Library Browser UI
- [ ] Create `client/routes/library/+page.svelte`
- [ ] Display skills, protocols, knowledge sections
- [ ] Search/filter
- [ ] Click to view details

### 4.5 History
- [ ] Create `server/routes/history.ts` (or WebSocket endpoint)
- [ ] List past session files from `~/.pi/agent/sessions/`
- [ ] Return session metadata

### 4.6 History UI
- [ ] Create `client/routes/history/+page.svelte`
- [ ] List past conversations
- [ ] Click to view (read-only)
- [ ] Create `client/routes/history/[id]/+page.svelte`
- [ ] Display past conversation messages
- [ ] "Continue" button to create new chat from history

---

## Phase 5: Polish

### 5.1 Styling
- [ ] TailwindCSS theme configuration
- [ ] Dark mode support
- [ ] Consistent spacing and typography
- [ ] Loading states (spinners, skeletons)
- [ ] Error states (user-friendly messages)
- [ ] Empty states (no chats, no history)

### 5.2 Mobile Polish
- [ ] Touch-friendly tap targets (≥44px)
- [ ] Safe area insets (notch support)
- [ ] Smooth scroll behavior
- [ ] Keyboard handling on mobile
- [ ] Drawer animation

### 5.3 Settings Page
- [ ] Create `client/routes/settings/+page.svelte`
- [ ] Theme selection (dark/light)
- [ ] Default model selection
- [ ] Default thinking level
- [ ] About section

### 5.4 Auto-title Conversations
- [ ] Generate title from first user message
- [ ] Update conversation title in sidebar
- [ ] Persist title in session metadata

### 5.5 Status Bar
- [ ] Display active agent
- [ ] Display token count
- [ ] Display cost estimate
- [ ] Display working directory

---

## Phase 6: Testing & Documentation

### 6.1 Testing
- [ ] Unit tests for SessionManagerMachine
- [ ] Unit tests for ConversationMachine
- [ ] Unit tests for WebSocket store
- [ ] Integration tests for WebSocket communication
- [ ] Manual testing: create/switch/dispose conversations
- [ ] Manual testing: streaming (thinking, text, tools)
- [ ] Manual testing: agent activation
- [ ] Manual testing: mobile responsiveness

### 6.2 Documentation
- [ ] README.md - project overview and setup
- [ ] Architecture diagram
- [ ] API documentation (WebSocket events)
- [ ] Development guide

---

## Completion Criteria

| Phase | Criteria |
|-------|----------|
| **Phase 1** | Server runs, SDK sessions created via WebSocket |
| **Phase 2** | Client connects to WebSocket, state synced |
| **Phase 3** | Chat UI works, messages display, input works |
| **Phase 4** | Agents selectable, library browsable, history viewable |
| **Phase 5** | Polished UI, mobile-friendly, settings work |
| **Phase 6** | Tested, documented, production-ready |

---

## Notes

- **Server-only SDK access**: Client never touches Pi SDK directly
- **Two-layer XState**: Client machines for UI, server machines for SDK
- **WebSocket**: All communication between client and server
- **Implicit sessions**: Users see "Chats", not "Instances"
- **Reuse Pi's auth**: `~/.pi/agent/auth.json`
- **Reuse Pi's sessions**: `~/.pi/agent/sessions/`

---

**Last Updated**: 2026-03-27
