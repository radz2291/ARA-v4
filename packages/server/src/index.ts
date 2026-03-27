/**
 * ARA v4 - Pi Web Manager Server
 * 
 * Main entry point for the server.
 * Sets up Express + WebSocket + SessionManager.
 */

import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { createActor } from 'xstate';
import { sessionManagerMachine } from './lib/machines/sessionManagerMachine';
import { handleWebSocket } from './websocket';

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;
const WS_PORT = process.env.WS_PORT ? parseInt(process.env.WS_PORT) : 8080;

// Create Express app
const app = express();
app.use(express.json());

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    version: '0.1.0',
    timestamp: new Date().toISOString(),
  });
});

// API info endpoint
app.get('/api', (req, res) => {
  res.json({
    name: 'ARA v4 - Pi Web Manager',
    version: '0.1.0',
    websocket: `ws://localhost:${WS_PORT}`,
    endpoints: [
      'GET /health - Health check',
      'GET /api - API info',
      'WebSocket - All communication',
    ],
  });
});

// Create HTTP server
const server = createServer(app);

// Create SessionManager actor (manages all SDK sessions)
const sessionManager = createActor(sessionManagerMachine).start();

// Create WebSocket server
const wss = new WebSocketServer({ port: WS_PORT });

wss.on('connection', (ws, req) => {
  const clientIp = req.socket.remoteAddress;
  console.log(`[WS] Client connected: ${clientIp}`);
  
  handleWebSocket(ws, sessionManager);
  
  // Send welcome message
  ws.send(JSON.stringify({
    type: 'CONNECTED',
    message: 'Welcome to ARA v4',
  }));
});

wss.on('error', (err) => {
  console.error('[WS] Server error:', err);
});

// Start HTTP server
server.listen(PORT, () => {
  console.log('');
  console.log('╔══════════════════════════════════════════════╗');
  console.log('║       ARA v4 - Pi Web Manager                ║');
  console.log('╠══════════════════════════════════════════════╣');
  console.log(`║  HTTP:  http://localhost:${PORT}               ║`);
  console.log(`║  WS:    ws://localhost:${WS_PORT}               ║`);
  console.log('╠══════════════════════════════════════════════╣');
  console.log('║  Pi SDK: Ready                               ║');
  console.log('║  XState: SessionManager started              ║');
  console.log('╚══════════════════════════════════════════════╝');
  console.log('');
});

// Graceful shutdown
const shutdown = () => {
  console.log('\n[Server] Shutting down...');
  
  // Stop accepting new connections
  wss.close(() => {
    console.log('[WS] Server closed');
  });
  
  // Stop session manager
  sessionManager.stop();
  console.log('[XState] SessionManager stopped');
  
  // Close HTTP server
  server.close(() => {
    console.log('[HTTP] Server closed');
    process.exit(0);
  });
  
  // Force exit after 5 seconds
  setTimeout(() => {
    console.log('[Server] Force exit');
    process.exit(1);
  }, 5000);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

export { app, server, sessionManager, wss };
