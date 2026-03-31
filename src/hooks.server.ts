/**
 * Server Hooks
 * 
 * Initializes WebSocket server and XState machines on startup.
 */

import type { Handle } from '@sveltejs/kit';
import { WebSocketServer, WebSocket as WSWebSocket } from 'ws';
import { handleWebSocket, shutdown } from '$lib/server/websocket';

// Global WebSocket server instance
let wss: WebSocketServer | null = null;
let isInitialized = false;

export const handle: Handle = async ({ event, resolve }) => {
  // Initialize WebSocket server on first request
  if (!isInitialized) {
    isInitialized = true;
    
    // Create WebSocket server on port 8080
    wss = new WebSocketServer({ port: 8080 });
    
    // Security: Only allow localhost connections
    wss.on('connection', (ws: WSWebSocket, req) => {
      const ip = req.socket.remoteAddress;
      
      // Allow localhost connections only
      const isLocalhost = 
        ip === '127.0.0.1' || 
        ip === '::1' || 
        ip === '::ffff:127.0.0.1' ||
        ip === 'localhost' ||
        ip?.startsWith('::ffff:127.');
      
      if (!isLocalhost) {
        console.warn(`[WebSocket] Rejected connection from ${ip}`);
        ws.close();
        return;
      }
      
      handleWebSocket(ws);
    });
    
    wss.on('error', (error) => {
      console.error('[WebSocket] Server error:', error);
    });
    
    console.log('[Server] WebSocket server started on port 8080');
    console.log('[Server] HTTP server running on port 3000');
    console.log('[Server] Using XState SessionManagerMachine');
  }
  
  return resolve(event);
};

// Cleanup on shutdown
process.on('SIGTERM', () => {
  console.log('[Server] Shutting down (SIGTERM)...');
  shutdown();
  wss?.close(() => {
    console.log('[Server] WebSocket server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('[Server] Shutting down (SIGINT)...');
  shutdown();
  wss?.close(() => {
    console.log('[Server] WebSocket server closed');
    process.exit(0);
  });
});
