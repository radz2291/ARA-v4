# Pi Web Manager - Completion Checklist

---

## Project Overview

**Name**: Pi Web Manager (ARA v4)
**Purpose**: Web-based ChatGPT-style interface for Pi
**Stack**: Svelte + SvelteKit, XState v5, TailwindCSS, Node.js + WebSocket, Pi SDK
**Core Philosophy**: ChatGPT UX, two-layer XState, server-only SDK access

---

## Phase 1: Server Core (SDK Orchestration)

### 1.1 Project Setup
- [x] Initialize Node.js project with TypeScript
- [x] Install dependencies (`@mariozechner/pi-coding-agent`, `xstate`, `express`, `ws`)
- [x] Set up folder structure (server/, shared/)
- [x] Configure TypeScript

### 1.2 Shared Types
- [x] Create `shared/types/events.ts` - ClientMessage, ServerMessage types

### 1.3 SessionManagerMachine
- [x] Create `server/lib/machines/sessionManagerMachine.ts`
- [x] Implement CREATE_CONVERSATION action (spawn SDK session)
- [x] Implement DISPOSE_CONVERSATION action (stop session, cleanup)
- [x] Implement SEND_MESSAGE forwarding to SDK session
- [x] Implement ABORT forwarding
- [x] Implement SET_AGENT forwarding
- [x] Implement max conversations guard (20)
- [x] Track client WebSocket connections per conversation

### 1.4 ConversationMachine
- [x] Integrated into SessionManagerMachine (simpler approach)
- [x] Implement CONNECT state (call `createAgentSession()`)
- [x] Store SDK session reference
- [x] Implement SEND_MESSAGE action (`session.prompt()`)
- [x] Implement ABORT action (`session.abort()`)
- [x] Subscribe to SDK events and forward to clients

### 1.5 WebSocket Handler
- [x] Create `server/websocket.ts`
- [x] Handle WebSocket connections
- [x] Route client messages to SessionManagerMachine
- [x] Forward server events to connected clients
- [x] Handle client disconnect cleanup

### 1.6 Server Entry Point
- [x] Create `server/index.ts`
- [x] Set up Express server
- [x] Set up WebSocket server
- [x] Start SessionManagerMachine actor
- [x] Wire WebSocket handler to SessionManager

---

## Phase 2: Client Core (UI State + WebSocket)

### 2.1 Project Setup
- [x] Initialize SvelteKit project
- [x] Install dependencies (xstate, tailwindcss)
- [x] Set up folder structure (client/, shared/)
- [x] Configure TailwindCSS

### 2.2 WebSocket Store
- [x] Create `client/lib/stores/websocketStore.ts`
- [x] Implement WebSocket connection with auto-reconnect
- [x] Handle incoming ServerMessage types
- [x] Implement send() helper
- [x] Implement createConversation()
- [x] Implement sendMessage()
- [x] Implement switchConversation()
- [x] Implement abort()
- [ ] Implement setAgent()
- [x] Store conversations list
- [x] Store messages per conversation
- [x] Track active conversation ID

### 2.3 AppMachine
- [ ] Skipped - using direct Svelte stores (simpler)

### 2.4 Responsive Layout
- [ ] Basic responsiveness via flexbox
- [ ] Mobile drawer - NOT DONE

---

## Phase 3: Chat UI

### 3.1 Sidebar
- [x] Create `client/components/Layout/Sidebar.svelte`
- [x] Display "Chats" section (active conversations)
- [x] New Chat button
- [x] Click to switch conversation
- [x] Highlight active conversation

### 3.2 Mobile Drawer
- [ ] NOT DONE

### 3.3 Chat Page
- [x] Create `client/routes/chat/+page.svelte`
- [ ] Dynamic route `chat/[id]/+page.svelte` - NOT DONE
- [x] Display active conversation
- [x] Handle no conversation state

### 3.4 Message List
- [x] Auto-scroll to bottom
- [x] Display user messages
- [x] Display assistant messages
- [x] Display streaming message (via currentText)

### 3.5 Message Component
- [x] Create `client/components/Chat/Message.svelte`
- [x] User message styling
- [x] Assistant message styling
- [ ] Markdown rendering - basic
- [ ] Code block syntax highlighting - NOT DONE
- [ ] Copy button for code blocks - NOT DONE

### 3.6 Thinking Block
- [ ] Thinking displayed inline, not as collapsible block

### 3.7 Tool Call Display
- [ ] NOT DONE - tool events not displayed

### 3.8 Chat Input
- [x] Create `client/components/Chat/ChatInput.svelte`
- [x] Textarea for message input
- [x] Send button
- [x] Enter to send, Shift+Enter for new line
- [x] Disable while streaming

### 3.9 Typing Indicator
- [ ] NOT DONE

---

## Phase 4: Features

### 4.1 Agent Activation
- [x] Integrated in SessionManagerMachine

### 4.2 Agent Picker UI
- [ ] NOT DONE

### 4.3 Library Scanner
- [x] Integrated in SessionManagerMachine (scan on startup)

### 4.4 Library Browser UI
- [x] Page exists - basic display

### 4.5 History
- [x] WebSocket endpoint in SessionManagerMachine
- [x] Scans `~/.pi/agent/sessions/`

### 4.6 History UI
- [x] Page exists - basic display

---

## Phase 5: Polish

### 5.1 Styling
- [x] TailwindCSS theme configuration
- [x] Dark mode support
- [x] Basic spacing and typography

### 5.2 Mobile Polish
- [ ] NOT DONE - mobile drawer

### 5.3 Settings Page
- [x] Page exists - basic structure

### 5.4 Auto-title Conversations
- [x] Done in SessionManagerMachine (first message becomes title)

### 5.5 Status Bar
- [ ] NOT DONE

---

## Phase 6: Testing & Testing & Documentation

### 6.1 Testing
- [ ] NOT TESTED YET

### 6.2 Documentation
- [ ] README.md - NOT DONE

---

## Remaining Tasks (Priority Order)

### High Priority
1. [ ] Test the application end-to-end
2. [ ] Fix WebSocket URL in client (fixed)

### Medium Priority
3. [x] Add mobile drawer
4. [x] Add prompts section to library page
5. [x] Enhance history page with clickable items, date formatting
6. [x] Enhance agents page with selection UI
7. [x] Enhance settings page with theme toggle

### Low Priority
8. [ ] Add markdown rendering with syntax highlighting
9. [ ] Add tool call display
10. [ ] Add thinking block component
11. [ ] Add agent picker dropdown in chat
12. [ ] Add typing indicator
13. [ ] Add status bar
14. [ ] Add README.md

---

## Notes

- **Server-only SDK access**: Client never touches Pi SDK directly
- **WebSocket**: All communication between client and server
- **Implicit sessions**: Users see "Chats", not "Instances"
- **Reuse Pi's auth**: `~/.pi/agent/auth.json`
- **Reuse Pi's sessions**: `~/.pi/agent/sessions/`

---

**Last Updated**: 2026-03-28
**Version**: Initial implementation complete, testing pending