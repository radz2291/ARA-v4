/**
 * Chat Machine
 *
 * Owns ALL chat state: connection lifecycle, conversations, messages, streaming,
 * agents, input text. WebSocket transport runs as a fromCallback() actor invoked
 * by the `online` parent state — keeping the connection alive across
 * idle ↔ streaming transitions, and stopping it on disconnect.
 *
 * States, not flags:
 *   disconnected  → reconnecting via `after` delay
 *   online.connecting → WebSocket opening
 *   online.idle        → connected, no active response
 *   online.streaming   → response in progress
 */

import { setup, assign, fromCallback, sendTo } from 'xstate';
import type {
  ClientMessage,
  ServerMessage,
  ConversationSummary,
  AgentInfo,
  SessionInfo,
  SdkEvent,
} from '$lib/shared/types';
import type {
  Conversation,
  AssistantMessage,
} from '$lib/shared/types/conversation';
import {
  createUserMessage,
  createAssistantMessage,
  isAssistantMessage,
} from '$lib/shared/types/conversation';

// ============================================================
// CONTEXT
// ============================================================

export interface ChatContext {
  // Connection
  url: string;
  reconnectAttempts: number;
  maxReconnectAttempts: number;

  // Conversations
  conversations: Map<string, Conversation>;
  activeConversationId: string | null;

  // Agents
  agents: AgentInfo[];

  // History
  sessions: SessionInfo[];

  // Input
  inputText: string;

  // Error
  error: string | null;
}

// ============================================================
// EVENTS
// ============================================================

// --- Client-initiated (UI → machine) ---
type ClientActionEvent =
  | { type: 'SEND_MESSAGE'; text: string; images?: import('$lib/shared/types').ImageContent[] }
  | { type: 'CREATE_CONVERSATION'; agent?: string }
  | { type: 'ABORT' }
  | { type: 'SWITCH_CONVERSATION'; conversationId: string }
  | { type: 'DISPOSE_CONVERSATION'; conversationId: string }
  | { type: 'SET_AGENT'; conversationId: string; agent: string | null }
  | { type: 'LIST_AGENTS' }
  | { type: 'LOAD_HISTORY' }
  | { type: 'SET_INPUT'; text: string }
  | { type: 'CLEAR_INPUT' }
  | { type: 'CLEAR_ERROR' }
  | { type: 'CONNECT' }
  | { type: 'DISCONNECT' };

// --- Transport events (from wsTransport actor) ---
type TransportEvent =
  | { type: 'TRANSPORT_OPEN' }
  | { type: 'TRANSPORT_CLOSE' };

// --- Internal event for sending to transport ---
type TransportSendEvent = { type: 'TRANSPORT_SEND'; payload: ClientMessage };

// --- Server message events (unpacked from ServerMessage) ---
type ServerEvent =
  | { type: 'CONVERSATION_CREATED'; conversation: ConversationSummary }
  | { type: 'CONVERSATION_DISPOSED'; conversationId: string }
  | { type: 'CONVERSATIONS_LIST'; conversations: ConversationSummary[] }
  | { type: 'CONVERSATION_UPDATED'; conversationId: string; agent: string | null }
  | { type: 'SDK_EVENT'; conversationId: string; event: SdkEvent }
  | { type: 'AGENTS_LIST'; agents: AgentInfo[] }
  | { type: 'HISTORY_LOADED'; sessions: SessionInfo[] }
  | { type: 'ERROR'; message: string; conversationId?: string; code?: string };

export type ChatEvent = ClientActionEvent | TransportEvent | ServerEvent | TransportSendEvent;

// ============================================================
// TRANSPORT ACTOR (fromCallback)
// ============================================================

/**
 * Unpack a ServerMessage into a typed machine event.
 */
function unpackServerMessage(msg: ServerMessage): ServerEvent {
  switch (msg.type) {
    case 'CONVERSATION_CREATED':
    case 'CONVERSATION_DISPOSED':
    case 'CONVERSATIONS_LIST':
    case 'CONVERSATION_UPDATED':
    case 'SDK_EVENT':
    case 'AGENTS_LIST':
    case 'HISTORY_LOADED':
    case 'ERROR':
      return { ...msg } as ServerEvent;
    default:
      return { type: 'ERROR', message: 'Unknown server message type' };
  }
}

/**
 * WebSocket transport as a callback actor.
 * Uses the standard XState v5 fromCallback pattern.
 */
const wsTransport = fromCallback<ChatEvent, { url: string }>(({ sendBack, receive, input }) => {
  const ws = new WebSocket(input.url);

  ws.onopen = () => {
    console.log('[ChatMachine] WebSocket connected');
    sendBack({ type: 'TRANSPORT_OPEN' });
  };

  ws.onmessage = (e) => {
    try {
      const msg: ServerMessage = JSON.parse(e.data);
      sendBack(unpackServerMessage(msg));
    } catch (err) {
      console.error('[ChatMachine] Failed to parse server message:', err);
    }
  };

  ws.onclose = () => {
    console.log('[ChatMachine] WebSocket closed');
    sendBack({ type: 'TRANSPORT_CLOSE' });
  };

  ws.onerror = () => {
    console.error('[ChatMachine] WebSocket error');
  };

  receive((event) => {
    if (event.type === 'TRANSPORT_SEND') {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(event.payload));
      } else {
        console.error('[ChatMachine] Cannot send — WebSocket not open');
      }
    }
  });

  return () => {
    console.log('[ChatMachine] Cleaning up WebSocket');
    ws.close();
  };
});

// ============================================================
// SDK EVENT HANDLER (pure function)
// ============================================================

function applySdkEvent(
  conversations: Map<string, Conversation>,
  conversationId: string,
  sdkEvent: SdkEvent,
): Map<string, Conversation> {
  const conv = conversations.get(conversationId);
  if (!conv) return conversations;

  const newMessages = [...conv.messages];
  let newIsStreaming = conv.isStreaming;
  let newTitle = conv.title;

  switch (sdkEvent.type) {
    case 'message_start': {
      const existingIdx = newMessages.findIndex(
        (m) => m.role === 'assistant' && isAssistantMessage(m) && m.isStreaming,
      );
      if (existingIdx === -1) {
        newMessages.push(createAssistantMessage());
        newIsStreaming = true;
      }
      break;
    }

    case 'message_update': {
      const lastIdx = newMessages.length - 1;
      const lastMsg = newMessages[lastIdx];
      if (lastMsg?.role === 'assistant' && isAssistantMessage(lastMsg) && lastMsg.isStreaming) {
        const ame = (sdkEvent as any).assistantMessageEvent;
        if (ame?.type === 'text_delta') {
          newMessages[lastIdx] = { ...lastMsg, content: lastMsg.content + ame.delta };
        } else if (ame?.type === 'thinking_delta') {
          newMessages[lastIdx] = { ...lastMsg, thinking: (lastMsg.thinking || '') + ame.delta };
        }
      }
      break;
    }

    case 'tool_execution_start': {
      const tIdx = newMessages.findIndex(
        (m) => m.role === 'assistant' && isAssistantMessage(m) && m.isStreaming,
      );
      if (tIdx !== -1) {
        const msg = newMessages[tIdx] as AssistantMessage;
        newMessages[tIdx] = {
          ...msg,
          toolCalls: [
            ...msg.toolCalls,
            {
              id: (sdkEvent as any).toolCallId,
              name: (sdkEvent as any).toolName,
              args: (sdkEvent as any).args,
              status: 'running' as const,
            },
          ],
        };
      }
      break;
    }

    case 'tool_execution_end': {
      const teIdx = newMessages.findIndex(
        (m) => m.role === 'assistant' && isAssistantMessage(m) && m.isStreaming,
      );
      if (teIdx !== -1) {
        const msg = newMessages[teIdx] as AssistantMessage;
        const toolCalls = msg.toolCalls.map((tc) =>
          tc.id === (sdkEvent as any).toolCallId
            ? {
                ...tc,
                status: ((sdkEvent as any).isError ? 'error' : 'completed') as
                  | 'error'
                  | 'completed',
                result: (sdkEvent as any).result,
                error: (sdkEvent as any).isError ? String((sdkEvent as any).result) : undefined,
              }
            : tc,
        );
        newMessages[teIdx] = { ...msg, toolCalls };
      }
      break;
    }

    case 'agent_end': {
      const sIdx = newMessages.findIndex(
        (m) => m.role === 'assistant' && isAssistantMessage(m) && m.isStreaming,
      );
      if (sIdx !== -1) {
        const msg = newMessages[sIdx] as AssistantMessage;
        newMessages[sIdx] = { ...msg, isStreaming: false };
      }
      newIsStreaming = false;

      if (newTitle === 'New Chat' && newMessages.length > 0) {
        const firstUserMsg = newMessages.find((m) => m.role === 'user');
        if (firstUserMsg) {
          newTitle =
            firstUserMsg.content.slice(0, 50) +
            (firstUserMsg.content.length > 50 ? '...' : '');
        }
      }
      break;
    }

    case 'auto_retry_start': {
      newIsStreaming = true;
      break;
    }
  }

  const newConversations = new Map(conversations);
  newConversations.set(conversationId, {
    ...conv,
    messages: newMessages,
    isStreaming: newIsStreaming,
    title: newTitle,
    updatedAt: new Date(),
  });

  return newConversations;
}

// ============================================================
// MACHINE DEFINITION
// ============================================================

export const chatMachine = setup({
  types: {
    context: {} as ChatContext,
    events: {} as ChatEvent,
  },
  actors: {
    wsTransport,
  },
  delays: {
    RECONNECT_DELAY: ({ context }) => {
      const base = 1000;
      return Math.min(base * Math.pow(2, context.reconnectAttempts), 30000);
    },
  },
  actions: {
    // --- Input ---
    setInput: assign({
      inputText: ({ event }) => (event.type === 'SET_INPUT' ? event.text : ''),
    }),
    clearInput: assign({ inputText: '' }),

    // --- Connection ---
    incrementReconnectAttempts: assign({
      reconnectAttempts: ({ context }) => context.reconnectAttempts + 1,
    }),
    resetReconnectAttempts: assign({ reconnectAttempts: 0 }),

    // --- Conversations ---
    addConversation: assign({
      conversations: ({ context, event }) => {
        if (event.type !== 'CONVERSATION_CREATED') return context.conversations;
        const summary = event.conversation;
        const conversation: Conversation = {
          id: summary.id,
          title: summary.title,
          messages: [],
          agent: summary.agent || null,
          isStreaming: false,
          createdAt: new Date(summary.createdAt),
          updatedAt: new Date(),
        };
        const newMap = new Map(context.conversations);
        newMap.set(summary.id, conversation);
        return newMap;
      },
      activeConversationId: ({ context, event }) => {
        if (event.type !== 'CONVERSATION_CREATED') return context.activeConversationId;
        return event.conversation.id;
      },
    }),

    removeConversation: assign({
      conversations: ({ context, event }) => {
        if (event.type !== 'CONVERSATION_DISPOSED') return context.conversations;
        const newMap = new Map(context.conversations);
        newMap.delete(event.conversationId);
        return newMap;
      },
      activeConversationId: ({ context, event }) => {
        if (event.type !== 'CONVERSATION_DISPOSED') return context.activeConversationId;
        return context.activeConversationId === event.conversationId
          ? null
          : context.activeConversationId;
      },
    }),

    restoreConversations: assign({
      conversations: ({ context, event }) => {
        if (event.type !== 'CONVERSATIONS_LIST') return context.conversations;
        const existingMap = new Map(context.conversations);
        const newMap = new Map<string, Conversation>();
        for (const summary of event.conversations) {
          const existing = existingMap.get(summary.id);
          if (existing) {
            newMap.set(summary.id, existing);
          } else {
            newMap.set(summary.id, {
              id: summary.id,
              title: summary.title,
              messages: [],
              agent: summary.agent || null,
              isStreaming: false,
              createdAt: new Date(summary.createdAt),
              updatedAt: new Date(),
            });
          }
        }
        return newMap;
      },
      activeConversationId: ({ context, event }) => {
        if (event.type !== 'CONVERSATIONS_LIST') return context.activeConversationId;
        if (context.activeConversationId) return context.activeConversationId;
        const convs = event.conversations;
        return convs.length > 0 ? convs[convs.length - 1].id : null;
      },
    }),

    switchActiveConversation: assign({
      activeConversationId: ({ event }) =>
        event.type === 'SWITCH_CONVERSATION' ? event.conversationId : '',
    }),

    updateConversationAgent: assign({
      conversations: ({ context, event }) => {
        if (event.type !== 'CONVERSATION_UPDATED') return context.conversations;
        const newMap = new Map(context.conversations);
        const conv = newMap.get(event.conversationId);
        if (conv) {
          newMap.set(event.conversationId, { ...conv, agent: event.agent });
        }
        return newMap;
      },
    }),

    // --- Optimistic user message append ---
    addUserMessage: assign({
      conversations: ({ context, event }) => {
        if (event.type !== 'SEND_MESSAGE') return context.conversations;
        const convId = context.activeConversationId;
        if (!convId) return context.conversations;
        const conv = context.conversations.get(convId);
        if (!conv) return context.conversations;
        const newMessages = [...conv.messages, createUserMessage(event.text, event.images)];
        const newMap = new Map(context.conversations);
        newMap.set(convId, { ...conv, messages: newMessages, updatedAt: new Date() });
        return newMap;
      },
      inputText: '',
    }),

    // --- SDK events ---
    handleSdkEvent: assign({
      conversations: ({ context, event }) => {
        if (event.type !== 'SDK_EVENT') return context.conversations;
        return applySdkEvent(context.conversations, event.conversationId, event.event);
      },
    }),

    // --- Agents ---
    setAgents: assign({
      agents: ({ event }) => (event.type === 'AGENTS_LIST' ? event.agents : []),
    }),

    // --- History ---
    setSessions: assign({
      sessions: ({ event }) => (event.type === 'HISTORY_LOADED' ? event.sessions : []),
    }),

    // --- Error ---
    setError: assign({
      error: ({ event }) => (event.type === 'ERROR' ? event.message : null),
    }),
    clearError: assign({ error: null }),

    // --- Forward to server (needs context for conversationId) ---
    forwardSendMessage: sendTo('wsTransport', ({ context, event }) => {
      if (event.type !== 'SEND_MESSAGE') {
        return { type: 'TRANSPORT_SEND', payload: { type: 'SEND_MESSAGE', conversationId: '', text: '' } };
      }
      return {
        type: 'TRANSPORT_SEND',
        payload: {
          type: 'SEND_MESSAGE',
          conversationId: context.activeConversationId!,
          text: event.text,
          images: event.images,
        },
      };
    }),
    forwardAbort: sendTo('wsTransport', ({ context }) => ({
      type: 'TRANSPORT_SEND',
      payload: {
        type: 'ABORT',
        conversationId: context.activeConversationId!,
      },
    })),

    // Forwarders for events that don't need context
    forwardCreateConversation: sendTo('wsTransport', ({ event }) => ({
      type: 'TRANSPORT_SEND',
      payload: event.type === 'CREATE_CONVERSATION'
        ? { type: 'CREATE_CONVERSATION', agent: event.agent }
        : { type: 'CREATE_CONVERSATION' },
    })),
    forwardDisposeConversation: sendTo('wsTransport', ({ event }) => ({
      type: 'TRANSPORT_SEND',
      payload: event.type === 'DISPOSE_CONVERSATION'
        ? { type: 'DISPOSE_CONVERSATION', conversationId: event.conversationId }
        : { type: 'DISPOSE_CONVERSATION', conversationId: '' },
    })),
    forwardSwitchConversation: sendTo('wsTransport', ({ event }) => ({
      type: 'TRANSPORT_SEND',
      payload: event.type === 'SWITCH_CONVERSATION'
        ? { type: 'SWITCH_CONVERSATION', conversationId: event.conversationId }
        : { type: 'SWITCH_CONVERSATION', conversationId: '' },
    })),
    forwardSetAgent: sendTo('wsTransport', ({ event }) => ({
      type: 'TRANSPORT_SEND',
      payload: event.type === 'SET_AGENT'
        ? { type: 'SET_AGENT', conversationId: event.conversationId, agent: event.agent }
        : { type: 'SET_AGENT', conversationId: '', agent: null },
    })),
    forwardListAgents: sendTo('wsTransport', () => ({
      type: 'TRANSPORT_SEND',
      payload: { type: 'LIST_AGENTS' },
    })),
    forwardLoadHistory: sendTo('wsTransport', () => ({
      type: 'TRANSPORT_SEND',
      payload: { type: 'LOAD_HISTORY' },
    })),
  },
  guards: {
    hasInput: ({ context }) => context.inputText.trim().length > 0,
    hasActiveConversation: ({ context }) => context.activeConversationId !== null,
    canRetry: ({ context }) => context.reconnectAttempts < context.maxReconnectAttempts,
    hasConversation: ({ context, event }) => {
      if (event.type === 'SWITCH_CONVERSATION' || event.type === 'DISPOSE_CONVERSATION') {
        return context.conversations.has(event.conversationId);
      }
      return false;
    },
    isAgentEnd: ({ event }) => {
      if (event.type !== 'SDK_EVENT') return false;
      return event.event.type === 'agent_end';
    },
    isNotAgentEnd: ({ event }) => {
      if (event.type !== 'SDK_EVENT') return true;
      return event.event.type !== 'agent_end';
    },
  },
}).createMachine({
  id: 'chat',
  initial: 'disconnected',
  context: {
    url: 'ws://localhost:8080',
    reconnectAttempts: 0,
    maxReconnectAttempts: 10,
    conversations: new Map(),
    activeConversationId: null,
    agents: [],
    sessions: [],
    inputText: '',
    error: null,
  },
  states: {
    // --------------------------------------------------------
    // DISCONNECTED — auto-reconnect with exponential backoff
    // --------------------------------------------------------
    disconnected: {
      on: {
        CONNECT: 'online',
      },
      after: {
        RECONNECT_DELAY: {
          guard: 'canRetry',
          target: 'online',
          actions: ['incrementReconnectAttempts'],
        },
      },
    },

    // --------------------------------------------------------
    // ONLINE — parent state that keeps wsTransport alive
    // across connecting → idle → streaming transitions
    // --------------------------------------------------------
    online: {
      invoke: {
        src: 'wsTransport',
        id: 'wsTransport',
        input: ({ context }) => ({ url: context.url }),
      },
      on: {
        TRANSPORT_CLOSE: {
          target: 'disconnected',
        },
        // --- Server events handled in ANY online sub-state ---
        CONVERSATION_CREATED: { actions: ['addConversation'] },
        CONVERSATION_DISPOSED: { actions: ['removeConversation'] },
        CONVERSATIONS_LIST: { actions: ['restoreConversations'] },
        CONVERSATION_UPDATED: { actions: ['updateConversationAgent'] },
        AGENTS_LIST: { actions: ['setAgents'] },
        HISTORY_LOADED: { actions: ['setSessions'] },
        ERROR: { actions: ['setError'] },
        // --- Client actions available in ANY online sub-state ---
        SET_INPUT: { actions: ['setInput'] },
        CLEAR_INPUT: { actions: ['clearInput'] },
        CLEAR_ERROR: { actions: ['clearError'] },
        CREATE_CONVERSATION: {
          actions: ['forwardCreateConversation'],
        },
        DISPOSE_CONVERSATION: {
          guard: 'hasConversation',
          actions: ['forwardDisposeConversation'],
        },
        SWITCH_CONVERSATION: {
          guard: 'hasConversation',
          actions: ['switchActiveConversation', 'forwardSwitchConversation'],
        },
        SET_AGENT: {
          actions: ['forwardSetAgent'],
        },
        LIST_AGENTS: {
          actions: ['forwardListAgents'],
        },
        LOAD_HISTORY: {
          actions: ['forwardLoadHistory'],
        },
        DISCONNECT: 'disconnected',
      },
      initial: 'connecting',
      states: {
        // ------------------------------------------------
        // CONNECTING — waiting for WebSocket to open
        // ------------------------------------------------
        connecting: {
          on: {
            TRANSPORT_OPEN: {
              target: 'idle',
              actions: ['resetReconnectAttempts'],
            },
          },
        },

        // ------------------------------------------------
        // IDLE — connected, no active response
        // ------------------------------------------------
        idle: {
          on: {
            SEND_MESSAGE: {
              guard: 'hasActiveConversation',
              actions: ['addUserMessage', 'forwardSendMessage'],
              target: 'streaming',
            },
          },
        },

        // ------------------------------------------------
        // STREAMING — response in progress
        // ------------------------------------------------
        streaming: {
          on: {
            SDK_EVENT: [
              {
                guard: 'isAgentEnd',
                actions: ['handleSdkEvent'],
                target: 'idle',
              },
              {
                guard: 'isNotAgentEnd',
                actions: ['handleSdkEvent'],
              },
            ],
            SEND_MESSAGE: {
              guard: 'hasActiveConversation',
              actions: ['addUserMessage', 'forwardSendMessage'],
            },
            ABORT: {
              actions: ['forwardAbort'],
              target: 'idle',
            },
          },
        },
      },
    },
  },
});
