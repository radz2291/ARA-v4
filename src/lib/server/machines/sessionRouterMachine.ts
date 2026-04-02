/**
 * Session Router Machine
 *
 * Routing-only parent that manages client connections and spawns
 * per-conversation child actors (conversationMachine).
 *
 * Does NOT own conversation state — reads from child snapshots when needed.
 * Forwards SEND_MESSAGE, ABORT, SET_AGENT to the appropriate child.
 */

import { setup, assign, fromPromise, sendTo } from 'xstate';
import type { ActorRefFrom } from 'xstate';
import type { WebSocket } from 'ws';
import type { AgentSession } from '@mariozechner/pi-coding-agent';
import type { ConversationSummary, ServerMessage } from '$lib/shared/types';
import type { AgentMessage } from '@mariozechner/pi-agent-core';
import type { DisplayMessage } from '$lib/shared/types/conversation';
import {
  createSdkSession,
  resumeSdkSession,
  branchSdkSession,
} from '$lib/server/sessionFactory';
import {
  broadcastToClients,
  sendToClient,
  findClientForConversation,
  sendErrorAndClearPending,
  type Client,
  type SessionRouterContext,
} from '$lib/server/conversationFactory';
import { sdkMessagesToDisplayMessages, deriveTitle } from '$lib/shared/displayMapper';
import {
  conversationMachine,
  type ConversationSpawnInput,
} from './conversationMachine';

// ============================================================
// TYPES
// ============================================================

export type SessionRouterEvent =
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

function getConversationSummaries(context: SessionRouterContext): ConversationSummary[] {
  const summaries: ConversationSummary[] = [];
  for (const [id, ref] of context.conversationActors) {
    const snap = ref.getSnapshot();
    summaries.push({
      id,
      title: snap.context.title,
      createdAt: snap.context.createdAt.toISOString(),
      agent: snap.context.agent || undefined,
    });
  }
  return summaries;
}

// ============================================================
// ACTORS
// ============================================================

const createSdkSessionActor = fromPromise(
  ({ input }: { input: { agent?: string } }) => createSdkSession(input.agent),
);

const resumeSdkSessionActor = fromPromise(
  ({ input }: { input: { sessionPath: string } }) => resumeSdkSession(input.sessionPath),
);

const branchSdkSessionActor = fromPromise(
  ({ input }: { input: { sourcePath: string; agent?: string | null } }) =>
    branchSdkSession(input.sourcePath, input.agent),
);

// ============================================================
// MACHINE DEFINITION
// ============================================================

export const sessionRouterMachine = setup({
  types: {
    context: {} as SessionRouterContext & {
      // Temp fields set by spawn assign, read by notify effect
      _spawnId?: string;
      _resumeMessages?: DisplayMessage[];
    },
    events: {} as SessionRouterEvent,
  },
  actors: {
    createSdkSession: createSdkSessionActor,
    resumeSdkSession: resumeSdkSessionActor,
    branchSdkSession: branchSdkSessionActor,
    conversationMachine,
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

      for (const [, ref] of context.conversationActors) {
        ref.send({ type: 'ADD_CLIENT', clientId: event.clientId });
      }

      return { ...context, clients: newClients };
    }),

    effectClientConnected: ({ context, event }) => {
      if (event.type !== 'CLIENT_CONNECTED') return;
      console.log(`[Router] Client connected: ${event.clientId}`);

      if (context.conversationActors.size > 0) {
        const client = context.clients.get(event.clientId);
        if (!client) return;
        sendToClient(client, {
          type: 'CONVERSATIONS_LIST',
          conversations: getConversationSummaries(context),
        });
      }
    },

    // ===========================================================
    // CLIENT_DISCONNECTED
    // ===========================================================

    assignClientDisconnected: assign(({ context, event }) => {
      if (event.type !== 'CLIENT_DISCONNECTED') return context;

      const newClients = new Map(context.clients);
      newClients.delete(event.clientId);

      for (const [, ref] of context.conversationActors) {
        ref.send({ type: 'REMOVE_CLIENT', clientId: event.clientId });
      }

      return { ...context, clients: newClients };
    }),

    effectClientDisconnected: ({ event }) => {
      if (event.type !== 'CLIENT_DISCONNECTED') return;
      console.log(`[Router] Client disconnected: ${event.clientId}`);
    },

    // ===========================================================
    // UNIFIED PENDING
    // ===========================================================

    assignPending: assign(({ context, event }) => {
      if (event.type === 'CREATE_CONVERSATION') {
        return {
          ...context,
          pending: { clientId: event.clientId, agent: event.agent ?? null, sessionPath: null },
        };
      }
      if (event.type === 'RESUME_SESSION') {
        return {
          ...context,
          pending: { clientId: event.clientId, agent: null, sessionPath: event.sessionPath },
        };
      }
      if (event.type === 'BRANCH_SESSION') {
        const childRef = context.conversationActors.get(event.conversationId);
        const snap = childRef?.getSnapshot();
        const sessionFile = snap?.context.session?.sessionFile;
        return {
          ...context,
          pending: {
            clientId: event.clientId,
            agent: snap?.context.agent ?? null,
            sessionPath: sessionFile ?? null,
          },
        };
      }
      return context;
    }),

    // ===========================================================
    // SPAWN: CREATE CONVERSATION
    // ===========================================================

    assignSpawnCreate: assign(({ context, event, self, spawn }: any) => {
      const { session, agentRef } = event.output as {
        session: AgentSession;
        agentRef: { current: string | null };
      };
      const id = crypto.randomUUID();
      const agent = context.pending?.agent ?? null;
      const clientId = context.pending?.clientId!;

      const broadcastFn = (_clientIds: Set<string>, message: ServerMessage) => {
        const { clients } = self.getSnapshot().context;
        broadcastToClients(clients, _clientIds, message);
      };

      const input: ConversationSpawnInput = {
        id,
        session,
        agentRef,
        agent,
        title: 'New Chat',
        clientIds: new Set([clientId]),
        createdAt: new Date(),
        broadcastFn,
      };

      const childRef = spawn(conversationMachine, {
        id: `conv-${id}`,
        input,
      });

      const newActors = new Map(context.conversationActors);
      newActors.set(id, childRef);

      const client = context.clients.get(clientId);
      const newClients = new Map(context.clients);
      if (client) {
        newClients.set(clientId, { ...client, activeConversationId: id });
      }

      console.log(`[Router] Conversation created: ${id}${agent ? ` (agent: ${agent})` : ''}`);
      return {
        ...context,
        conversationActors: newActors,
        clients: newClients,
        pending: null,
        _spawnId: id,
      };
    }),

    effectNotifyCreated: ({ context }) => {
      const id = context._spawnId;
      if (!id) return;
      const ref = context.conversationActors.get(id);
      if (!ref) return;

      const client = findClientForConversation(context.clients, id);
      if (client) {
        const snap = ref.getSnapshot();
        sendToClient(client, {
          type: 'CONVERSATION_CREATED',
          conversation: {
            id: snap.context.id,
            title: snap.context.title,
            createdAt: snap.context.createdAt.toISOString(),
            agent: snap.context.agent || undefined,
          },
        });
      }
    },

    // ===========================================================
    // SPAWN: RESUME SESSION
    // ===========================================================

    assignSpawnResume: assign(({ context, event, self, spawn }: any) => {
      const { session, agentRef, historyMessages } = event.output as {
        session: AgentSession;
        agentRef: { current: string | null };
        historyMessages: AgentMessage[];
      };

      const id = crypto.randomUUID();
      const title = deriveTitle(historyMessages);
      const clientId = context.pending?.clientId!;
      const displayMessages = sdkMessagesToDisplayMessages(historyMessages);

      const broadcastFn = (_clientIds: Set<string>, message: ServerMessage) => {
        const { clients } = self.getSnapshot().context;
        broadcastToClients(clients, _clientIds, message);
      };

      const input: ConversationSpawnInput = {
        id,
        session,
        agentRef,
        agent: null,
        title,
        clientIds: new Set([clientId]),
        createdAt: new Date(),
        displayMessages,
        broadcastFn,
      };

      const childRef = spawn(conversationMachine, {
        id: `conv-${id}`,
        input,
      });

      const newActors = new Map(context.conversationActors);
      newActors.set(id, childRef);

      const client = context.clients.get(clientId);
      const newClients = new Map(context.clients);
      if (client) {
        newClients.set(clientId, { ...client, activeConversationId: id });
      }

      console.log(`[Router] Session resumed: ${id}`);
      return {
        ...context,
        conversationActors: newActors,
        clients: newClients,
        pending: null,
        _spawnId: id,
        _resumeMessages: displayMessages,
      };
    }),

    effectNotifyResumed: ({ context }) => {
      const id = context._spawnId;
      const displayMessages = context._resumeMessages;
      if (!id || !displayMessages) return;

      const ref = context.conversationActors.get(id);
      if (!ref) return;

      const client = findClientForConversation(context.clients, id);
      if (client) {
        const snap = ref.getSnapshot();
        sendToClient(client, {
          type: 'SESSION_RESUMED',
          conversation: {
            id: snap.context.id,
            title: snap.context.title,
            createdAt: snap.context.createdAt.toISOString(),
          },
          messages: displayMessages,
        });
      }
    },

    // ===========================================================
    // SPAWN: BRANCH SESSION
    // ===========================================================

    assignSpawnBranch: assign(({ context, event, self, spawn }: any) => {
      const { session, agentRef } = event.output as {
        session: AgentSession;
        agentRef: { current: string | null };
      };
      const id = crypto.randomUUID();
      const agent = context.pending?.agent ?? null;
      const clientId = context.pending?.clientId!;

      let title = 'Branched Chat';
      if (context.pending?.sessionPath) {
        for (const [, ref] of context.conversationActors) {
          const snap = ref.getSnapshot();
          if (snap.context.session?.sessionFile === context.pending.sessionPath) {
            title = `Branch of ${snap.context.title}`;
            break;
          }
        }
      }

      const broadcastFn = (_clientIds: Set<string>, message: ServerMessage) => {
        const { clients } = self.getSnapshot().context;
        broadcastToClients(clients, _clientIds, message);
      };

      const input: ConversationSpawnInput = {
        id,
        session,
        agentRef,
        agent,
        title,
        clientIds: new Set([clientId]),
        createdAt: new Date(),
        broadcastFn,
      };

      const childRef = spawn(conversationMachine, {
        id: `conv-${id}`,
        input,
      });

      const newActors = new Map(context.conversationActors);
      newActors.set(id, childRef);

      const client = context.clients.get(clientId);
      const newClients = new Map(context.clients);
      if (client) {
        newClients.set(clientId, { ...client, activeConversationId: id });
      }

      console.log(`[Router] Session branched: ${id}`);
      return {
        ...context,
        conversationActors: newActors,
        clients: newClients,
        pending: null,
        _spawnId: id,
      };
    }),

    effectNotifyBranched: ({ context }) => {
      const id = context._spawnId;
      if (!id) return;

      const ref = context.conversationActors.get(id);
      if (!ref) return;

      const client = findClientForConversation(context.clients, id);
      if (client) {
        const snap = ref.getSnapshot();
        sendToClient(client, {
          type: 'CONVERSATION_CREATED',
          conversation: {
            id: snap.context.id,
            title: snap.context.title,
            createdAt: snap.context.createdAt.toISOString(),
            agent: snap.context.agent || undefined,
          },
        });
      }
    },

    // ===========================================================
    // DISPOSE
    // ===========================================================

    effectDispose: ({ context, event }) => {
      if (event.type !== 'DISPOSE_CONVERSATION') return;
      const ref = context.conversationActors.get(event.conversationId);
      if (!ref) return;

      const snap = ref.getSnapshot();
      broadcastToClients(context.clients, snap.context.clientIds, {
        type: 'CONVERSATION_DISPOSED',
        conversationId: event.conversationId,
      });
      console.log(`[Router] Conversation disposed: ${event.conversationId}`);

      // Tell child to clean up its SDK session
      ref.send({ type: 'DISPOSE' });
    },

    assignDispose: assign(({ context, event }) => {
      if (event.type !== 'DISPOSE_CONVERSATION') return context;
      const newActors = new Map(context.conversationActors);
      newActors.delete(event.conversationId);
      return { ...context, conversationActors: newActors };
    }),

    // ===========================================================
    // SWITCH_CONVERSATION
    // ===========================================================

    assignSwitch: assign(({ context, event }) => {
      if (event.type !== 'SWITCH_CONVERSATION') return context;

      const ref = context.conversationActors.get(event.conversationId);
      const client = context.clients.get(event.clientId);
      if (!ref || !client) return context;

      ref.send({ type: 'ADD_CLIENT', clientId: event.clientId });

      const newClients = new Map(context.clients);
      newClients.set(event.clientId, {
        ...client,
        activeConversationId: event.conversationId,
      });

      return { ...context, clients: newClients };
    }),

    // ===========================================================
    // GENERIC FORWARDER (SEND_MESSAGE, ABORT, SET_AGENT)
    // ===========================================================

    forwardToConversation: sendTo(
      ({ context, event }) => {
        const convId = (event as any).conversationId as string;
        return context.conversationActors.get(convId)!;
      },
      ({ event }) => event as any,
    ),
  },
  guards: {
    belowMaxConversations: ({ context }) => context.conversationActors.size < context.maxConversations,
    conversationExists: ({ context, event }) => {
      if (
        event.type === 'DISPOSE_CONVERSATION' ||
        event.type === 'SEND_MESSAGE' ||
        event.type === 'ABORT' ||
        event.type === 'SWITCH_CONVERSATION' ||
        event.type === 'SET_AGENT'
      ) {
        return context.conversationActors.has(event.conversationId);
      }
      return false;
    },
    branchSourceExists: ({ context, event }) => {
      if (event.type !== 'BRANCH_SESSION') return false;
      const ref = context.conversationActors.get(event.conversationId);
      if (!ref) return false;
      return !!ref.getSnapshot().context.session?.sessionFile;
    },
  },
}).createMachine({
  id: 'session-router',
  initial: 'ready',
  context: {
    clients: new Map<string, Client>(),
    conversationActors: new Map<string, ActorRefFrom<typeof conversationMachine>>(),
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
          actions: ['assignPending'],
        },
        RESUME_SESSION: {
          target: 'resumingSession',
          actions: ['assignPending'],
        },
        BRANCH_SESSION: {
          guard: 'branchSourceExists',
          target: 'branchingSession',
          actions: ['assignPending'],
        },
        DISPOSE_CONVERSATION: {
          guard: 'conversationExists',
          actions: ['effectDispose', 'assignDispose'],
        },
        SEND_MESSAGE: {
          guard: 'conversationExists',
          actions: ['forwardToConversation'],
        },
        ABORT: {
          guard: 'conversationExists',
          actions: ['forwardToConversation'],
        },
        SWITCH_CONVERSATION: {
          guard: 'conversationExists',
          actions: ['assignSwitch'],
        },
        SET_AGENT: {
          guard: 'conversationExists',
          actions: ['forwardToConversation'],
        },
      },
    },

    creatingConversation: {
      invoke: {
        src: 'createSdkSession',
        input: ({ context }) => ({ agent: context.pending?.agent ?? undefined }),
        onDone: {
          target: 'ready',
          actions: [
            'assignSpawnCreate',
            'effectNotifyCreated',
          ],
        },
        onError: {
          target: 'ready',
          actions: [
            assign(({ context, event }) =>
              sendErrorAndClearPending(context, `Failed to create conversation: ${String(event.error)}`),
            ),
          ],
        },
      },
    },

    resumingSession: {
      invoke: {
        src: 'resumeSdkSession',
        input: ({ context }) => ({ sessionPath: context.pending!.sessionPath! }),
        onDone: {
          target: 'ready',
          actions: [
            'assignSpawnResume',
            'effectNotifyResumed',
          ],
        },
        onError: {
          target: 'ready',
          actions: [
            assign(({ context, event }) =>
              sendErrorAndClearPending(context, `Failed to resume session: ${String(event.error)}`),
            ),
          ],
        },
      },
    },

    branchingSession: {
      invoke: {
        src: 'branchSdkSession',
        input: ({ context }) => ({
          sourcePath: context.pending!.sessionPath!,
          agent: context.pending?.agent,
        }),
        onDone: {
          target: 'ready',
          actions: [
            'assignSpawnBranch',
            'effectNotifyBranched',
          ],
        },
        onError: {
          target: 'ready',
          actions: [
            assign(({ context, event }) =>
              sendErrorAndClearPending(context, `Failed to branch session: ${String(event.error)}`),
            ),
          ],
        },
      },
    },
  },
});
