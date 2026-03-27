# Pi Web Manager - Final Intent & Decision Record

---

## Executive Summary

**Project**: A web-based chat interface for Pi CLI, built on Pi SDK, with client-server XState architecture.

**Goal**: Create a ChatGPT-like experience where users simply chat - without seeing any technical concepts like "instances", "sessions", or processes. Under the hood, multiple Pi SDK sessions power each conversation.

---

## 1. Vision & Purpose

### The Problem
- Pi is a powerful CLI tool but lacks a modern GUI
- Users want ChatGPT/Claude Code-style experience
- Multiple concurrent conversations needed

### The Solution
- Web app built on **Pi SDK** (not CLI, not extension)
- **Implicit sessions** - users just chat, no "instance" management
- **Two-layer XState** - client for UI, server for SDK management

---

## 2. Key Decisions & Reasoning

### Decision 1: Option C - Pi SDK (Not CLI, Not Extension)

| Option | Approach | Rejected Because |
|--------|----------|------------------|
| **Option A** | Share extension code | Two sources of truth, maintenance nightmare |
| **Option B** | Delete extension | Terminal users lose features |
| **Option C** | Use SDK directly | Cleanest, production-proven (OpenClaw) |

**Reasoning**: OpenClaw (formerly ClawDBot) proves SDK approach works at scale. We saw Pi packages still work via SDK's resource loader, making this the cleanest path.

---

### Decision 2: Implicit Sessions (Not "Instances")

| Before | After |
|---------|-------|
| User sees "Instances" | User sees "Chats" |
| Create instance form | Just click "+ New Chat" |
| Switch instance | Click conversation in sidebar |
| Technical concept exposed | Natural chat experience |

**Reasoning**: 
- User research showed technical terms create friction
- ChatGPT/Claude don't expose "sessions" to users
- Same functionality, better UX

---

### Decision 3: Two-Layer XState Architecture

```
┌─────────────────────────────────────┐
│        CLIENT (Svelte)              │
│   XState Machines:                   │
│   - AppMachine                    │
│   - NavigationMachine             │
│   - SidebarMachine               │
│   - AgentPickerMachine           │
│   - LibraryMachine              │
└───────┬─────────────────────────────┘
        │ WebSocket
        ▼
┌─────────────────────────────────────┐
│        SERVER (Node.js)             │
│   XState Machines:                   │
│   - SessionManagerMachine          │
│   - ConversationMachine           │
│   - EventStreamMachine           │
│   - ToolExecutionMachine          │
│   - AgentActivationMachine        │
│   - LibraryScanMachine           │
└───────┬─────────────────────────────┘
        │ Pi SDK
        ▼
┌─────────────────────────────────────┐
│         Pi SDK (@mariozechner/)     │
└─────────────────────────────────────┘
```

**Reasoning**: 
- **Single layer would mix concerns**: UI state + SDK logic together
- **XState best practice**: Each actor/concern gets its own machine
- Client machines handle: "Which page is open?", "Is sidebar showing?"
- Server machines handle: "Create SDK session", "Handle events"
- Clear separation enables independent understanding and testing

---

### Decision 4: WebSocket Communication

| Approach | Pros | Cons |
|----------|------|------|
| **REST only** | Simple | No real-time streaming |
| **WebSocket** | Bidirectional, streaming | More complex |
| **Both** | Best of both | Extra setup |

**Reasoning**: 
- SDK events stream in real-time (text deltas, thinking, tool calls)
- REST insufficient for streaming
- WebSocket chosen for bidirectional, low-latency communication

---

### Decision 5: Page-Based Navigation (No Modals)

| Before | After |
|---------|-------|
| Right config panel | Settings in dedicated page |
| Modal popups | Full page navigation |
| Split views | One context per page |

**Reasoning**:
- Modal fatigue - users prefer focused views
- Mobile-friendly - pages work better on small screens
- Cleaner UX - no overlapping UI elements

---

### Decision 6: Floating Hamburger (Mobile)

| Option | Approach | Chosen |
|--------|----------|--------|
| **A** | Bottom tab bar | |
| **B** | Floating hamburger + drawer | ✅ |
| **C** | Contextual bottom sheet | |

**Reasoning**:
- Bottom tabs crowded with 5+ items
- Hamburger familiar (most apps use it)
- Drawer can contain nested items easily

---

### Decision 7: Monorepo Structure

```
pi-web-manager/
├── src/client/          # Frontend
├── src/server/          # Backend
└── src/shared/          # Shared types
```

**Reasoning**:
- Single package.json for simplicity
- Shared types ensure client/server speak same language
- Clear separation without extra repo complexity

---

## 3. Architecture Details

### Client Machines (Frontend)

| Machine | Responsibility |
|---------|----------------|
| **AppMachine** | Root orchestrator, theme, global state |
| **NavigationMachine** | Which page is active |
| **SidebarMachine** | Chats list, history, active chat |
| **AgentPickerMachine** | Agent selection UI |
| **LibraryMachine** | Library browser UI |

### Server Machines (Backend)

| Machine | Responsibility |
|---------|----------------|
| **SessionManagerMachine** | Create/dispose all sessions |
| **ConversationMachine** | Per-conversation SDK session |
| **EventStreamMachine** | Process SDK event streaming |
| **ToolExecutionMachine** | Track tool calls |
| **AgentActivationMachine** | Activate agents for session |
| **LibraryScanMachine** | Scan library resources |

---

## 4. How It Works

### User Flow

1. User opens app → sees "Chats" in sidebar
2. Clicks "+ New Chat" → empty chat opens
3. Types message → WebSocket sends to server
4. Server creates SDK session → sends to Pi
5. Pi processes → events stream back
6. Server forwards → client displays in real-time

### Technical Flow

```
User types message
        │
        ▼
Client XState → WebSocket
        │
        ▼
Server XState (ConversationMachine)
        │
        ▼
Pi SDK (createAgentSession → session.prompt)
        │
        ▼
SDK events → EventStreamMachine → WebSocket
        │
        ▼
Client displays streaming response
```

---

## 5. What We Reuse From Pi

| Component | How It Works |
|-----------|--------------|
| **Agent definitions** | Loaded via SDK's DefaultResourceLoader from `~/.pi/agent/agents/` |
| **Library resources** | Scanned via SDK from `~/.pi/agent/library/` |
| **Pi skills** | Available via SDK's resource loader |
| **Auth** | SDK reads `~/.pi/agent/auth.json` |
| **Sessions** | SDK's SessionManager or custom file storage |

---

## 6. What We Build New

| Component | Purpose |
|-----------|----------|
| **Client XState machines** | UI state management |
| **Server XState machines** | SDK session orchestration |
| **WebSocket bridge** | Real-time communication |
| **Svelte UI components** | Chat interface |
| **Page routes** | Navigation |

---

## 7. Phases

| Phase | Focus |
|-------|-------|
| **1** | Server core - SessionManager, Conversation, EventStream machines |
| **2** | Client core - App, Navigation, WebSocket connection |
| **3** | Chat UI - Messages, Input, Sidebar |
| **4** | Features - Agents, Library, History |
| **5** | Polish - Styling, Mobile, Settings |

---

## 8. Success Criteria

- [ ] Users can chat without knowing about "instances"
- [ ] Multiple conversations work seamlessly
- [ ] Real-time streaming (thinking, text, tools)
- [ ] Agent selection per conversation
- [ ] Library access via skills/prompts
- [ ] Past conversation history
- [ ] Mobile-friendly
- [ ] Clean, ChatGPT-like UI

---

## 9. References

- **OpenClaw**: Proof that SDK approach works (uses same pattern)
- **Pi SDK Documentation**: `@mariozechner/pi-coding-agent`
- **XState v5**: Actor model for state management

---

## 10. Summary

This project transforms Pi from a CLI tool into a modern chat application while:
- Keeping Pi as the core engine (via SDK)
- Hiding all technical complexity from users
- Using XState for clear, visualizable logic
- Maintaining separation between client (UI) and server (SDK)

**The result**: A ChatGPT-like app that feels simple but is powered by the full capability of Pi.

---

**Created**: 2026-03-27
**Version**: 1.0