/**
 * WebSocket Handler
 * 
 * Handles WebSocket connections and routes messages to the SessionManagerMachine.
 */

import type { WebSocket } from 'ws';
import { createActor, type ActorRefFrom } from 'xstate';
import { sessionManagerMachine } from './machines/sessionManagerMachine';
import type { ClientMessage } from '$lib/shared/types';

// Global session manager actor
let sessionManagerActor: ActorRefFrom<typeof sessionManagerMachine> | null = null;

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
      
    case 'LOAD_HISTORY':
      console.log('[WebSocket] LOAD_HISTORY not yet implemented');
      break;
      
    case 'FORK_SESSION':
      console.log('[WebSocket] FORK_SESSION not yet implemented');
      break;
  }
}

/**
 * Cleanup function for server shutdown.
 */
export function shutdown() {
  if (sessionManagerActor) {
    sessionManagerActor.stop();
    sessionManagerActor = null;
    console.log('[WebSocket] SessionManagerMachine stopped');
  }
}
