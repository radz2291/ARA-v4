/**
 * WebSocket Handler
 * 
 * Handles WebSocket connections and routes messages to SessionManagerMachine.
 */

import type { ActorRefFrom } from 'xstate';
import type { sessionManagerMachine } from './lib/machines/sessionManagerMachine';
import type { ClientMessage } from '@ara-v4/shared';
import { WebSocket } from 'ws';

// Track connected clients
const clients = new Set<WebSocket>();

export function handleWebSocket(
  ws: WebSocket,
  sessionManager: ActorRefFrom<typeof sessionManagerMachine>
) {
  clients.add(ws);
  
  ws.on('message', (data: Buffer) => {
    try {
      const msg: ClientMessage = JSON.parse(data.toString());
      routeMessage(msg, ws, sessionManager);
    } catch (err) {
      sendError(ws, 'Invalid message format');
    }
  });
  
  ws.on('close', () => {
    clients.delete(ws);
    sessionManager.send({ type: 'CLIENT_DISCONNECTED', ws });
  });
  
  ws.on('error', (err) => {
    console.error('WebSocket error:', err);
    clients.delete(ws);
    sessionManager.send({ type: 'CLIENT_DISCONNECTED', ws });
  });
}

function routeMessage(
  msg: ClientMessage,
  ws: WebSocket,
  sessionManager: ActorRefFrom<typeof sessionManagerMachine>
) {
  switch (msg.type) {
    case 'CREATE_CONVERSATION':
      sessionManager.send({
        type: 'CREATE_CONVERSATION',
        config: msg.config,
        ws,
      });
      break;
      
    case 'SEND_MESSAGE':
      sessionManager.send({
        type: 'SEND_MESSAGE',
        conversationId: msg.conversationId,
        text: msg.text,
        images: msg.images,
        ws,
      });
      break;
      
    case 'SWITCH_CONVERSATION':
      // Client-side only - no server action needed
      break;
      
    case 'ABORT':
      sessionManager.send({
        type: 'ABORT',
        conversationId: msg.conversationId,
        ws,
      });
      break;
      
    case 'SET_AGENT':
      sessionManager.send({
        type: 'SET_AGENT',
        conversationId: msg.conversationId,
        agentName: msg.agentName,
        ws,
      });
      break;
      
    case 'DISPOSE_CONVERSATION':
      sessionManager.send({
        type: 'DISPOSE_CONVERSATION',
        conversationId: msg.conversationId,
      });
      break;
      
    case 'LIST_HISTORY':
      sessionManager.send({
        type: 'LIST_HISTORY',
        ws,
      });
      break;
      
    case 'LOAD_HISTORY':
      sessionManager.send({
        type: 'LOAD_HISTORY',
        sessionId: msg.sessionId,
        ws,
      });
      break;
      
    case 'LIST_AGENTS':
      sessionManager.send({
        type: 'LIST_AGENTS',
        ws,
      });
      break;
      
    case 'LIST_LIBRARY':
      sessionManager.send({
        type: 'LIST_LIBRARY',
        ws,
      });
      break;
      
    default:
      sendError(ws, `Unknown message type: ${(msg as any).type}`);
  }
}

function sendError(ws: WebSocket, message: string) {
  if (ws.readyState === 1) { // WebSocket.OPEN
    ws.send(JSON.stringify({ type: 'ERROR', message }));
  }
}

export function broadcastToAll(message: any) {
  const data = JSON.stringify(message);
  clients.forEach(ws => {
    if (ws.readyState === 1) {
      ws.send(data);
    }
  });
}

export function getConnectedClients(): number {
  return clients.size;
}
