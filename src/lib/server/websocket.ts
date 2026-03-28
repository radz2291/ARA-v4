/**
 * WebSocket Handler
 * 
 * Handles WebSocket connections and routes messages to SessionManager.
 */

import type { WebSocket } from 'ws';
import { sessionManager } from './SessionManager';
import type { ClientMessage } from '$lib/shared/types/events';

export function handleWebSocket(ws: WebSocket) {
  const clientId = crypto.randomUUID();
  
  // Register client
  sessionManager.connectClient(clientId, ws);
  
  // Handle incoming messages
  ws.on('message', (data: Buffer) => {
    try {
      const msg: ClientMessage = JSON.parse(data.toString());
      sessionManager.handleMessage(clientId, msg);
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
    sessionManager.disconnectClient(clientId);
  });
  
  // Handle errors
  ws.on('error', (error) => {
    console.error(`[WebSocket] Error for client ${clientId}:`, error);
    sessionManager.disconnectClient(clientId);
  });
}
