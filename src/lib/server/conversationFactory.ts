/**
 * Conversation Factory
 *
 * Domain types, WebSocket utilities, and context construction helpers
 * for managing conversations on the server.
 *
 * Extracted from sessionManagerMachine — no XState dependency except
 * the SessionManagerContext type import (compile-time only).
 */

import type { WebSocket } from 'ws';
import type { AgentSession } from '@mariozechner/pi-coding-agent';
import type { ServerMessage } from '$lib/shared/types';

// ============================================================
// DOMAIN TYPES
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

// Context type is defined here for use by the factory functions.
// The machine imports this to use as its own context type.
export interface SessionManagerContext {
  conversations: Map<string, Conversation>;
  clients: Map<string, Client>;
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
 * Register a new conversation, update client's active id,
 * clear pending state. Returns new context.
 */
export function registerConversation(
  context: SessionManagerContext,
  id: string,
  session: AgentSession,
  title: string,
  agent: string | null,
): SessionManagerContext {
  if (!context.pending?.clientId) {
    console.error('[ConversationFactory] No pending client');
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
export function sendErrorAndClearPending(context: SessionManagerContext, error: unknown): SessionManagerContext {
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
