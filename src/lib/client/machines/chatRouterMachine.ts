/**
 * Chat Router Machine
 *
 * Replaces chatMachine. Routing-only parent that owns:
 *   - WebSocket transport lifecycle (fromCallback)
 *   - Connection/reconnection state
 *   - Spawning per-conversation child actors (clientConversationMachine)
 *   - Forwarding events to the correct child or transport
 *
 * The router does NOT own messages or streaming state — children do.
 * Transport is invoked in the `online` parent state, surviving
 * connecting → connected transitions.
 *
 * States: disconnected.{idle,reconnecting,failed} → online.{connecting,connected}
 */

import { setup, assign, fromCallback, sendTo } from 'xstate';
import type { ActorRefFrom } from 'xstate';
import type {
  ClientMessage,
  ServerMessage,
  ConversationSummary,
  AgentInfo,
  SessionInfo,
  ThinkingLevel,
  ModelInfo,
} from '$lib/shared/types';
import type { SdkEvent } from '$lib/shared/types/sdk';
import type { DisplayMessage } from '$lib/shared/types/conversation';
import { clientConversationMachine } from './conversationMachine';

// ============================================================
// CONTEXT
// ============================================================

export interface ChatRouterContext {
  url: string;
  reconnectAttempts: number;
  maxReconnectAttempts: number;
  conversationActors: Map<string, ActorRefFrom<typeof clientConversationMachine>>;
  activeConversationId: string | null;
  agents: AgentInfo[];
  models: ModelInfo[];
  sessions: SessionInfo[];
  inputText: string;
  error: string | null;
}

// ============================================================
// EVENTS (identical shape to old chatMachine for store compatibility)
// ============================================================

type ClientActionEvent =
  | { type: 'SEND_MESSAGE'; text: string; images?: import('$lib/shared/types').ImageContent[] }
  | { type: 'CREATE_CONVERSATION'; agent?: string }
  | { type: 'ABORT' }
  | { type: 'SWITCH_CONVERSATION'; conversationId: string }
  | { type: 'DISPOSE_CONVERSATION'; conversationId: string }
  | { type: 'SET_AGENT'; conversationId: string; agent: string | null }
  | { type: 'SET_THINKING_LEVEL'; conversationId: string; thinkingLevel: ThinkingLevel }
  | { type: 'SET_MODEL'; conversationId: string; provider: string; modelId: string }
  | { type: 'COMPACT'; conversationId: string; customInstructions?: string }
  | { type: 'LIST_MODELS' }
  | { type: 'LIST_AGENTS' }
  | { type: 'LOAD_HISTORY' }
  | { type: 'RESUME_SESSION'; sessionPath: string }
  | { type: 'BRANCH_SESSION'; conversationId: string }
  | { type: 'SET_INPUT'; text: string }
  | { type: 'CLEAR_INPUT' }
  | { type: 'CLEAR_ERROR' }
  | { type: 'CONNECT' }
  | { type: 'DISCONNECT' };

type TransportEvent =
  | { type: 'TRANSPORT_OPEN' }
  | { type: 'TRANSPORT_CLOSE' };

type TransportSendEvent = { type: 'TRANSPORT_SEND'; payload: ClientMessage };

type ServerEvent =
  | { type: 'CONVERSATION_CREATED'; conversation: ConversationSummary }
  | { type: 'CONVERSATION_DISPOSED'; conversationId: string }
  | { type: 'CONVERSATIONS_LIST'; conversations: ConversationSummary[] }
  | { type: 'CONVERSATION_UPDATED'; conversationId: string; agent: string | null }
  | { type: 'SDK_EVENT'; conversationId: string; event: SdkEvent }
  | { type: 'AGENTS_LIST'; agents: AgentInfo[] }
  | { type: 'HISTORY_LOADED'; sessions: SessionInfo[] }
  | { type: 'SESSION_RESUMED'; conversation: ConversationSummary; messages: DisplayMessage[] }
  | { type: 'THINKING_LEVEL_CHANGED'; conversationId: string; thinkingLevel: ThinkingLevel; availableThinkingLevels: ThinkingLevel[] }
  | { type: 'MODEL_CHANGED'; conversationId: string; provider: string; modelId: string }
  | { type: 'MODELS_LIST'; models: import('$lib/shared/types').ModelInfo[] }
  | { type: 'ERROR'; message: string; conversationId?: string; code?: string };

export type ChatRouterEvent = ClientActionEvent | TransportEvent | ServerEvent | TransportSendEvent;

// ============================================================
// TRANSPORT ACTOR (unchanged from chatMachine)
// ============================================================

function unpackServerMessage(msg: ServerMessage): ServerEvent {
  switch (msg.type) {
    case 'CONVERSATION_CREATED':
    case 'CONVERSATION_DISPOSED':
    case 'CONVERSATIONS_LIST':
    case 'CONVERSATION_UPDATED':
    case 'SDK_EVENT':
    case 'AGENTS_LIST':
    case 'HISTORY_LOADED':
    case 'SESSION_RESUMED':
    case 'THINKING_LEVEL_CHANGED':
    case 'MODEL_CHANGED':
    case 'MODELS_LIST':
    case 'ERROR':
      return { ...msg } as ServerEvent;
    default:
      return { type: 'ERROR', message: 'Unknown server message type' };
  }
}

const wsTransport = fromCallback<ChatRouterEvent, { url: string }>(({ sendBack, receive, input }) => {
  const ws = new WebSocket(input.url);

  ws.onopen = () => {
    console.log('[ChatRouter] WebSocket connected');
    sendBack({ type: 'TRANSPORT_OPEN' });
  };

  ws.onmessage = (e) => {
    try {
      const msg: ServerMessage = JSON.parse(e.data);
      sendBack(unpackServerMessage(msg));
    } catch (err) {
      console.error('[ChatRouter] Failed to parse server message:', err);
    }
  };

  ws.onclose = () => {
    console.log('[ChatRouter] WebSocket closed');
    sendBack({ type: 'TRANSPORT_CLOSE' });
  };

  ws.onerror = () => {
    console.error('[ChatRouter] WebSocket error');
  };

  receive((event) => {
    if (event.type === 'TRANSPORT_SEND') {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(event.payload));
      } else {
        console.error('[ChatRouter] Cannot send — WebSocket not open');
      }
    }
  });

  return () => {
    console.log('[ChatRouter] Cleaning up WebSocket');
    ws.close();
  };
});

// ============================================================
// MACHINE DEFINITION
// ============================================================

export const chatRouterMachine = setup({
  types: {
    context: {} as ChatRouterContext,
    events: {} as ChatRouterEvent,
  },
  actors: {
    wsTransport,
    clientConversationMachine,
  },
  delays: {
    RECONNECT_DELAY: ({ context }) => {
      const base = 1000;
      return Math.min(base * Math.pow(2, context.reconnectAttempts), 30000);
    },
  },
  actions: {
    // ===========================================================
    // CONNECTION
    // ===========================================================

    resetReconnectAttempts: assign({ reconnectAttempts: 0 }),
    incrementReconnectAttempts: assign({
      reconnectAttempts: ({ context }) => context.reconnectAttempts + 1,
    }),
    setMaxReconnectError: assign({ error: 'Connection lost. Click to reconnect.' }),

    // ===========================================================
    // CHILD LIFECYCLE
    // ===========================================================

    /** Spawn child on CONVERSATION_CREATED from server */
    spawnOnCreated: assign(({ context, event, spawn }: any) => {
      if (event.type !== 'CONVERSATION_CREATED') return context;
      const summary = event.conversation;
      const childRef = spawn(clientConversationMachine, {
        id: `conv-${summary.id}`,
        input: {
          id: summary.id,
          title: summary.title,
          messages: [],
          agent: summary.agent || null,
          model: summary.model ?? null,
          isStreaming: false,
          createdAt: new Date(summary.createdAt),
          updatedAt: new Date(),
          thinkingLevel: summary.thinkingLevel ?? 'off',
          availableThinkingLevels: summary.availableThinkingLevels ?? ['off'],
          usage: summary.usage ?? { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, totalCost: 0, usingSubscription: false, contextPercent: null, contextWindow: 0 },
        },
      });
      const newActors = new Map(context.conversationActors);
      newActors.set(summary.id, childRef);
      return {
        ...context,
        conversationActors: newActors,
        activeConversationId: summary.id,
      };
    }),

    /** Spawn child on SESSION_RESUMED with existing messages */
    spawnOnResumed: assign(({ context, event, spawn }: any) => {
      if (event.type !== 'SESSION_RESUMED') return context;
      const summary = event.conversation;
      const childRef = spawn(clientConversationMachine, {
        id: `conv-${summary.id}`,
        input: {
          id: summary.id,
          title: summary.title,
          messages: event.messages,
          agent: summary.agent || null,
          model: summary.model ?? null,
          isStreaming: false,
          createdAt: new Date(summary.createdAt),
          updatedAt: new Date(),
          thinkingLevel: summary.thinkingLevel ?? 'off',
          availableThinkingLevels: summary.availableThinkingLevels ?? ['off'],
          usage: summary.usage ?? { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, totalCost: 0, usingSubscription: false, contextPercent: null, contextWindow: 0 },
        },
      });
      const newActors = new Map(context.conversationActors);
      newActors.set(summary.id, childRef);
      return {
        ...context,
        conversationActors: newActors,
        activeConversationId: summary.id,
      };
    }),

    /** Spawn children on CONVERSATIONS_LIST (reconnect restore) */
    spawnOnRestore: assign(({ context, event, spawn }: any) => {
      if (event.type !== 'CONVERSATIONS_LIST') return context;
      const existingActors = new Map(context.conversationActors);
      const newActors = new Map<string, any>();

      for (const summary of event.conversations) {
        const existing = existingActors.get(summary.id);
        if (existing) {
          // Keep child with its messages intact
          newActors.set(summary.id, existing);
        } else {
          const childRef = spawn(clientConversationMachine, {
            id: `conv-${summary.id}`,
            input: {
              id: summary.id,
              title: summary.title,
              messages: [],
              agent: summary.agent || null,
              model: summary.model ?? null,
              isStreaming: false,
              createdAt: new Date(summary.createdAt),
              updatedAt: new Date(),
              thinkingLevel: summary.thinkingLevel ?? 'off',
              availableThinkingLevels: summary.availableThinkingLevels ?? ['off'],
              usage: summary.usage ?? { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, totalCost: 0, usingSubscription: false, contextPercent: null, contextWindow: 0 },
            },
          });
          newActors.set(summary.id, childRef);
        }
      }

      let activeId = context.activeConversationId;
      if (!activeId && event.conversations.length > 0) {
        activeId = event.conversations[event.conversations.length - 1].id;
      }

      return {
        ...context,
        conversationActors: newActors,
        activeConversationId: activeId,
      };
    }),

    /** Stop child on CONVERSATION_DISPOSED */
    removeChild: assign(({ context, event }) => {
      if (event.type !== 'CONVERSATION_DISPOSED') return context;
      const newActors = new Map(context.conversationActors);
      newActors.delete(event.conversationId);
      return {
        ...context,
        conversationActors: newActors,
        activeConversationId:
          context.activeConversationId === event.conversationId
            ? null
            : context.activeConversationId,
      };
    }),

    /** Update active conversation on switch */
    switchActive: assign(({ context, event }) => {
      if (event.type !== 'SWITCH_CONVERSATION') return context;
      return { ...context, activeConversationId: event.conversationId };
    }),

    // ===========================================================
    // CHILD ROUTING
    // ===========================================================

    /** Forward SDK_EVENT to the correct child */
    forwardSdkEvent: sendTo(
      ({ context, event }) => {
        if (event.type !== 'SDK_EVENT') return undefined as any;
        return context.conversationActors.get(event.conversationId)!;
      },
      ({ event }) => {
        if (event.type !== 'SDK_EVENT') return {} as any;
        return { type: 'SDK_EVENT', event: event.event };
      },
    ),

    /** Forward CONVERSATION_UPDATED → SET_AGENT to child */
    forwardAgentUpdate: sendTo(
      ({ context, event }) => {
        if (event.type !== 'CONVERSATION_UPDATED') return undefined as any;
        return context.conversationActors.get(event.conversationId)!;
      },
      ({ event }) => {
        if (event.type !== 'CONVERSATION_UPDATED') return {} as any;
        return { type: 'SET_AGENT', agent: event.agent };
      },
    ),

    /** Forward THINKING_LEVEL_CHANGED → SET_THINKING_LEVEL to child */
    forwardThinkingLevelUpdate: sendTo(
      ({ context, event }) => {
        if (event.type !== 'THINKING_LEVEL_CHANGED') return undefined as any;
        return context.conversationActors.get(event.conversationId)!;
      },
      ({ event }) => {
        if (event.type !== 'THINKING_LEVEL_CHANGED') return {} as any;
        return { type: 'SET_THINKING_LEVEL', thinkingLevel: event.thinkingLevel, availableThinkingLevels: event.availableThinkingLevels };
      },
    ),

    /** Forward MODEL_CHANGED → SET_MODEL to child */
    forwardModelUpdate: sendTo(
      ({ context, event }) => {
        if (event.type !== 'MODEL_CHANGED') return undefined as any;
        return context.conversationActors.get(event.conversationId)!;
      },
      ({ event }) => {
        if (event.type !== 'MODEL_CHANGED') return {} as any;
        return { type: 'SET_MODEL', provider: event.provider, modelId: event.modelId };
      },
    ),

    // ===========================================================
    // TRANSPORT FORWARDING
    // ===========================================================

    /**
     * Generic forwarder: sends any event directly to wsTransport as a ClientMessage.
     * Used for events whose shape matches the wire protocol exactly.
     * Per §8.3 exception, this generic forwarder does not count individually.
     */
    forwardToTransport: sendTo('wsTransport', ({ event }) => ({
      type: 'TRANSPORT_SEND' as const,
      payload: event as ClientMessage,
    })),
  },
  guards: {
    hasActiveConversation: ({ context }) => context.activeConversationId !== null,
    canRetry: ({ context }) => context.reconnectAttempts < context.maxReconnectAttempts,
    hasConversation: ({ context, event }) => {
      if (
        event.type === 'SWITCH_CONVERSATION' ||
        event.type === 'DISPOSE_CONVERSATION' ||
        event.type === 'SET_AGENT' ||
        event.type === 'SET_THINKING_LEVEL' ||
        event.type === 'SET_MODEL' ||
        event.type === 'COMPACT'
      ) {
        return context.conversationActors.has(event.conversationId);
      }
      return false;
    },
    targetConversationExists: ({ context, event }) => {
      if (
        event.type === 'SDK_EVENT' ||
        event.type === 'CONVERSATION_UPDATED' ||
        event.type === 'THINKING_LEVEL_CHANGED' ||
        event.type === 'MODEL_CHANGED'
      ) {
        return context.conversationActors.has(event.conversationId);
      }
      return false;
    },
  },
}).createMachine({
  id: 'chat-router',
  initial: 'disconnected',
  context: {
    url: 'ws://localhost:8080',
    reconnectAttempts: 0,
    maxReconnectAttempts: 10,
    conversationActors: new Map(),
    activeConversationId: null,
    agents: [],
    models: [],
    sessions: [],
    inputText: '',
    error: null,
  },
  states: {
    // ===========================================================
    // DISCONNECTED
    // ===========================================================
    disconnected: {
      initial: 'idle',
      states: {
        idle: {
          on: {
            CONNECT: '#chat-router.online',
          },
        },
        reconnecting: {
          after: {
            RECONNECT_DELAY: [
              {
                guard: 'canRetry',
                target: '#chat-router.online',
                actions: ['incrementReconnectAttempts'],
              },
              {
                target: 'failed',
                actions: ['setMaxReconnectError'],
              },
            ],
          },
          on: {
            CONNECT: '#chat-router.online',
          },
        },
        failed: {
          on: {
            CONNECT: '#chat-router.online',
          },
        },
      },
      on: {
        TRANSPORT_CLOSE: { target: '.reconnecting' },
      },
    },

    // ===========================================================
    // ONLINE — transport invoked here, survives sub-state changes
    // ===========================================================
    online: {
      invoke: {
        src: 'wsTransport',
        id: 'wsTransport',
        input: ({ context }) => ({ url: context.url }),
      },
      on: {
        // --- Connection ---
        TRANSPORT_CLOSE: { target: 'disconnected.reconnecting' },
        DISCONNECT: 'disconnected.idle',

        // --- UI state (inline assigns — trivial, no named action needed) ---
        SET_INPUT: {
          actions: assign(({ event }) => {
            if (event.type !== 'SET_INPUT') return {};
            return { inputText: event.text };
          }),
        },
        CLEAR_INPUT: { actions: assign({ inputText: '' }) },
        CLEAR_ERROR: { actions: assign({ error: null }) },

        // --- Simple server response assigns ---
        AGENTS_LIST: {
          actions: assign(({ event }) => {
            if (event.type !== 'AGENTS_LIST') return {};
            return { agents: event.agents };
          }),
        },
        HISTORY_LOADED: {
          actions: assign(({ event }) => {
            if (event.type !== 'HISTORY_LOADED') return {};
            return { sessions: event.sessions };
          }),
        },
        ERROR: {
          actions: assign(({ event }) => {
            if (event.type !== 'ERROR') return {};
            return { error: event.message };
          }),
        },
        MODELS_LIST: {
          actions: assign(({ event }) => {
            if (event.type !== 'MODELS_LIST') return {};
            return { models: event.models };
          }),
        },

        // --- Child lifecycle ---
        CONVERSATION_CREATED: { actions: ['spawnOnCreated'] },
        CONVERSATION_DISPOSED: { actions: ['removeChild'] },
        CONVERSATIONS_LIST: { actions: ['spawnOnRestore'] },
        SESSION_RESUMED: { actions: ['spawnOnResumed'] },

        // --- Child routing ---
        SDK_EVENT: {
          guard: 'targetConversationExists',
          actions: ['forwardSdkEvent'],
        },
        CONVERSATION_UPDATED: {
          guard: 'targetConversationExists',
          actions: ['forwardAgentUpdate'],
        },
        THINKING_LEVEL_CHANGED: {
          guard: 'targetConversationExists',
          actions: ['forwardThinkingLevelUpdate'],
        },
        MODEL_CHANGED: {
          guard: 'targetConversationExists',
          actions: ['forwardModelUpdate'],
        },

        // --- Active conversation ---
        SWITCH_CONVERSATION: {
          guard: 'hasConversation',
          actions: ['switchActive', 'forwardToTransport'],
        },

        // --- Direct transport forwarders (event shape = ClientMessage) ---
        CREATE_CONVERSATION: { actions: ['forwardToTransport'] },
        DISPOSE_CONVERSATION: {
          guard: 'hasConversation',
          actions: ['forwardToTransport'],
        },
        SET_AGENT: {
          guard: 'hasConversation',
          actions: ['forwardToTransport'],
        },
        SET_THINKING_LEVEL: {
          guard: 'hasConversation',
          actions: ['forwardToTransport'],
        },
        SET_MODEL: {
          guard: 'hasConversation',
          actions: ['forwardToTransport'],
        },
        COMPACT: {
          guard: 'hasConversation',
          actions: ['forwardToTransport'],
        },
        LIST_MODELS: { actions: ['forwardToTransport'] },
        LIST_AGENTS: { actions: ['forwardToTransport'] },
        LOAD_HISTORY: { actions: ['forwardToTransport'] },
        RESUME_SESSION: { actions: ['forwardToTransport'] },
        BRANCH_SESSION: { actions: ['forwardToTransport'] },

        // --- Complex: SEND_MESSAGE → child (optimistic) + transport ---
        SEND_MESSAGE: {
          guard: 'hasActiveConversation',
          actions: [
            // 1. Optimistic user message in child
            sendTo(
              ({ context }) => context.conversationActors.get(context.activeConversationId!)!,
              ({ event }) => {
                if (event.type !== 'SEND_MESSAGE') return {} as any;
                return { type: 'ADD_USER_MESSAGE', text: event.text, images: event.images };
              },
            ),
            // 2. Actual send to server
            sendTo('wsTransport', ({ context, event }) => ({
              type: 'TRANSPORT_SEND' as const,
              payload: {
                type: 'SEND_MESSAGE' as const,
                conversationId: context.activeConversationId!,
                text: (event as any).text,
                images: (event as any).images,
              },
            })),
            // 3. Clear input
            assign({ inputText: '' }),
          ],
        },

        // --- ABORT → child (finalize) + transport ---
        ABORT: {
          guard: 'hasActiveConversation',
          actions: [
            sendTo(
              ({ context }) => context.conversationActors.get(context.activeConversationId!)!,
              { type: 'ABORT' },
            ),
            sendTo('wsTransport', ({ context }) => ({
              type: 'TRANSPORT_SEND' as const,
              payload: {
                type: 'ABORT' as const,
                conversationId: context.activeConversationId!,
              },
            })),
          ],
        },
      },
      initial: 'connecting',
      states: {
        connecting: {
          on: {
            TRANSPORT_OPEN: {
              target: 'connected',
              actions: ['resetReconnectAttempts'],
            },
          },
        },
        connected: {
          // All event handlers defined on parent `online` state — nothing extra needed here
        },
      },
    },
  },
});
