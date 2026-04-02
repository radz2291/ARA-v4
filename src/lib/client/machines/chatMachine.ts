/**
 * Chat Machine
 *
 * Owns ALL chat state: connection lifecycle, conversations, messages, streaming,
 * agents, input text. WebSocket transport runs as a fromCallback() actor invoked
 * by the `online` parent state — keeping the connection alive across
 * idle ↔ streaming transitions, and stopping it on disconnect.
 *
 * States, not flags:
 *   disconnected.idle        → fresh start, waiting for explicit CONNECT
 *   disconnected.reconnecting → auto-reconnect with exponential backoff
 *   online.connecting        → WebSocket opening
 *   online.idle              → connected, no active response
 *   online.streaming         → response in progress
 */

import { setup, assign, assertEvent, fromCallback, sendTo } from 'xstate';
import type {
  ClientMessage,
  ServerMessage,
  ConversationSummary,
  AgentInfo,
  SessionInfo,
} from '$lib/shared/types';
import type { SdkEvent, KnownSdkEvent } from '$lib/shared/types/sdk';
import { isKnownSdkEvent } from '$lib/shared/types/sdk';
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
  | { type: 'RESUME_SESSION'; sessionPath: string }
  | { type: 'BRANCH_SESSION'; conversationId: string }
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
  | { type: 'SESSION_RESUMED'; conversation: ConversationSummary; messages: import('$lib/shared/types/conversation').DisplayMessage[] }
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
    case 'SESSION_RESUMED':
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

  // Narrow to known events — unknown events are forwarded to the client
  // but don't affect conversation state.
  if (!isKnownSdkEvent(sdkEvent)) return conversations;

  return applyKnownSdkEvent(conversations, conversationId, sdkEvent);
}

function applyKnownSdkEvent(
  conversations: Map<string, Conversation>,
  conversationId: string,
  sdkEvent: KnownSdkEvent,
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
        const ame = sdkEvent.assistantMessageEvent;
        if (ame.type === 'text_delta') {
          newMessages[lastIdx] = { ...lastMsg, content: lastMsg.content + ame.delta };
        } else if (ame.type === 'thinking_delta') {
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
              id: sdkEvent.toolCallId,
              name: sdkEvent.toolName,
              args: sdkEvent.args,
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
          tc.id === sdkEvent.toolCallId
            ? {
                ...tc,
                status: (sdkEvent.isError ? 'error' : 'completed') as 'error' | 'completed',
                result: sdkEvent.result,
                error: sdkEvent.isError ? String(sdkEvent.result) : undefined,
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
      inputText: ({ event }) => {
        assertEvent(event, 'SET_INPUT');
        return event.text;
      },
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
        assertEvent(event, 'CONVERSATION_CREATED');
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
      activeConversationId: ({ event }) => {
        assertEvent(event, 'CONVERSATION_CREATED');
        return event.conversation.id;
      },
    }),

    removeConversation: assign({
      conversations: ({ context, event }) => {
        assertEvent(event, 'CONVERSATION_DISPOSED');
        const newMap = new Map(context.conversations);
        newMap.delete(event.conversationId);
        return newMap;
      },
      activeConversationId: ({ context, event }) => {
        assertEvent(event, 'CONVERSATION_DISPOSED');
        return context.activeConversationId === event.conversationId
          ? null
          : context.activeConversationId;
      },
    }),

    restoreConversations: assign({
      conversations: ({ context, event }) => {
        assertEvent(event, 'CONVERSATIONS_LIST');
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
        assertEvent(event, 'CONVERSATIONS_LIST');
        if (context.activeConversationId) return context.activeConversationId;
        const convs = event.conversations;
        return convs.length > 0 ? convs[convs.length - 1].id : null;
      },
    }),

    switchActiveConversation: assign({
      activeConversationId: ({ event }) => {
        assertEvent(event, 'SWITCH_CONVERSATION');
        return event.conversationId;
      },
    }),

    updateConversationAgent: assign({
      conversations: ({ context, event }) => {
        assertEvent(event, 'CONVERSATION_UPDATED');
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
        assertEvent(event, 'SEND_MESSAGE');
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
        assertEvent(event, 'SDK_EVENT');
        return applySdkEvent(context.conversations, event.conversationId, event.event);
      },
    }),

    // --- Agents ---
    setAgents: assign({
      agents: ({ event }) => {
        assertEvent(event, 'AGENTS_LIST');
        return event.agents;
      },
    }),

    // --- History ---
    setSessions: assign({
      sessions: ({ event }) => {
        assertEvent(event, 'HISTORY_LOADED');
        return event.sessions;
      },
    }),

    // --- Session Resume ---
    handleSessionResumed: assign({
      conversations: ({ context, event }) => {
        assertEvent(event, 'SESSION_RESUMED');
        const summary = event.conversation;
        const conversation: Conversation = {
          id: summary.id,
          title: summary.title,
          messages: event.messages,
          agent: summary.agent || null,
          isStreaming: false,
          createdAt: new Date(summary.createdAt),
          updatedAt: new Date(),
        };
        const newMap = new Map(context.conversations);
        newMap.set(summary.id, conversation);
        return newMap;
      },
      activeConversationId: ({ event }) => {
        assertEvent(event, 'SESSION_RESUMED');
        return event.conversation.id;
      },
    }),

    // --- Error ---
    setError: assign({
      error: ({ event }) => {
        assertEvent(event, 'ERROR');
        return event.message;
      },
    }),
    clearError: assign({ error: null }),
    setMaxReconnectError: assign({
      error: 'Connection lost. Click to reconnect.',
    }),

    // --- Forward to server (needs context for conversationId) ---
    forwardSendMessage: sendTo('wsTransport', ({ context, event }) => {
      assertEvent(event, 'SEND_MESSAGE');
      return {
        type: 'TRANSPORT_SEND' as const,
        payload: {
          type: 'SEND_MESSAGE' as const,
          conversationId: context.activeConversationId!,
          text: event.text,
          images: event.images,
        },
      };
    }),
    forwardAbort: sendTo('wsTransport', ({ context }) => ({
      type: 'TRANSPORT_SEND' as const,
      payload: {
        type: 'ABORT' as const,
        conversationId: context.activeConversationId!,
      },
    })),

    // Forwarders for events that don't need context
    forwardCreateConversation: sendTo('wsTransport', ({ event }) => {
      assertEvent(event, 'CREATE_CONVERSATION');
      return {
        type: 'TRANSPORT_SEND' as const,
        payload: { type: 'CREATE_CONVERSATION' as const, agent: event.agent },
      };
    }),
    forwardDisposeConversation: sendTo('wsTransport', ({ event }) => {
      assertEvent(event, 'DISPOSE_CONVERSATION');
      return {
        type: 'TRANSPORT_SEND' as const,
        payload: { type: 'DISPOSE_CONVERSATION' as const, conversationId: event.conversationId },
      };
    }),
    forwardSwitchConversation: sendTo('wsTransport', ({ event }) => {
      assertEvent(event, 'SWITCH_CONVERSATION');
      return {
        type: 'TRANSPORT_SEND' as const,
        payload: { type: 'SWITCH_CONVERSATION' as const, conversationId: event.conversationId },
      };
    }),
    forwardSetAgent: sendTo('wsTransport', ({ event }) => {
      assertEvent(event, 'SET_AGENT');
      return {
        type: 'TRANSPORT_SEND' as const,
        payload: {
          type: 'SET_AGENT' as const,
          conversationId: event.conversationId,
          agent: event.agent,
        },
      };
    }),
    forwardListAgents: sendTo('wsTransport', () => ({
      type: 'TRANSPORT_SEND' as const,
      payload: { type: 'LIST_AGENTS' as const },
    })),
    forwardLoadHistory: sendTo('wsTransport', () => ({
      type: 'TRANSPORT_SEND' as const,
      payload: { type: 'LOAD_HISTORY' as const },
    })),
    forwardResumeSession: sendTo('wsTransport', ({ event }) => {
      assertEvent(event, 'RESUME_SESSION');
      return {
        type: 'TRANSPORT_SEND' as const,
        payload: { type: 'RESUME_SESSION' as const, sessionPath: event.sessionPath },
      };
    }),
    forwardBranchSession: sendTo('wsTransport', ({ event }) => {
      assertEvent(event, 'BRANCH_SESSION');
      return {
        type: 'TRANSPORT_SEND' as const,
        payload: { type: 'BRANCH_SESSION' as const, conversationId: event.conversationId },
      };
    }),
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
    // DISCONNECTED — split into idle (fresh) vs reconnecting
    // --------------------------------------------------------
    disconnected: {
      initial: 'idle',
      states: {
        idle: {
          on: {
            CONNECT: '#chat.online',
          },
        },
        reconnecting: {
          after: {
            RECONNECT_DELAY: [
              {
                guard: 'canRetry',
                target: '#chat.online',
                actions: ['incrementReconnectAttempts'],
              },
              {
                target: 'failed',
                actions: ['setMaxReconnectError'],
              },
            ],
          },
          on: {
            CONNECT: '#chat.online',
          },
        },
        failed: {
          on: {
            CONNECT: '#chat.online',
          },
        },
      },
      on: {
        // Allow these in any disconnected sub-state
        TRANSPORT_CLOSE: { target: '.reconnecting' },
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
          target: 'disconnected.reconnecting',
        },
        // --- Server events handled in ANY online sub-state ---
        CONVERSATION_CREATED: { actions: ['addConversation'] },
        CONVERSATION_DISPOSED: { actions: ['removeConversation'] },
        CONVERSATIONS_LIST: { actions: ['restoreConversations'] },
        CONVERSATION_UPDATED: { actions: ['updateConversationAgent'] },
        AGENTS_LIST: { actions: ['setAgents'] },
        HISTORY_LOADED: { actions: ['setSessions'] },
        SESSION_RESUMED: { actions: ['handleSessionResumed'] },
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
        RESUME_SESSION: {
          actions: ['forwardResumeSession'],
        },
        BRANCH_SESSION: {
          actions: ['forwardBranchSession'],
        },
        DISCONNECT: 'disconnected.idle',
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
