/**
 * Conversation Factory
 *
 * Domain types, WebSocket utilities, and context construction helpers
 * for the server-side session router.
 *
 * The Conversation type is gone — conversationMachine IS the conversation.
 * This file provides the router's context shape and pure helpers.
 */

import type { WebSocket } from 'ws';
import type { ActorRefFrom } from 'xstate';
import type { ServerMessage } from '$lib/shared/types';
import type { DisplayMessage } from '$lib/shared/types/conversation';
import type { conversationMachine } from './machines/conversationMachine';

// ============================================================
// DOMAIN TYPES
// ============================================================

export interface Client {
  ws: WebSocket;
  activeConversationId: string | null;
}

/** Router context — holds client connections and child actor references. */
export interface SessionRouterContext {
  clients: Map<string, Client>;
  conversationActors: Map<string, ActorRefFrom<typeof conversationMachine>>;
  maxConversations: number;
  pending: {
    clientId: string | null;
    agent: string | null;
    sessionPath: string | null;
  } | null;
}

// ============================================================
// WEBSOCKET UTILITIES
// ============================================================

/**
 * Broadcast a message to a specific set of clients.
 */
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

/**
 * Send a message to a single client.
 */
export function sendToClient(client: Client, message: ServerMessage): void {
  if (client.ws.readyState === 1) {
    client.ws.send(JSON.stringify(message));
  }
}

// ============================================================
// LOOKUP HELPERS
// ============================================================

/**
 * Find the client whose activeConversationId matches the given id.
 */
export function findClientForConversation(
  clients: Map<string, Client>,
  conversationId: string,
): Client | null {
  for (const [, client] of clients) {
    if (client.activeConversationId === conversationId) return client;
  }
  return null;
}

// ============================================================
// SPAWN HELPERS
// ============================================================

/**
 * Build a broadcastFn that reads the latest clients map from self's snapshot.
 * Call inside an assign action where `self` is available.
 */
export function createBroadcastFn(
  self: { getSnapshot: () => { context: SessionRouterContext } },
): (_clientIds: Set<string>, message: ServerMessage) => void {
  return (_clientIds: Set<string>, message: ServerMessage) => {
    const { clients } = self.getSnapshot().context;
    broadcastToClients(clients, _clientIds, message);
  };
}

/**
 * Update router context maps after spawning a conversation child actor.
 * Returns a partial context with updated conversationActors, clients, and cleared pending.
 */
export function patchAfterSpawn(
  context: SessionRouterContext,
  childId: string,
  childRef: ActorRefFrom<typeof conversationMachine>,
  clientId: string,
): Partial<SessionRouterContext> & { pending: null } {
  const newActors = new Map(context.conversationActors);
  newActors.set(childId, childRef);

  const client = context.clients.get(clientId);
  const newClients = new Map(context.clients);
  if (client) {
    newClients.set(clientId, { ...client, activeConversationId: childId });
  }

  return {
    conversationActors: newActors,
    clients: newClients,
    pending: null,
  };
}

/**
 * Build a CONVERSATION_CREATED message from a child actor snapshot.
 */
export function buildConversationCreatedMessage(
  ref: ActorRefFrom<typeof conversationMachine>,
): ServerMessage {
  const snap = ref.getSnapshot();
  return {
    type: 'CONVERSATION_CREATED',
    conversation: {
      id: snap.context.id,
      title: snap.context.title,
      createdAt: snap.context.createdAt.toISOString(),
      agent: snap.context.agent || undefined,
    },
  };
}

/**
 * Build a SESSION_RESUMED message from a child actor snapshot + display messages.
 */
export function buildSessionResumedMessage(
  ref: ActorRefFrom<typeof conversationMachine>,
  displayMessages: DisplayMessage[],
): ServerMessage {
  const snap = ref.getSnapshot();
  return {
    type: 'SESSION_RESUMED',
    conversation: {
      id: snap.context.id,
      title: snap.context.title,
      createdAt: snap.context.createdAt.toISOString(),
      agent: snap.context.agent || undefined,
    },
    messages: displayMessages,
  };
}

/**
 * Send the appropriate notification message to the client that owns
 * the given conversation. Used after spawning a child actor.
 */
export function notifySpawnedClient(
  clients: Map<string, Client>,
  conversationActors: Map<string, ActorRefFrom<typeof conversationMachine>>,
  spawnId: string,
  message: ServerMessage,
): void {
  const client = findClientForConversation(clients, spawnId);
  if (!client) return;
  sendToClient(client, message);
}

// ============================================================
// CONTEXT CONSTRUCTION HELPERS
// ============================================================

/**
 * Send error to pending client and clear pending state.
 */
export function sendErrorAndClearPending(context: SessionRouterContext, error: unknown): SessionRouterContext {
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
