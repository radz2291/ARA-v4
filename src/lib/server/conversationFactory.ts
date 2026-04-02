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
// CONTEXT CONSTRUCTION HELPERS
// ============================================================

/**
 * Update client's activeConversationId and clear pending state.
 */
export function assignClientActiveConv(
  context: SessionRouterContext,
  conversationId: string,
): SessionRouterContext {
  if (!context.pending?.clientId) {
    return { ...context, pending: null };
  }

  const clientId = context.pending.clientId;
  const client = context.clients.get(clientId);
  const newClients = new Map(context.clients);
  if (client) {
    newClients.set(clientId, { ...client, activeConversationId: conversationId });
  }

  return { ...context, clients: newClients, pending: null };
}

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
