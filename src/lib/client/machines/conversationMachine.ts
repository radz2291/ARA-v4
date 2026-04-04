/**
 * Conversation Machine (Client)
 *
 * Per-conversation child actor. Owns ONE conversation's messages,
 * streaming state, title, and agent. Spawned by chatRouterMachine.
 *
 * States: idle, streaming
 * - idle ↔ streaming transitions driven by SDK events
 * - ABORT forces back to idle
 * - SET_TITLE / SET_AGENT available in both states (root-level on)
 */

import { setup, assign } from 'xstate';
import type { DisplayMessage, AssistantMessage } from '$lib/shared/types/conversation';
import { createUserMessage, isAssistantMessage } from '$lib/shared/types/conversation';
import type { SdkEvent } from '$lib/shared/types/sdk';
import type { ImageContent, ThinkingLevel } from '$lib/shared/types';
import { applySdkEventToConversation, defaultUsage } from '$lib/shared/conversationReducer';

// ============================================================
// TYPES
// ============================================================

export interface ClientConversationContext {
  id: string;
  title: string;
  messages: DisplayMessage[];
  agent: string | null;
  model: { provider: string; modelId: string } | null;
  isStreaming: boolean;
  createdAt: Date;
  updatedAt: Date;
  thinkingLevel: ThinkingLevel;
  availableThinkingLevels: ThinkingLevel[];
  usage: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    totalCost: number;
    usingSubscription: boolean;
    contextPercent: number | null;
    contextWindow: number;
  };
}

export type ClientConversationEvent =
  | { type: 'SDK_EVENT'; event: SdkEvent }
  | { type: 'ADD_USER_MESSAGE'; text: string; images?: ImageContent[] }
  | { type: 'ABORT' }
  | { type: 'SET_TITLE'; title: string }
  | { type: 'SET_AGENT'; agent: string | null }
  | { type: 'SET_MODEL'; provider: string; modelId: string }
  | { type: 'SET_THINKING_LEVEL'; thinkingLevel: ThinkingLevel; availableThinkingLevels?: ThinkingLevel[] };

export interface ClientConversationInput {
  id: string;
  title: string;
  messages: DisplayMessage[];
  agent: string | null;
  model: { provider: string; modelId: string } | null;
  isStreaming: boolean;
  createdAt: Date;
  updatedAt: Date;
  thinkingLevel: ThinkingLevel;
  availableThinkingLevels: ThinkingLevel[];
  usage: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    totalCost: number;
    usingSubscription: boolean;
    contextPercent: number | null;
    contextWindow: number;
  };
}

// ============================================================
// MACHINE DEFINITION
// ============================================================

export const clientConversationMachine = setup({
  types: {
    context: {} as ClientConversationContext,
    events: {} as ClientConversationEvent,
    input: {} as ClientConversationInput,
  },
  actions: {
    // Apply an SDK event to conversation state (messages, streaming, title)
    handleSdkEvent: assign(({ context, event }) => {
      if (event.type !== 'SDK_EVENT') return {};
      const updated = applySdkEventToConversation(context, event.event);
      return {
        messages: updated.messages,
        isStreaming: updated.isStreaming,
        title: updated.title,
        usage: updated.usage,
        updatedAt: updated.updatedAt,
      };
    }),

    // Optimistically append user message
    addUserMessage: assign(({ context, event }) => {
      if (event.type !== 'ADD_USER_MESSAGE') return {};
      return {
        messages: [...context.messages, createUserMessage(event.text, event.images)],
        updatedAt: new Date(),
      };
    }),

    // Finalize streaming on abort — mark partial message as done
    abortConversation: assign(({ context }) => {
      const newMessages = [...context.messages];
      const streamingIdx = newMessages.findIndex(
        (m) => m.role === 'assistant' && isAssistantMessage(m) && m.isStreaming,
      );
      if (streamingIdx !== -1) {
        const msg = newMessages[streamingIdx] as AssistantMessage;
        newMessages[streamingIdx] = { ...msg, isStreaming: false };
      }
      return {
        messages: newMessages,
        isStreaming: false,
        updatedAt: new Date(),
      };
    }),

    // Update title (from server or router)
    setTitle: assign(({ context, event }) => {
      if (event.type !== 'SET_TITLE') return {};
      return { title: event.title };
    }),

    // Update agent (from CONVERSATION_UPDATED forwarded by router)
    setAgent: assign(({ context, event }) => {
      if (event.type !== 'SET_AGENT') return {};
      return { agent: event.agent };
    }),

    // Update thinking level + available levels (from THINKING_LEVEL_CHANGED forwarded by router)
    setThinkingLevel: assign(({ context, event }) => {
      if (event.type !== 'SET_THINKING_LEVEL') return {};
      return {
        thinkingLevel: event.thinkingLevel,
        ...(event.availableThinkingLevels ? { availableThinkingLevels: event.availableThinkingLevels } : {}),
      };
    }),

    // Update model (from MODEL_CHANGED forwarded by router)
    setModel: assign(({ context, event }) => {
      if (event.type !== 'SET_MODEL') return {};
      return {
        model: { provider: event.provider, modelId: event.modelId },
      };
    }),
  },
  guards: {
    isAgentEnd: ({ event }) => {
      if (event.type !== 'SDK_EVENT') return false;
      return event.event.type === 'agent_end';
    },
    startsStreaming: ({ event }) => {
      if (event.type !== 'SDK_EVENT') return false;
      return event.event.type === 'message_start' || event.event.type === 'auto_retry_start';
    },
  },
}).createMachine({
  id: 'client-conversation',
  initial: 'idle',
  context: ({ input }) => ({
    id: input.id,
    title: input.title,
    messages: input.messages,
    agent: input.agent,
    model: input.model ?? null,
    isStreaming: input.isStreaming,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
    thinkingLevel: input.thinkingLevel ?? 'off',
    availableThinkingLevels: input.availableThinkingLevels ?? ['off'],
    usage: input.usage ?? defaultUsage,
  }),
  // Root-level handlers — available in ALL states
  on: {
    SET_TITLE: { actions: 'setTitle' },
    SET_AGENT: { actions: 'setAgent' },
    SET_THINKING_LEVEL: { actions: 'setThinkingLevel' },
    SET_MODEL: { actions: 'setModel' },
  },
  states: {
    idle: {
      on: {
        ADD_USER_MESSAGE: {
          actions: 'addUserMessage',
          target: 'streaming',
        },
        SDK_EVENT: [
          {
            guard: 'startsStreaming',
            actions: 'handleSdkEvent',
            target: 'streaming',
          },
          {
            actions: 'handleSdkEvent',
          },
        ],
      },
    },
    streaming: {
      on: {
        ADD_USER_MESSAGE: {
          actions: 'addUserMessage',
        },
        SDK_EVENT: [
          {
            guard: 'isAgentEnd',
            actions: 'handleSdkEvent',
            target: 'idle',
          },
          {
            actions: 'handleSdkEvent',
          },
        ],
        ABORT: {
          actions: 'abortConversation',
          target: 'idle',
        },
      },
    },
  },
});
