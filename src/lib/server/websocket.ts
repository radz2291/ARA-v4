/**
 * WebSocket Handler
 *
 * Handles WebSocket connections and routes messages to the SessionManagerMachine.
 */

import type { WebSocket } from 'ws';
import { createActor, type ActorRefFrom } from 'xstate';
import { sessionManagerMachine } from './machines/sessionManagerMachine';
import type { Conversation, Client } from './conversationFactory';
import { historyMachine, type SessionInfoLocal } from './machines/historyMachine';
import type { ClientMessage } from '$lib/shared/types';
import { discoverAgents } from './agents';

// Global actors
let sessionManagerActor: ActorRefFrom<typeof sessionManagerMachine> | null = null;
let historyActor: ActorRefFrom<typeof historyMachine> | null = null;

/**
 * Get or create the session manager actor.
 */
export function getSessionManager(): ActorRefFrom<typeof sessionManagerMachine> {
  if (!sessionManagerActor) {
    sessionManagerActor = createActor(sessionManagerMachine);
    sessionManagerActor.start();
    console.log('[WebSocket] SessionManagerMachine started');
  }
  return sessionManagerActor;
}

/**
 * Get or create the history actor.
 */
function getHistoryActor(): ActorRefFrom<typeof historyMachine> {
  if (!historyActor) {
    historyActor = createActor(historyMachine);
    historyActor.start();
    console.log('[WebSocket] HistoryMachine started');
  }
  return historyActor;
}

/**
 * Handle a new WebSocket connection.
 */
export function handleWebSocket(ws: WebSocket) {
  const sessionManager = getSessionManager();
  const clientId = crypto.randomUUID();

  // Register client with the machine
  sessionManager.send({
    type: 'CLIENT_CONNECTED',
    clientId,
    ws,
  });

  // Handle incoming messages
  ws.on('message', (data: Buffer) => {
    try {
      const msg: ClientMessage = JSON.parse(data.toString());
      routeMessage(clientId, msg, sessionManager);
    } catch (err) {
      console.error('[WebSocket] Failed to parse message:', err);
      ws.send(
        JSON.stringify({
          type: 'ERROR',
          message: 'Invalid message format',
        }),
      );
    }
  });

  // Handle disconnect
  ws.on('close', () => {
    sessionManager.send({
      type: 'CLIENT_DISCONNECTED',
      clientId,
    });
  });

  // Handle errors
  ws.on('error', (error) => {
    console.error(`[WebSocket] Error for client ${clientId}:`, error);
    sessionManager.send({
      type: 'CLIENT_DISCONNECTED',
      clientId,
    });
  });
}

/**
 * Route client messages to the appropriate machine events.
 */
function routeMessage(
  clientId: string,
  msg: ClientMessage,
  sessionManager: ActorRefFrom<typeof sessionManagerMachine>,
) {
  switch (msg.type) {
    case 'CREATE_CONVERSATION':
      sessionManager.send({
        type: 'CREATE_CONVERSATION',
        clientId,
        agent: msg.agent,
      });
      break;

    case 'SEND_MESSAGE':
      sessionManager.send({
        type: 'SEND_MESSAGE',
        conversationId: msg.conversationId,
        text: msg.text,
        images: msg.images,
      });
      break;

    case 'ABORT':
      sessionManager.send({
        type: 'ABORT',
        conversationId: msg.conversationId,
      });
      break;

    case 'SWITCH_CONVERSATION':
      sessionManager.send({
        type: 'SWITCH_CONVERSATION',
        conversationId: msg.conversationId,
        clientId,
      });
      break;

    case 'DISPOSE_CONVERSATION':
      sessionManager.send({
        type: 'DISPOSE_CONVERSATION',
        conversationId: msg.conversationId,
      });
      break;

    case 'SET_AGENT':
      sessionManager.send({
        type: 'SET_AGENT',
        conversationId: msg.conversationId,
        agent: msg.agent,
      });
      break;

    case 'LIST_AGENTS':
      handleListAgents(clientId, sessionManager);
      break;

    case 'LOAD_HISTORY':
      handleLoadHistory(clientId, sessionManager);
      break;

    case 'RESUME_SESSION':
      sessionManager.send({
        type: 'RESUME_SESSION',
        clientId,
        sessionPath: msg.sessionPath,
      });
      break;

    case 'BRANCH_SESSION':
      sessionManager.send({
        type: 'BRANCH_SESSION',
        clientId,
        conversationId: msg.conversationId,
      });
      break;
  }
}

/**
 * Handle LIST_AGENTS: discover agents and send them back.
 */
function handleListAgents(
  clientId: string,
  sessionManager: ActorRefFrom<typeof sessionManagerMachine>,
) {
  const agents = discoverAgents(process.cwd());

  const snapshot = sessionManager.getSnapshot();
  const client = snapshot.context.clients.get(clientId);

  if (client && client.ws.readyState === 1) {
    client.ws.send(
      JSON.stringify({
        type: 'AGENTS_LIST',
        agents: agents.map((a) => ({
          name: a.name,
          category: a.category,
          description: a.description,
          source: a.source,
        })),
      }),
    );
  }
}

/**
 * Handle LOAD_HISTORY: load session history via historyMachine.
 *
 * Uses a correlation pattern to avoid the subscribe-then-check race condition.
 * A fresh actor is used per request so subscriptions don't collide.
 */
function handleLoadHistory(
  clientId: string,
  sessionManager: ActorRefFrom<typeof sessionManagerMachine>,
) {
  const snapshot = sessionManager.getSnapshot();
  const client = snapshot.context.clients.get(clientId);
  if (!client || client.ws.readyState !== 1) return;

  // Create a fresh actor per request — no shared state race conditions
  const requestActor = createActor(historyMachine);

  requestActor.subscribe((state) => {
    if (state.matches('loaded')) {
      client.ws.send(
        JSON.stringify({
          type: 'HISTORY_LOADED',
          sessions: state.context.sessions.map((s: SessionInfoLocal) => ({
            id: s.id,
            path: s.path,
            firstMessage: s.firstMessage,
            messageCount: s.messageCount,
            cwd: s.cwd,
            timestamp: s.timestamp,
          })),
        }),
      );
      console.log(
        `[WebSocket] Sent ${state.context.sessions.length} history sessions to client ${clientId}`,
      );
      requestActor.stop();
    }

    if (state.matches('error')) {
      client.ws.send(
        JSON.stringify({
          type: 'ERROR',
          message: state.context.error ?? 'Failed to load history',
        }),
      );
      requestActor.stop();
    }
  });

  requestActor.start();
  requestActor.send({ type: 'LOAD_SESSIONS' });
}

/**
 * Cleanup function for server shutdown.
 */
export function shutdown() {
  if (historyActor) {
    historyActor.stop();
    historyActor = null;
    console.log('[WebSocket] HistoryMachine stopped');
  }
  if (sessionManagerActor) {
    sessionManagerActor.stop();
    sessionManagerActor = null;
    console.log('[WebSocket] SessionManagerMachine stopped');
  }
}
