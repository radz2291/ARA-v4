/**
 * Chat Machine
 * 
 * Client-side machine that owns chat UI state:
 * - Input text
 * - Active conversation ID
 * - Streaming state
 */

import { setup, assign } from 'xstate';

// ============================================================
// TYPES
// ============================================================

export interface ChatContext {
  inputText: string;
  conversationId: string | null;
  isStreaming: boolean;
}

export type ChatEvent =
  | { type: 'SET_INPUT'; text: string }
  | { type: 'CLEAR_INPUT' }
  | { type: 'SEND' }
  | { type: 'CONVERSATION_SET'; conversationId: string }
  | { type: 'CONVERSATION_CLEARED' }
  | { type: 'STREAMING_START' }
  | { type: 'STREAMING_END' };

// ============================================================
// MACHINE DEFINITION
// ============================================================

export const chatMachine = setup({
  types: {
    context: {} as ChatContext,
    events: {} as ChatEvent,
  },
  actions: {
    setInput: assign({
      inputText: ({ event }) => 
        event.type === 'SET_INPUT' ? event.text : '',
    }),
    clearInput: assign({
      inputText: '',
    }),
    setConversation: assign({
      conversationId: ({ event }) => 
        event.type === 'CONVERSATION_SET' ? event.conversationId : null,
    }),
    clearConversation: assign({
      conversationId: null,
      inputText: '',
      isStreaming: false,
    }),
  },
  guards: {
    hasInput: ({ context }) => context.inputText.trim().length > 0,
    hasConversation: ({ context }) => context.conversationId !== null,
  },
}).createMachine({
  id: 'chat',
  initial: 'idle',
  context: {
    inputText: '',
    conversationId: null,
    isStreaming: false,
  },
  states: {
    idle: {
      on: {
        SET_INPUT: { 
          actions: ['setInput'] 
        },
        CLEAR_INPUT: { 
          actions: ['clearInput'] 
        },
        CONVERSATION_SET: { 
          actions: ['setConversation'] 
        },
        CONVERSATION_CLEARED: { 
          actions: ['clearConversation'] 
        },
        SEND: {
          guard: 'hasInput',
          target: 'sending',
        },
        STREAMING_START: {
          target: 'streaming',
          actions: assign({ isStreaming: true }),
        },
      },
    },
    sending: {
      // Brief transitional state - the actual send happens via wsStore
      after: {
        50: 'idle', // Return to idle quickly
      },
    },
    streaming: {
      on: {
        STREAMING_END: {
          target: 'idle',
          actions: assign({ isStreaming: false }),
        },
      },
    },
  },
});
