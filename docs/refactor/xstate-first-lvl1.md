# Refactor: XState-First Architecture

**Date**: 2026-03-31  
**Status**: Proposed  
**Scope**: Client-side state management  
**Affects**: All client machines, stores, and components  

---

## Problem

XState machines exist but are not the orchestrator. The real state lives in `websocketStore.ts` — a 460-line monolith that owns connection state, conversation list, message parsing, streaming, agents, and all send methods.

The machines run but nothing important reads from them. Looking at a machine tells you nothing about how the app behaves.

**Principle: You own XState, code owns implementation. Reading the machine = understanding the system.**

---

## Current State

```
websocketStore.ts (460 lines)     ← THE orchestrator (wrong)
  ├── connected, connecting, error
  ├── conversations[], activeConversationId
  ├── agents[], sessions[]
  ├── handleMessage() — 200 lines of SDK event parsing
  ├── handleSdkEvent() — message_start, message_update, tool_*, agent_end
  ├── send(), createConversation(), sendMessage(), abort()
  ├── switchConversation(), disposeConversation(), setAgent()
  └── listAgents(), loadHistory(), forkSession()

appMachine.ts (130 lines)         ← Barely used
  ├── theme, sidebarOpen, initialized
  └── Only appStore.start/stop called from AppShell

chatMachine.ts (110 lines)        ← Barely used
  ├── inputText, conversationId, isStreaming
  └── Only streamingStart/End called from ChatPage

sidebarMachine.ts (111 lines)     ← Not used at all
  ├── selectedConversationId, expanded, activeSection
  └── No component imports it

appStore.ts (195 lines)           ← Wrapper around unused machines
  ├── Creates actors, provides send methods
  └── 90% of exports never imported

utils.ts (6 lines)                ← Never imported
```

## Target State

```
transportStore.ts (~80 lines)     ← Dumb transport: connect/send/receive raw JSON
  ├── WebSocket lifecycle only
  ├── Emits raw ServerMessage to subscribers
  └── No state, no parsing, no business logic

chatMachine.ts                    ← Owns ALL chat state
  ├── conversations[], activeConversationId
  ├── agents[], sessions[]
  ├── Connected to transport: receives SERVER_MESSAGE events
  └── All mutations are machine actions

appMachine.ts                     ← Owns ALL app shell state
  ├── theme, sidebarOpen
  ├── initialized
  └── Mobile drawer state

sidebarMachine.ts                 ← DELETED (merged into appMachine)
```

---

## Requirements

### REQ-1: Machine as single source of truth
Every piece of client state lives in exactly one machine. No duplicated state. No parallel state in stores.

### REQ-2: Machine as readable spec
A developer can read the machine definition and understand the complete behavior of that domain — states, transitions, guards, actions — without reading implementation code.

### REQ-3: Stores are thin projections
Svelte stores (`writable`/`derived`) only exist to bridge XState snapshots to Svelte reactivity. They contain zero business logic.

### REQ-4: Transport is dumb
`transportStore` handles WebSocket connect/disconnect/reconnect and raw message passing. It knows nothing about conversations, agents, or messages.

### REQ-5: No behavior change
This refactor must not change any user-visible behavior. Same UI, same flows, same data. Only internal architecture changes.

### REQ-6: Dead code removed
`sidebarMachine`, `appStore.ts` wrapper, `utils.ts`, and unused imports are deleted.

---

## Migration Strategy

1. Create `transportStore.ts` — extract raw WebSocket lifecycle from `websocketStore.ts`
2. Rewrite `chatMachine.ts` — absorb all state from `websocketStore`
3. Rewrite `appMachine.ts` — absorb sidebar state
4. Create thin projection stores from machine snapshots
5. Update all components to import from projections
6. Delete `websocketStore.ts`, `sidebarMachine.ts`, `appStore.ts`, `utils.ts`
7. Verify zero behavior change

---

## Files Changed

| File | Action |
|------|--------|
| `src/lib/client/stores/transportStore.ts` | **CREATE** — dumb WebSocket transport |
| `src/lib/client/machines/chatMachine.ts` | **REWRITE** — all chat state + SDK event handling |
| `src/lib/client/machines/appMachine.ts` | **REWRITE** — absorb sidebar state |
| `src/lib/client/machines/chatStore.ts` | **CREATE** — thin projection of chatMachine |
| `src/lib/client/machines/appStore.ts` | **CREATE** — thin projection of appMachine |
| `src/lib/client/machines/sidebarMachine.ts` | **DELETE** |
| `src/lib/client/stores/websocketStore.ts` | **DELETE** |
| `src/lib/client/stores/appStore.ts` | **DELETE** |
| `src/lib/client/utils.ts` | **DELETE** |
| `src/lib/client/machines/index.ts` | **UPDATE** |
| All component files | **UPDATE** imports |
