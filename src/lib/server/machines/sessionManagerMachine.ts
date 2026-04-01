/**
 * Session Manager Machine
 *
 * Core orchestration machine that manages SDK sessions and client connections.
 *
 * Agent switching is metadata-only — no session disposal.
 * Agent system prompts are injected per-turn via the before_agent_start extension hook,
 * matching the pattern used in the multi-agent extension.
 *
 * Design rules enforced:
 *   - All state changes through assign() (pure)
 *   - All side effects in plain actions (impure)
 *   - No global mutable state
 *   - No in-place mutation of context objects
 */

import { setup, assign, fromPromise } from 'xstate';
import {
  createAgentSession,
  SessionManager as PiSessionManager,
  AuthStorage,
  ModelRegistry,
  DefaultResourceLoader,
  type AgentSession,
  type ExtensionAPI,
  type BeforeAgentStartEvent,
} from '@mariozechner/pi-coding-agent';
import type { WebSocket } from 'ws';
import type { ServerMessage, ConversationSummary, SdkEvent } from '$lib/shared/types';
import { loadAgentSystemPromptByName } from '$lib/server/agents';

// ============================================================
// TYPES
// ============================================================

export interface Conversation {
  id: string;
  session: AgentSession;
  title: string;
  clientIds: Set<string>;
  agent: string | null;
  createdAt: Date;
}

export interface Client {
  ws: WebSocket;
  activeConversationId: string | null;
}

/**
 * Mutable agent ref stored outside the session object.
 * Keyed by AgentSession identity — no `as any` escape hatch on the session.
 */
const sessionAgentRefs = new WeakMap<AgentSession, { current: string | null }>();

export interface SessionManagerContext {
  conversations: Map<string, Conversation>;
  clients: Map<string, Client>;
  maxConversations: number;
  pendingClientId: string | null;
  pendingAgent: string | null;
}

export type SessionManagerEvent =
  | { type: 'CLIENT_CONNECTED'; clientId: string; ws: WebSocket }
  | { type: 'CLIENT_DISCONNECTED'; clientId: string }
  | { type: 'CREATE_CONVERSATION'; clientId: string; agent?: string }
  | { type: 'DISPOSE_CONVERSATION'; conversationId: string }
  | { type: 'SEND_MESSAGE'; conversationId: string; text: string; images?: import('$lib/shared/types').ImageContent[] }
  | { type: 'ABORT'; conversationId: string }
  | { type: 'SWITCH_CONVERSATION'; conversationId: string; clientId: string }
  | { type: 'SET_AGENT'; conversationId: string; agent: string | null };

// ============================================================
// HELPERS (pure — no side effects)
// ============================================================

export function broadcastToClients(
  clients: Map<string, Client>,
  clientIds: Set<string>,
  message: ServerMessage,
): void {
  const payload = JSON.stringify(message);
  clientIds.forEach((clientId) => {
    const client = clients.get(clientId);
    if (client && client.ws.readyState === 1) {
      client.ws.send(payload);
    }
  });
}

export function sendToClient(client: Client, message: ServerMessage): void {
  if (client.ws.readyState === 1) {
    client.ws.send(JSON.stringify(message));
  }
}

// ============================================================
// SESSION CREATION
// ============================================================

/**
 * Create an SDK session with an optional agent.
 *
 * The agent's system prompt is injected via before_agent_start extension,
 * NOT via systemPromptOverride. This means:
 *   - The session is never destroyed when switching agents
 *   - The agent's personality takes effect on the NEXT turn
 *   - Conversation history is fully preserved
 *
 * The mutable agentRef is stored in a WeakMap keyed by session,
 * avoiding `(session as any)._araAgentRef`.
 */
async function createSdkSession(agentName?: string | null): Promise<AgentSession> {
  const agentRef = { current: agentName ?? null };

  const agentExtensionFactory = (pi: ExtensionAPI): void => {
    pi.on('before_agent_start', (event: BeforeAgentStartEvent) => {
      const currentAgent = agentRef.current;

      if (!currentAgent) {
        return {};
      }

      const systemPrompt = loadAgentSystemPromptByName(currentAgent, process.cwd());
      if (!systemPrompt) {
        console.warn(`[SessionManager] Agent "${currentAgent}" has no SYSTEM.md, using default`);
        return {};
      }

      console.log(
        `[SessionManager] Injecting agent "${currentAgent}" system prompt (${systemPrompt.length} chars)`,
      );

      return {
        systemPrompt: `${event.systemPrompt}\n\n---\n\n# Agent: ${currentAgent}\n\n${systemPrompt}`,
      };
    });
  };

  const loader = new DefaultResourceLoader({
    cwd: process.cwd(),
    extensionFactories: [agentExtensionFactory],
  });
  await loader.reload();

  const { session } = await createAgentSession({
    sessionManager: PiSessionManager.inMemory(),
    authStorage: AuthStorage.create(),
    modelRegistry: new ModelRegistry(AuthStorage.create()),
    resourceLoader: loader,
  });

  // Store the agentRef in the WeakMap — no `as any` on session
  sessionAgentRefs.set(session, agentRef);

  return session;
}

/**
 * Update the agent for an existing session without recreating it.
 */
function updateSessionAgent(session: AgentSession, agentName: string | null): void {
  const agentRef = sessionAgentRefs.get(session);
  if (agentRef) {
    agentRef.current = agentName;
    console.log(`[SessionManager] Updated session agent ref to "${agentName}"`);
  }
}

/**
 * Subscribe a session's SDK events to the broadcast pipeline.
 * Called as a side effect (not inside assign).
 */
function subscribeSessionEvents(
  session: AgentSession,
  conversationId: string,
  conversations: Map<string, Conversation>,
  clients: Map<string, Client>,
): void {
  session.subscribe((sdkEvent) => {
    const conv = conversations.get(conversationId);
    if (conv) {
      if (sdkEvent.type === 'auto_retry_start') {
        console.log('[SessionManager] Retry:', (sdkEvent as { errorMessage?: string }).errorMessage);
      }
      if (sdkEvent.type === 'auto_retry_end') {
        const retryEvent = sdkEvent as { success?: boolean; finalError?: string };
        if (!retryEvent.success) {
          const errorMsg = retryEvent.finalError || 'Request failed';
          console.error('[SessionManager] Failed:', errorMsg);
          broadcastToClients(clients, conv.clientIds, {
            type: 'ERROR',
            message: errorMsg,
            conversationId,
            code: 'API_ERROR',
          });
        }
      }
      broadcastToClients(clients, conv.clientIds, {
        type: 'SDK_EVENT',
        conversationId,
        event: sdkEvent as SdkEvent,
      });
    }
  });
}

// ============================================================
// MACHINE DEFINITION
// ============================================================

export const sessionManagerMachine = setup({
  types: {
    context: {} as SessionManagerContext,
    events: {} as SessionManagerEvent,
  },
  actors: {
    createSdkSession: fromPromise(({ input }: { input: { agent?: string } }) =>
      createSdkSession(input.agent),
    ),
  },
  actions: {
    // ===========================================================
    // CLIENT_CONNECTED — pure assign + separate side effect
    // ===========================================================

    assignClientConnected: assign(({ context, event }) => {
      if (event.type !== 'CLIENT_CONNECTED') return context;

      const newClients = new Map(context.clients);
      newClients.set(event.clientId, {
        ws: event.ws,
        activeConversationId: null,
      });

      // Immutable: create new Sets for each conversation's clientIds
      const newConversations = new Map(context.conversations);
      for (const [id, conv] of newConversations) {
        newConversations.set(id, {
          ...conv,
          clientIds: new Set([...conv.clientIds, event.clientId]),
        });
      }

      return { ...context, clients: newClients, conversations: newConversations };
    }),

    effectClientConnected: ({ context, event }) => {
      if (event.type !== 'CLIENT_CONNECTED') return;
      console.log(`[SessionManager] Client connected: ${event.clientId}`);

      if (context.conversations.size > 0) {
        const client = context.clients.get(event.clientId);
        if (!client) return;

        const summaries: ConversationSummary[] = [];
        context.conversations.forEach((conv) => {
          summaries.push({
            id: conv.id,
            title: conv.title,
            createdAt: conv.createdAt.toISOString(),
            agent: conv.agent || undefined,
          });
        });
        sendToClient(client, {
          type: 'CONVERSATIONS_LIST',
          conversations: summaries,
        });
        console.log(
          `[SessionManager] Sent ${summaries.length} existing conversations to client ${event.clientId}`,
        );
      }
    },

    // ===========================================================
    // CLIENT_DISCONNECTED — pure assign + separate side effect
    // ===========================================================

    assignClientDisconnected: assign(({ context, event }) => {
      if (event.type !== 'CLIENT_DISCONNECTED') return context;

      const newClients = new Map(context.clients);
      newClients.delete(event.clientId);

      // Immutable: create new Sets without the disconnected client
      const newConversations = new Map(context.conversations);
      for (const [id, conv] of newConversations) {
        if (conv.clientIds.has(event.clientId)) {
          const newClientIds = new Set(conv.clientIds);
          newClientIds.delete(event.clientId);
          newConversations.set(id, { ...conv, clientIds: newClientIds });
        }
      }

      return { ...context, clients: newClients, conversations: newConversations };
    }),

    effectClientDisconnected: ({ event }) => {
      if (event.type !== 'CLIENT_DISCONNECTED') return;
      console.log(`[SessionManager] Client disconnected: ${event.clientId}`);
    },

    // ===========================================================
    // CREATE_CONVERSATION — pure assign only
    // ===========================================================

    assignPendingClient: assign(({ context, event }) => {
      if (event.type !== 'CREATE_CONVERSATION') return context;
      return {
        ...context,
        pendingClientId: event.clientId,
        pendingAgent: event.agent ?? null,
      };
    }),

    // ===========================================================
    // DISPOSE_CONVERSATION — pure assign + side effects
    // ===========================================================

    assignDisposeConversation: assign(({ context, event }) => {
      if (event.type !== 'DISPOSE_CONVERSATION') return context;
      const conv = context.conversations.get(event.conversationId);
      if (!conv) return context;

      const newConversations = new Map(context.conversations);
      newConversations.delete(event.conversationId);
      return { ...context, conversations: newConversations };
    }),

    effectDisposeConversation: ({ context, event }) => {
      if (event.type !== 'DISPOSE_CONVERSATION') return;
      const conv = context.conversations.get(event.conversationId);
      if (!conv) return;

      conv.session.dispose();
      broadcastToClients(context.clients, conv.clientIds, {
        type: 'CONVERSATION_DISPOSED',
        conversationId: event.conversationId,
      });
      console.log(`[SessionManager] Conversation disposed: ${event.conversationId}`);
    },

    // ===========================================================
    // SEND_MESSAGE — side effect only (no context mutation)
    // ===========================================================

    effectSendMessage: ({ context, event }) => {
      if (event.type !== 'SEND_MESSAGE') return;
      const conv = context.conversations.get(event.conversationId);
      if (conv && !conv.session.isStreaming) {
        console.log(
          `[SessionManager] Sending message to ${event.conversationId}${conv.agent ? ` (agent: ${conv.agent})` : ''}`,
        );
        conv.session.prompt(event.text, { images: event.images });
      }
    },

    // ===========================================================
    // ABORT — side effect only (no context mutation)
    // ===========================================================

    effectAbort: ({ context, event }) => {
      if (event.type !== 'ABORT') return;
      const conv = context.conversations.get(event.conversationId);
      if (conv) {
        console.log(`[SessionManager] Aborting ${event.conversationId}`);
        conv.session.abort();
      }
    },

    // ===========================================================
    // SWITCH_CONVERSATION — pure assign + side effect
    // ===========================================================

    assignSwitchConversation: assign(({ context, event }) => {
      if (event.type !== 'SWITCH_CONVERSATION') return context;

      const conv = context.conversations.get(event.conversationId);
      const client = context.clients.get(event.clientId);
      if (!conv || !client) return context;

      const newClientIds = new Set([...conv.clientIds, event.clientId]);
      const newConversations = new Map(context.conversations);
      newConversations.set(event.conversationId, { ...conv, clientIds: newClientIds });

      const newClients = new Map(context.clients);
      newClients.set(event.clientId, {
        ...client,
        activeConversationId: event.conversationId,
      });

      return { ...context, conversations: newConversations, clients: newClients };
    }),

    effectSwitchConversation: ({ event }) => {
      if (event.type !== 'SWITCH_CONVERSATION') return;
      console.log(
        `[SessionManager] Client ${event.clientId} switched to ${event.conversationId}`,
      );
    },

    // ===========================================================
    // SET_AGENT — pure assign + side effects
    // ===========================================================

    assignSetAgent: assign(({ context, event }) => {
      if (event.type !== 'SET_AGENT') return context;
      const conv = context.conversations.get(event.conversationId);
      if (!conv) return context;

      const newConversations = new Map(context.conversations);
      newConversations.set(event.conversationId, { ...conv, agent: event.agent });

      return { ...context, conversations: newConversations };
    }),

    effectSetAgent: ({ context, event }) => {
      if (event.type !== 'SET_AGENT') return;
      const conv = context.conversations.get(event.conversationId);
      if (!conv) return;

      console.log(
        `[SessionManager] Setting agent from "${conv.agent}" to "${event.agent}" for ${event.conversationId}`,
      );

      updateSessionAgent(conv.session, event.agent);

      broadcastToClients(context.clients, conv.clientIds, {
        type: 'CONVERSATION_UPDATED',
        conversationId: event.conversationId,
        agent: event.agent,
      });

      console.log(
        `[SessionManager] Agent set to "${event.agent}" for ${event.conversationId} — takes effect on next message`,
      );
    },
  },
  guards: {
    belowMaxConversations: ({ context }) => context.conversations.size < context.maxConversations,
    conversationExists: ({ context, event }) => {
      if (
        event.type === 'DISPOSE_CONVERSATION' ||
        event.type === 'SEND_MESSAGE' ||
        event.type === 'ABORT' ||
        event.type === 'SWITCH_CONVERSATION' ||
        event.type === 'SET_AGENT'
      ) {
        return context.conversations.has(event.conversationId);
      }
      return false;
    },
  },
}).createMachine({
  id: 'session-manager',
  initial: 'ready',
  context: {
    conversations: new Map(),
    clients: new Map(),
    maxConversations: 20,
    pendingClientId: null,
    pendingAgent: null,
  },
  states: {
    ready: {
      on: {
        CLIENT_CONNECTED: {
          actions: ['assignClientConnected', 'effectClientConnected'],
        },
        CLIENT_DISCONNECTED: {
          actions: ['assignClientDisconnected', 'effectClientDisconnected'],
        },
        CREATE_CONVERSATION: {
          guard: 'belowMaxConversations',
          target: 'creatingConversation',
          actions: ['assignPendingClient'],
        },
        DISPOSE_CONVERSATION: {
          guard: 'conversationExists',
          actions: ['effectDisposeConversation', 'assignDisposeConversation'],
        },
        SEND_MESSAGE: {
          guard: 'conversationExists',
          actions: ['effectSendMessage'],
        },
        ABORT: {
          guard: 'conversationExists',
          actions: ['effectAbort'],
        },
        SWITCH_CONVERSATION: {
          guard: 'conversationExists',
          actions: ['assignSwitchConversation', 'effectSwitchConversation'],
        },
        SET_AGENT: {
          guard: 'conversationExists',
          actions: ['assignSetAgent', 'effectSetAgent'],
        },
      },
    },
    creatingConversation: {
      invoke: {
        src: 'createSdkSession',
        input: ({ context }) => ({ agent: context.pendingAgent ?? undefined }),
        onDone: {
          target: 'ready',
          actions: [
            // Inline actions for invoke onDone — event is { type: 'xstate.done.actor.*', output: ... }
            // We use inline actions here because setup() action types only include
            // SessionManagerEvent, not XState's internal invoke events.
            assign(({ context, event }: { context: SessionManagerContext; event: any }) => {
              const session: AgentSession = event.output;
              const clientId = context.pendingClientId;

              if (!clientId) {
                console.error('[SessionManager] No pending client for conversation creation');
                return { ...context, pendingClientId: null, pendingAgent: null };
              }

              const id = crypto.randomUUID();

              const conversation: Conversation = {
                id,
                session,
                title: 'New Chat',
                clientIds: new Set([clientId]),
                agent: context.pendingAgent,
                createdAt: new Date(),
              };

              const newConversations = new Map(context.conversations);
              newConversations.set(id, conversation);

              const client = context.clients.get(clientId);
              const newClients = new Map(context.clients);
              if (client) {
                newClients.set(clientId, { ...client, activeConversationId: id });
              }

              console.log(
                `[SessionManager] Conversation created: ${id}${context.pendingAgent ? ` (agent: ${context.pendingAgent})` : ''}`,
              );

              return {
                ...context,
                conversations: newConversations,
                clients: newClients,
                pendingClientId: null,
                pendingAgent: null,
              };
            }),
            // Side effect: subscribe SDK events + send CONVERSATION_CREATED to client
            ({ context, event }: { context: SessionManagerContext; event: any }) => {
              const session: AgentSession = event.output;

              // Find the conversation we just created by matching the session
              let convId: string | null = null;
              let conv: Conversation | null = null;
              for (const [id, c] of context.conversations) {
                if (c.session === session) {
                  convId = id;
                  conv = c;
                  break;
                }
              }

              if (convId && conv) {
                subscribeSessionEvents(session, convId, context.conversations, context.clients);

                // Find the client (pendingClientId was cleared by assign, but the client's
                // activeConversationId was set, so we can look up by that)
                for (const [, client] of context.clients) {
                  if (client.activeConversationId === convId) {
                    const summary: ConversationSummary = {
                      id: conv.id,
                      title: conv.title,
                      createdAt: conv.createdAt.toISOString(),
                      agent: conv.agent || undefined,
                    };
                    sendToClient(client, {
                      type: 'CONVERSATION_CREATED',
                      conversation: summary,
                    });
                    break;
                  }
                }
              }
            },
          ],
        },
        onError: {
          target: 'ready',
          actions: [
            // Send error to pending client, then clear pending state
            ({ context, event }: { context: SessionManagerContext; event: any }) => {
              const clientId = context.pendingClientId;
              if (clientId) {
                const client = context.clients.get(clientId);
                if (client) {
                  sendToClient(client, {
                    type: 'ERROR',
                    message: `Failed to create conversation: ${String(event.error)}`,
                  });
                }
              }
            },
            assign(({ context }: { context: SessionManagerContext }) => {
              return { ...context, pendingClientId: null, pendingAgent: null };
            }),
          ],
        },
      },
    },
  },
});
