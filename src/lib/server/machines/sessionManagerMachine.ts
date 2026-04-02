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

import { setup, assign, fromPromise, type ActorRefFrom } from 'xstate';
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
import type { DisplayMessage, ToolCallDisplay } from '$lib/shared/types/conversation';
import { loadAgentSystemPromptByName } from '$lib/server/agents';
import type { AgentMessage } from '@mariozechner/pi-agent-core';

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
  // Pending state for async operations (session creation, resume, branch)
  pending: {
    clientId: string | null;
    agent: string | null;
    sessionPath: string | null;
  } | null;
}

export type SessionManagerEvent =
  | { type: 'CLIENT_CONNECTED'; clientId: string; ws: WebSocket }
  | { type: 'CLIENT_DISCONNECTED'; clientId: string }
  | { type: 'CREATE_CONVERSATION'; clientId: string; agent?: string }
  | { type: 'DISPOSE_CONVERSATION'; conversationId: string }
  | { type: 'SEND_MESSAGE'; conversationId: string; text: string; images?: import('$lib/shared/types').ImageContent[] }
  | { type: 'ABORT'; conversationId: string }
  | { type: 'SWITCH_CONVERSATION'; conversationId: string; clientId: string }
  | { type: 'SET_AGENT'; conversationId: string; agent: string | null }
  | { type: 'RESUME_SESSION'; clientId: string; sessionPath: string }
  | { type: 'BRANCH_SESSION'; clientId: string; conversationId: string };

// ============================================================
// HELPERS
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

/**
 * Convert SDK messages from session history into DisplayMessage[] for the client.
 */
export function sdkMessagesToDisplayMessages(messages: AgentMessage[]): DisplayMessage[] {
  const result: DisplayMessage[] = [];

  for (const msg of messages) {
    if (msg.role === 'user') {
      const content = typeof msg.content === 'string'
        ? msg.content
        : msg.content
            .filter((c): c is { type: 'text'; text: string } => c.type === 'text')
            .map((c) => c.text)
            .join('\n');

      result.push({
        role: 'user',
        id: crypto.randomUUID(),
        content,
        timestamp: msg.timestamp,
      });
    } else if (msg.role === 'assistant') {
      let text = '';
      let thinking = '';
      const toolCalls: ToolCallDisplay[] = [];

      for (const block of msg.content) {
        if (block.type === 'text') {
          text += block.text;
        } else if (block.type === 'thinking') {
          thinking += block.thinking;
        } else if (block.type === 'toolCall') {
          toolCalls.push({
            id: block.id,
            name: block.name,
            args: block.arguments,
            status: 'completed',
          });
        }
      }

      result.push({
        role: 'assistant',
        id: crypto.randomUUID(),
        content: text,
        thinking: thinking || undefined,
        toolCalls,
        timestamp: msg.timestamp,
      });
    }
    // toolResult messages are represented inside the preceding assistant message's toolCalls
  }

  return result;
}

/**
 * Extract a title from the first user message in an SDK message list.
 */
function deriveTitle(messages: AgentMessage[]): string {
  const firstUser = messages.find(
    (m): m is Extract<typeof m, { role: 'user' }> => m.role === 'user',
  );
  if (!firstUser) return 'Resumed Chat';
  
  let text = '';
  if (typeof firstUser.content === 'string') {
    text = firstUser.content;
  } else if (Array.isArray(firstUser.content)) {
    // Content is array of blocks — extract text blocks
    text = firstUser.content
      .filter((c): c is { type: 'text'; text: string } => c.type === 'text')
      .map((c) => c.text)
      .join('\n');
  }
  
  return text.slice(0, 50) + (text.length > 50 ? '…' : '') || 'Resumed Chat';
}

// ============================================================
// SESSION CREATION
// ============================================================

/**
 * Create an SDK session with an optional agent.
 */
async function createSdkSession(agentName?: string | null): Promise<AgentSession> {
  const agentRef = { current: agentName ?? null };

  const agentExtensionFactory = (pi: ExtensionAPI): void => {
    pi.on('before_agent_start', (event: BeforeAgentStartEvent) => {
      const currentAgent = agentRef.current;
      if (!currentAgent) return {};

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
    sessionManager: PiSessionManager.create(process.cwd()),
    authStorage: AuthStorage.create(),
    modelRegistry: new ModelRegistry(AuthStorage.create()),
    resourceLoader: loader,
  });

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
 * Uses the actor's getSnapshot() to read fresh Maps on every event.
 */
function subscribeSessionEvents(
  session: AgentSession,
  conversationId: string,
  actor: ActorRefFrom<typeof sessionManagerMachine>,
): void {
  session.subscribe((sdkEvent) => {
    const { conversations, clients } = actor.getSnapshot().context;
    const conv = conversations.get(conversationId);
    if (!conv) return;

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
  });
}

/**
 * Helper: find the client whose activeConversationId matches the given id.
 */
function findClientForConversation(
  clients: Map<string, Client>,
  conversationId: string,
): Client | null {
  for (const [, client] of clients) {
    if (client.activeConversationId === conversationId) return client;
  }
  return null;
}

// ============================================================
// INLINE ACTION HELPERS
// ============================================================

/**
 * Common pattern: register a new conversation, update client's active id,
 * clear pending state. Returns new context.
 */
function registerConversation(
  context: SessionManagerContext,
  id: string,
  session: AgentSession,
  title: string,
  agent: string | null,
): SessionManagerContext {
  if (!context.pending?.clientId) {
    console.error('[SessionManager] No pending client');
    return { ...context, pending: null };
  }

  const clientId = context.pending.clientId;

  const conversation: Conversation = {
    id,
    session,
    title,
    clientIds: new Set([clientId]),
    agent,
    createdAt: new Date(),
  };

  const newConversations = new Map(context.conversations);
  newConversations.set(id, conversation);

  const client = context.clients.get(clientId);
  const newClients = new Map(context.clients);
  if (client) {
    newClients.set(clientId, { ...client, activeConversationId: id });
  }

  return {
    ...context,
    conversations: newConversations,
    clients: newClients,
    pending: null,
  };
}

/**
 * Send error to pending client and clear pending state.
 */
function sendErrorAndClearPending(context: SessionManagerContext, error: unknown): SessionManagerContext {
  if (context.pending?.clientId) {
    const client = context.clients.get(context.pending.clientId);
    if (client) {
      sendToClient(client, {
        type: 'ERROR',
        message: String(error),
      });
    }
  }
  return { ...context, pending: null };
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
    resumeSdkSession: fromPromise(async ({ input }: { input: { sessionPath: string } }) => {
      const sessionMgr = PiSessionManager.open(input.sessionPath);
      const history = sessionMgr.buildSessionContext();
      const loader = new DefaultResourceLoader({ cwd: process.cwd() });
      await loader.reload();

      const { session } = await createAgentSession({
        sessionManager: sessionMgr,
        authStorage: AuthStorage.create(),
        modelRegistry: new ModelRegistry(AuthStorage.create()),
        resourceLoader: loader,
      });

      return { session, historyMessages: history.messages };
    }),
    branchSdkSession: fromPromise(async ({ input }: { input: { sourcePath: string } }) => {
      const forked = PiSessionManager.forkFrom(input.sourcePath, process.cwd());
      const loader = new DefaultResourceLoader({ cwd: process.cwd() });
      await loader.reload();

      const { session } = await createAgentSession({
        sessionManager: forked,
        authStorage: AuthStorage.create(),
        modelRegistry: new ModelRegistry(AuthStorage.create()),
        resourceLoader: loader,
      });

      return session;
    }),
  },
  actions: {
    // ===========================================================
    // CLIENT_CONNECTED
    // ===========================================================

    assignClientConnected: assign(({ context, event }) => {
      if (event.type !== 'CLIENT_CONNECTED') return context;

      const newClients = new Map(context.clients);
      newClients.set(event.clientId, {
        ws: event.ws,
        activeConversationId: null,
      });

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
    // CLIENT_DISCONNECTED
    // ===========================================================

    assignClientDisconnected: assign(({ context, event }) => {
      if (event.type !== 'CLIENT_DISCONNECTED') return context;

      const newClients = new Map(context.clients);
      newClients.delete(event.clientId);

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
    // CREATE_CONVERSATION — store pending client
    // ===========================================================

    assignPendingClient: assign(({ context, event }) => {
      if (event.type !== 'CREATE_CONVERSATION') return context;
      return {
        ...context,
        pending: { clientId: event.clientId, agent: event.agent ?? null, sessionPath: null },
      };
    }),

    // ===========================================================
    // RESUME_SESSION — store pending resume info
    // ===========================================================

    assignPendingResume: assign(({ context, event }) => {
      if (event.type !== 'RESUME_SESSION') return context;
      return {
        ...context,
        pending: { clientId: event.clientId, agent: null, sessionPath: event.sessionPath },
      };
    }),

    // ===========================================================
    // BRANCH_SESSION — store pending branch info
    // ===========================================================

    assignPendingBranch: assign(({ context, event }) => {
      if (event.type !== 'BRANCH_SESSION') return context;
      // Find the source conversation's session file path
      const conv = context.conversations.get(event.conversationId);
      if (!conv) return context;
      const sessionFile = conv.session.sessionFile;
      if (!sessionFile) return context;
      return {
        ...context,
        pending: { clientId: event.clientId, agent: conv.agent, sessionPath: sessionFile },
      };
    }),

    // ===========================================================
    // DISPOSE_CONVERSATION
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
    // SEND_MESSAGE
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
    // ABORT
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
    // SWITCH_CONVERSATION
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
    // SET_AGENT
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
    branchSourceExists: ({ context, event }) => {
      if (event.type !== 'BRANCH_SESSION') return false;
      const conv = context.conversations.get(event.conversationId);
      return !!conv && !!conv.session.sessionFile;
    },
  },
}).createMachine({
  id: 'session-manager',
  initial: 'ready',
  context: {
    conversations: new Map(),
    clients: new Map(),
    maxConversations: 20,
    pending: null,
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
        RESUME_SESSION: {
          target: 'resumingSession',
          actions: ['assignPendingResume'],
        },
        BRANCH_SESSION: {
          guard: 'branchSourceExists',
          target: 'branchingSession',
          actions: ['assignPendingBranch'],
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

    // ===========================================================
    // CREATING CONVERSATION — async SDK session creation
    // ===========================================================
    creatingConversation: {
      invoke: {
        src: 'createSdkSession',
        input: ({ context }) => ({ agent: context.pending?.agent ?? undefined }),
        onDone: {
          target: 'ready',
          actions: [
            assign(({ context, event }: { context: SessionManagerContext; event: any }) => {
              const session: AgentSession = event.output;
              const id = crypto.randomUUID();
              console.log(
                `[SessionManager] Conversation created: ${id}${context.pending?.agent ? ` (agent: ${context.pending.agent})` : ''}`,
              );
              return registerConversation(context, id, session, 'New Chat', context.pending?.agent ?? null);
            }),
            ({ context, event, self }: { context: SessionManagerContext; event: any; self: any }) => {
              const session: AgentSession = event.output;
              // Find the newly registered conversation by matching session
              for (const [convId, conv] of context.conversations) {
                if (conv.session === session) {
                  subscribeSessionEvents(session, convId, self);
                  const client = findClientForConversation(context.clients, convId);
                  if (client) {
                    sendToClient(client, {
                      type: 'CONVERSATION_CREATED',
                      conversation: {
                        id: conv.id,
                        title: conv.title,
                        createdAt: conv.createdAt.toISOString(),
                        agent: conv.agent || undefined,
                      },
                    });
                  }
                  break;
                }
              }
            },
          ],
        },
        onError: {
          target: 'ready',
          actions: [
            assign(({ context, event }: { context: SessionManagerContext; event: any }) =>
              sendErrorAndClearPending(context, `Failed to create conversation: ${String(event.error)}`),
            ),
          ],
        },
      },
    },

    // ===========================================================
    // RESUMING SESSION — reopen a past session from disk
    // ===========================================================
    resumingSession: {
      invoke: {
        src: 'resumeSdkSession',
        input: ({ context }) => ({ sessionPath: context.pending!.sessionPath! }),
        onDone: {
          target: 'ready',
          actions: [
            assign(({ context, event }: { context: SessionManagerContext; event: any }) => {
              const { session, historyMessages } = event.output as {
                session: AgentSession;
                historyMessages: AgentMessage[];
              };
              const id = crypto.randomUUID();
              const title = deriveTitle(historyMessages);
              const newCtx = registerConversation(context, id, session, title, null);

              // Attach display messages to context temporarily for the effect action
              const displayMessages = sdkMessagesToDisplayMessages(historyMessages);
              (newCtx as any)._resumeMessages = displayMessages;

              console.log(
                `[SessionManager] Session resumed: ${id} (from ${context.pending?.sessionPath})`,
              );
              return newCtx;
            }),
            ({ context, event, self }: { context: SessionManagerContext; event: any; self: any }) => {
              const { session, historyMessages } = event.output as {
                session: AgentSession;
                historyMessages: AgentMessage[];
              };
              const displayMessages: DisplayMessage[] = (context as any)._resumeMessages;
              delete (context as any)._resumeMessages;

              // Find the newly registered conversation by matching session
              for (const [convId, conv] of context.conversations) {
                if (conv.session === session) {
                  subscribeSessionEvents(session, convId, self);

                  const client = findClientForConversation(context.clients, convId);
                  if (client) {
                    sendToClient(client, {
                      type: 'SESSION_RESUMED',
                      conversation: {
                        id: conv.id,
                        title: conv.title,
                        createdAt: conv.createdAt.toISOString(),
                      },
                      messages: displayMessages,
                    });
                  }
                  break;
                }
              }
            },
          ],
        },
        onError: {
          target: 'ready',
          actions: [
            assign(({ context, event }: { context: SessionManagerContext; event: any }) =>
              sendErrorAndClearPending(context, `Failed to resume session: ${String(event.error)}`),
            ),
          ],
        },
      },
    },

    // ===========================================================
    // BRANCHING SESSION — fork an active conversation
    // ===========================================================
    branchingSession: {
      invoke: {
        src: 'branchSdkSession',
        input: ({ context }) => ({ sourcePath: context.pending!.sessionPath! }),
        onDone: {
          target: 'ready',
          actions: [
            assign(({ context, event }: { context: SessionManagerContext; event: any }) => {
              const session: AgentSession = event.output;
              const id = crypto.randomUUID();

              // Derive title from the source conversation
              const sourceConv = [...context.conversations.values()].find(
                (c) => c.session.sessionFile === context.pending?.sessionPath,
              );
              const title = sourceConv ? `Branch of ${sourceConv.title}` : 'Branched Chat';

              console.log(`[SessionManager] Session branched: ${id}`);
              return registerConversation(context, id, session, title, context.pending?.agent ?? null);
            }),
            ({ context, event, self }: { context: SessionManagerContext; event: any; self: any }) => {
              const session: AgentSession = event.output;

              for (const [convId, conv] of context.conversations) {
                if (conv.session === session) {
                  subscribeSessionEvents(session, convId, self);

                  const client = findClientForConversation(context.clients, convId);
                  if (client) {
                    sendToClient(client, {
                      type: 'CONVERSATION_CREATED',
                      conversation: {
                        id: conv.id,
                        title: conv.title,
                        createdAt: conv.createdAt.toISOString(),
                        agent: conv.agent || undefined,
                      },
                    });
                  }
                  break;
                }
              }
            },
          ],
        },
        onError: {
          target: 'ready',
          actions: [
            assign(({ context, event }: { context: SessionManagerContext; event: any }) =>
              sendErrorAndClearPending(context, `Failed to branch session: ${String(event.error)}`),
            ),
          ],
        },
      },
    },
  },
});
