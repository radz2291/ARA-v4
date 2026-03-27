# Pi Web Manager - Specification Complete

---

## Status: ✅ READY FOR IMPLEMENTATION

All specifications have been finalized and approved.

---

## Final Documents

| Document | Purpose | Status |
|----------|---------|--------|
| `final-intent.md` | Decisions & reasoning | ✅ Final |
| `spec-lvl-1-final.md` | Vision & UX specification | ✅ Final |
| `spec-lvl-2-final.md` | Technical specification | ✅ Final |
| `completion-checklist.md` | Implementation tracking | ✅ Ready |

---

## Key Decisions Summary

1. **Option C (Pi SDK)** - Build on `@mariozechner/pi-coding-agent` directly
2. **Implicit Sessions** - Users see "Chats", not "Instances"
3. **Two-Layer XState** - Client (UI) + Server (SDK) machines
4. **WebSocket Communication** - Real-time streaming between layers
5. **Server-Only SDK Access** - Client never connects to SDK directly
6. **ChatGPT/Claude UX** - Familiar, zero-friction experience
7. **Page-Based Navigation** - No modals, clean pages
8. **Mobile-First** - Floating hamburger + drawer

---

## Architecture (Final)

```
Client (Svelte)              Server (Node.js)              Pi SDK
┌────────────────┐          ┌────────────────┐          ┌────────────────┐
│                │          │                │          │                │
│  AppMachine    │          │ SessionManager │          │                │
│  NavMachine    │◄── WS ──►│ Conversation   │◄── SDK ─►│ createAgent    │
│  SidebarMachine│          │ EventStream    │          │ Session        │
│  AgentPicker   │          │ AgentActivation│          │                │
│                │          │                │          │                │
└────────────────┘          └────────────────┘          └────────────────┘

     UI only                  SDK orchestration           Agent runtime
     (no SDK access)          (single SDK contact point)  (source of truth)
```

---

## Implementation Phases

| Phase | Focus | Priority |
|-------|-------|----------|
| **1** | Server core - SessionManager, Conversation, EventStream machines | High |
| **2** | Client core - App, Navigation, WebSocket connection | High |
| **3** | Chat UI - Messages, Input, Sidebar | High |
| **4** | Features - Agents, Library, History | Medium |
| **5** | Polish - Styling, Mobile, Settings | Medium |

---

## Next Step

Begin **Phase 1**: Server Core Implementation

```
src/server/
├── lib/machines/
│   ├── sessionManagerMachine.ts
│   ├── conversationMachine.ts
│   └── eventStreamMachine.ts
├── index.ts
└── websocket.ts
```

---

## Reference

- **OpenClaw**: Production proof that SDK approach works
- **Pi SDK Docs**: `@mariozechner/pi-coding-agent` README + `/docs`
- **XState v5**: Actor model documentation

---

**Specification Phase: COMPLETE**
**Implementation Phase: READY TO BEGIN**

---

*Created: 2026-03-27*
