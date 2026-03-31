/**
 * Sidebar Machine
 * 
 * Client-side machine that owns sidebar state:
 * - Selected conversation ID
 * - Expanded/collapsed state (for mobile)
 * - Active section (chats, history, agents, etc.)
 */

import { setup, assign } from 'xstate';

// ============================================================
// TYPES
// ============================================================

export type SidebarSection = 'chats' | 'history' | 'agents' | 'library' | 'settings';

export interface SidebarContext {
  selectedConversationId: string | null;
  expanded: boolean; // For mobile drawer
  activeSection: SidebarSection;
}

export type SidebarEvent =
  | { type: 'SELECT_CONVERSATION'; conversationId: string }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'TOGGLE_EXPANDED' }
  | { type: 'OPEN' }
  | { type: 'CLOSE' }
  | { type: 'SET_SECTION'; section: SidebarSection };

// ============================================================
// MACHINE DEFINITION
// ============================================================

export const sidebarMachine = setup({
  types: {
    context: {} as SidebarContext,
    events: {} as SidebarEvent,
  },
  actions: {
    selectConversation: assign({
      selectedConversationId: ({ event }) => 
        event.type === 'SELECT_CONVERSATION' ? event.conversationId : null,
    }),
    clearSelection: assign({
      selectedConversationId: null,
    }),
    toggleExpanded: assign({
      expanded: ({ context }) => !context.expanded,
    }),
    setSection: assign({
      activeSection: ({ event }) => 
        event.type === 'SET_SECTION' ? event.section : 'chats',
    }),
  },
}).createMachine({
  id: 'sidebar',
  initial: 'collapsed',
  context: {
    selectedConversationId: null,
    expanded: false,
    activeSection: 'chats',
  },
  states: {
    collapsed: {
      on: {
        TOGGLE_EXPANDED: {
          target: 'expanded',
          actions: assign({ expanded: true }),
        },
        OPEN: {
          target: 'expanded',
          actions: assign({ expanded: true }),
        },
        SELECT_CONVERSATION: {
          actions: ['selectConversation'],
        },
        CLEAR_SELECTION: {
          actions: ['clearSelection'],
        },
        SET_SECTION: {
          actions: ['setSection'],
        },
      },
    },
    expanded: {
      on: {
        TOGGLE_EXPANDED: {
          target: 'collapsed',
          actions: assign({ expanded: false }),
        },
        CLOSE: {
          target: 'collapsed',
          actions: assign({ expanded: false }),
        },
        SELECT_CONVERSATION: {
          actions: ['selectConversation'],
          // On mobile, selecting a conversation closes the drawer
          target: 'collapsed',
        },
        CLEAR_SELECTION: {
          actions: ['clearSelection'],
        },
        SET_SECTION: {
          actions: ['setSection'],
        },
      },
    },
  },
});
