/**
 * WebSocket Handler
 * 
 * Handles WebSocket connections and routes messages to the SessionManagerMachine.
 */

import type { WebSocket } from 'ws';
import { createActor, type ActorRefFrom } from 'xstate';
import { sessionManagerMachine } from './machines/sessionManagerMachine';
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
 * Subscribes to state changes and sends results back to requesting client.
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
      ws.send(JSON.stringify({
        type: 'ERROR',
        message: 'Invalid message format',
      }));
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
  sessionManager: ActorRefFrom<typeof sessionManagerMachine>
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
      
    case 'FORK_SESSION':
      console.log('[WebSocket] FORK_SESSION not yet implemented');
      break;
  }
}

/**
 * Handle LIST_AGENTS: discover agents and send them back.
 */
function handleListAgents(
  clientId: string,
  sessionManager: ActorRefFrom<typeof sessionManagerMachine>
) {
  const agents = discoverAgents(process.cwd());
  
  // Get the client's WebSocket from the machine context
  const snapshot = sessionManager.getSnapshot();
  const client = snapshot.context.clients.get(clientId);
  
  if (client && client.ws.readyState === 1) {
    client.ws.send(JSON.stringify({
      type: 'AGENTS_LIST',
      agents: agents.map(a => ({
        name: a.name,
        category: a.category,
        description: a.description,
        source: a.source,
      })),
    }));
  }
}

/**
 * Handle LOAD_HISTORY: load session history via historyMachine and send back.
 */
function handleLoadHistory(
  clientId: string,
  sessionManager: ActorRefFrom<typeof sessionManagerMachine>
) {
  const actor = getHistoryActor();
  const snapshot = sessionManager.getSnapshot();
  const client = snapshot.context.clients.get(clientId);
  
  if (!client || client.ws.readyState !== 1) return;
  
  // Subscribe to one response, then unsubscribe
  const subscription = actor.subscribe((state) => {
    if (state.matches('loaded') && state.context.sessions.length >= 0) {
      subscription.unsubscribe();
      client.ws.send(JSON.stringify({
        type: 'HISTORY_LOADED',
        sessions: state.context.sessions.map((s: SessionInfoLocal) => ({
          id: s.id,
          path: s.path,
          firstMessage: s.firstMessage,
          messageCount: s.messageCount,
          cwd: s.cwd,
          timestamp: s.timestamp,
        })),
      }));
      console.log(`[WebSocket] Sent ${state.context.sessions.length} history sessions to client ${clientId}`);
    }
    
    if (state.matches('error')) {
      subscription.unsubscribe();
      client.ws.send(JSON.stringify({
        type: 'ERROR',
        message: state.context.error ?? 'Failed to load history',
      }));
    }
  });
  
  // If already loaded, send immediately (the subscribe above will fire on next change,
  // but we may already have data)
  const current = actor.getSnapshot();
  if (current.matches('loaded')) {
    subscription.unsubscribe();
    client.ws.send(JSON.stringify({
      type: 'HISTORY_LOADED',
      sessions: current.context.sessions.map((s: SessionInfoLocal) => ({
        id: s.id,
        path: s.path,
        firstMessage: s.firstMessage,
        messageCount: s.messageCount,
        cwd: s.cwd,
        timestamp: s.timestamp,
      })),
    }));
    return;
  }
  
  // Trigger load
  actor.send({ type: 'LOAD_SESSIONS' });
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
