/**
 * Conversation Machine (Server)
 *
 * Per-conversation child actor. Owns ONE SDK session, agent ref, client set,
 * and streaming lifecycle. Spawned by sessionRouterMachine.
 *
 * - agentRef lives in context → no WeakMap hack (§8.4 solved)
 * - SDK subscription runs as fromCallback → no cross-actor getSnapshot()
 * - session.dispose() in cleanup → automatic on child stop
 */

import { setup, assign, fromCallback, stopChild } from 'xstate';
import type { AgentSession } from '@mariozechner/pi-coding-agent';
import type { ServerMessage, SdkEvent, ThinkingLevel } from '$lib/shared/types';
import type { DisplayMessage } from '$lib/shared/types/conversation';
import { extractUsageFromSession } from '$lib/server/conversationFactory';

// ============================================================
// TYPES
// ============================================================

export interface ConversationContext {
  id: string;
  session: AgentSession;
  agentRef: { current: string | null };
  agent: string | null;
  title: string;
  clientIds: Set<string>;
  createdAt: Date;
  thinkingLevel: ThinkingLevel;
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
  broadcastFn: (clientIds: Set<string>, message: ServerMessage) => void;
}

export type ConversationEvent =
  | { type: 'SEND_MESSAGE'; text: string; images?: import('$lib/shared/types').ImageContent[] }
  | { type: 'ABORT' }
  | { type: 'SET_AGENT'; agent: string | null }
  | { type: 'SET_THINKING_LEVEL'; thinkingLevel: ThinkingLevel }
  | { type: 'ADD_CLIENT'; clientId: string }
  | { type: 'REMOVE_CLIENT'; clientId: string }
  | { type: 'DISPOSE' }
  | { type: 'SDK_EVENT'; event: SdkEvent }
  | { type: 'SUBSCRIPTION_ERROR'; error: string };

export interface ConversationSpawnInput {
  id: string;
  session: AgentSession;
  agentRef: { current: string | null };
  agent: string | null;
  title: string;
  clientIds: Set<string>;
  createdAt: Date;
  displayMessages?: DisplayMessage[];
  initialUsage?: ConversationContext['usage'];
  initialThinkingLevel?: ThinkingLevel;
  broadcastFn: (clientIds: Set<string>, message: ServerMessage) => void;
}

// ============================================================
// SDK SUBSCRIPTION ACTOR
// ============================================================

const sdkSubscription = fromCallback<ConversationEvent, ConversationContext>(
  ({ sendBack, input }) => {
    let unsubscribe: (() => void) | null = null;

    try {
      unsubscribe = input.session.subscribe((sdkEvent) => {
        sendBack({ type: 'SDK_EVENT', event: sdkEvent as SdkEvent });
      });
    } catch (err) {
      sendBack({ type: 'SUBSCRIPTION_ERROR', error: String(err) });
      return () => {
        input.session.dispose();
      };
    }

    return () => {
      unsubscribe?.();
      input.session.dispose();
    };
  },
);

// ============================================================
// MACHINE DEFINITION
// ============================================================

export const conversationMachine = setup({
  types: {
    context: {} as ConversationContext,
    events: {} as ConversationEvent,
    input: {} as ConversationSpawnInput,
  },
  actors: {
    sdkSubscription,
  },
  actions: {
    // --- SEND_MESSAGE ---
    effectSendMessage: ({ context, event }) => {
      if (event.type !== 'SEND_MESSAGE') return;
      if (!context.session.isStreaming) {
        context.session.prompt(event.text, { images: event.images });
      }
    },

    // --- ABORT ---
    effectAbort: ({ context, event }) => {
      if (event.type !== 'ABORT') return;
      context.session.abort();
    },

    // --- SET_AGENT ---
    assignSetAgent: assign(({ context, event }) => {
      if (event.type !== 'SET_AGENT') return context;
      // Mutate the ref object — extension factory closure sees this
      context.agentRef.current = event.agent;
      return { ...context, agent: event.agent };
    }),

    effectSetAgent: ({ context, event }) => {
      if (event.type !== 'SET_AGENT') return;
      // Persist agent to session file so it survives resume
      context.session.sessionManager.appendCustomEntry('ara_agent', {
        agent: event.agent,
      });
      context.broadcastFn(context.clientIds, {
        type: 'CONVERSATION_UPDATED',
        conversationId: context.id,
        agent: event.agent,
      });
    },

    // --- ADD_CLIENT ---
    assignAddClient: assign(({ context, event }) => {
      if (event.type !== 'ADD_CLIENT') return context;
      const newClientIds = new Set(context.clientIds);
      newClientIds.add(event.clientId);
      return { ...context, clientIds: newClientIds };
    }),

    // --- REMOVE_CLIENT ---
    assignRemoveClient: assign(({ context, event }) => {
      if (event.type !== 'REMOVE_CLIENT') return context;
      const newClientIds = new Set(context.clientIds);
      newClientIds.delete(event.clientId);
      return { ...context, clientIds: newClientIds };
    }),

    // --- SDK_EVENT (broadcast + retry error handling + usage enrichment) ---
    effectBroadcastSdkEvent: ({ context, event }) => {
      if (event.type !== 'SDK_EVENT') return;
      const sdkEvent = event.event;

      // Handle retry exhaustion
      if (sdkEvent.type === 'auto_retry_end') {
        const retryEvent = sdkEvent as { success?: boolean; finalError?: string };
        if (!retryEvent.success) {
          context.broadcastFn(context.clientIds, {
            type: 'ERROR',
            message: retryEvent.finalError || 'Request failed',
            conversationId: context.id,
            code: 'API_ERROR',
          });
        }
      }

      // Enrich agent_end with cumulative usage from session stats
      let enrichedEvent = sdkEvent;
      if (sdkEvent.type === 'agent_end') {
        try {
          const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, totalCost, usingSubscription, contextPercent, contextWindow } = extractUsageFromSession(context.session);

          enrichedEvent = {
            ...sdkEvent,
            usage: {
              inputTokens,
              outputTokens,
              cacheReadTokens,
              cacheWriteTokens,
              totalCost,
              usingSubscription,
              contextPercent,
              contextWindow,
            },
          };
        } catch {
          // Stats may not be available — forward without usage
        }
      }

      // Broadcast all SDK events to clients
      context.broadcastFn(context.clientIds, {
        type: 'SDK_EVENT',
        conversationId: context.id,
        event: enrichedEvent,
      });
    },

    // --- SUBSCRIPTION_ERROR ---
    effectBroadcastError: ({ context, event }) => {
      if (event.type !== 'SUBSCRIPTION_ERROR') return;
      console.error(`[Conversation ${context.id}] Subscription error: ${event.error}`);
      context.broadcastFn(context.clientIds, {
        type: 'ERROR',
        message: event.error,
        conversationId: context.id,
        code: 'SUBSCRIPTION_ERROR',
      });
    },

    // --- SET_THINKING_LEVEL ---
    assignThinkingLevel: assign(({ context, event }) => {
      if (event.type !== 'SET_THINKING_LEVEL') return context;
      return { ...context, thinkingLevel: event.thinkingLevel };
    }),

    effectSetThinkingLevel: ({ context, event }) => {
      if (event.type !== 'SET_THINKING_LEVEL') return;
      context.session.setThinkingLevel(event.thinkingLevel);
      context.broadcastFn(context.clientIds, {
        type: 'THINKING_LEVEL_CHANGED',
        conversationId: context.id,
        thinkingLevel: event.thinkingLevel,
      });
    },
  },
}).createMachine({
  id: 'conversation',
  initial: 'active',
  context: ({ input }) => ({
    id: input.id,
    session: input.session,
    agentRef: input.agentRef,
    agent: input.agent,
    title: input.title,
    clientIds: input.clientIds,
    createdAt: input.createdAt,
    thinkingLevel: input.initialThinkingLevel ?? 'off',
    usage: input.initialUsage ?? { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, totalCost: 0, usingSubscription: false, contextPercent: null, contextWindow: 0 },
    broadcastFn: input.broadcastFn,
  }),
  states: {
    active: {
      invoke: {
        src: 'sdkSubscription',
        id: 'sdk-sub',
        input: ({ context }) => context,
      },
      on: {
        SEND_MESSAGE: { actions: 'effectSendMessage' },
        ABORT: { actions: 'effectAbort' },
        SET_AGENT: { actions: ['assignSetAgent', 'effectSetAgent'] },
        SET_THINKING_LEVEL: { actions: ['assignThinkingLevel', 'effectSetThinkingLevel'] },
        ADD_CLIENT: { actions: 'assignAddClient' },
        REMOVE_CLIENT: { actions: 'assignRemoveClient' },
        DISPOSE: {
          actions: stopChild('sdk-sub'),
          target: 'disposed',
        },
        SDK_EVENT: { actions: 'effectBroadcastSdkEvent' },
        SUBSCRIPTION_ERROR: {
          actions: 'effectBroadcastError',
          target: 'error',
        },
      },
    },
    error: {
      on: {
        SEND_MESSAGE: {
          // Retry: go back to active (sdkSubscription re-invokes on entry)
          target: 'active',
          actions: 'effectSendMessage',
        },
        DISPOSE: {
          target: 'disposed',
        },
        SET_AGENT: { actions: ['assignSetAgent', 'effectSetAgent'] },
        SET_THINKING_LEVEL: { actions: ['assignThinkingLevel', 'effectSetThinkingLevel'] },
        ADD_CLIENT: { actions: 'assignAddClient' },
        REMOVE_CLIENT: { actions: 'assignRemoveClient' },
      },
    },
    disposed: {
      type: 'final',
    },
  },
});
