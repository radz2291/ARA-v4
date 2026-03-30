# Pi Web Manager - Specification Overview

**Version**: 2.0 (Revised)  
**Status**: Ready for Level 2 Detailing  
**Date**: 2026-03-28

---

## What Changed from v1.0

| Aspect | v1.0 (Original) | v2.0 (Revised) |
|--------|-----------------|----------------|
| Server machines | 6 machines | 3 machines |
| Event handling | Custom `EventStreamMachine` | Direct SDK forwarding |
| Tool tracking | Custom `ToolExecutionMachine` | SDK events only |
| Agent activation | Unclear | `systemPromptOverride` in loader |
| Architecture | Express + WS + SvelteKit | SvelteKit only |
| Auth | Not addressed | Localhost binding |

---

## Documents

| Document | Status | Description |
|----------|--------|-------------|
| `spec-lvl-1.md` | ✅ Complete | Vision, architecture, UX, ownership model |
| `spec-lvl-2.md` | ✅ Complete | Technical implementation, TypeScript, machines |
| `completion-checklist.md` | ✅ Complete | Implementation checklist (vertical slice approach) |

---

## Implementation Approach

**Vertical Slice** = Working increment, end-to-end

| Slice | Goal | Status |
|-------|------|--------|
| **1** | Basic Chat - One conversation, streaming | ⬜ Not started |
| **2** | Multi-Chat - Sidebar, switch conversations | ⬜ Not started |
| **3** | Agents - Select agent per chat | ⬜ Not started |
| **4** | History - Browse and fork old sessions | ⬜ Not started |
| **5** | Polish - Mobile, errors, settings | ⬜ Not started |

---

## Architecture Summary

```
┌─────────────────────────────────────────────────┐
│              BROWSER CLIENT                      │
│   XState: AppMachine, ChatMachine, Sidebar      │
│   WebSocket Store for server communication      │
└─────────────────────┬───────────────────────────┘
                      │ WebSocket
                      ▼
┌─────────────────────────────────────────────────┐
│              SVELTEKIT SERVER                    │
│                                                  │
│   XState Orchestration:                         │
│   ├── SessionManagerMachine (core)              │
│   ├── ConnectionMachine (WS health)             │
│   └── HistoryMachine (browsing)                 │
│                                                  │
│   Pi SDK (owns execution):                      │
│   └── AgentSession per conversation             │
└─────────────────────┬───────────────────────────┘
                      │ LLM API
                      ▼
              Anthropic / OpenAI
```

---

## Ownership Principle

| Layer | Technology | Owns |
|-------|------------|------|
| **Orchestration** | XState | Lifecycle, routing, coordination |
| **Execution** | Pi SDK | Streaming, tools, persistence |
| **UI** | Svelte | Rendering, forms, layout |

**Rule**: If SDK provides it, don't recreate it in XState.

---

## Key Insight

> XState coordinates WHAT happens.  
> SDK handles HOW it happens.

---

## Next Steps

1. Create `spec-lvl-2.md` with detailed implementation
2. Define exact TypeScript interfaces for all events
3. Detail each XState machine with states/transitions
4. Plan Svelte component hierarchy

---

*Created: 2026-03-28*
