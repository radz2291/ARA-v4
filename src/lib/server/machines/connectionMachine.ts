/**
 * Connection Machine
 * 
 * Manages WebSocket connection health on the server side.
 * Tracks heartbeats and triggers cleanup on timeout.
 */

import { setup, assign } from 'xstate';

// ============================================================
// TYPES
// ============================================================

export interface ConnectionContext {
  clientId: string;
  lastHeartbeat: number;
  heartbeatInterval: number;
  missedHeartbeats: number;
  maxMissedHeartbeats: number;
}

export type ConnectionEvent =
  | { type: 'HEARTBEAT_RECEIVED' }
  | { type: 'HEARTBEAT_TIMEOUT' }
  | { type: 'DISCONNECT' };

// ============================================================
// MACHINE DEFINITION
// ============================================================

export const connectionMachine = setup({
  types: {
    context: {} as ConnectionContext,
    events: {} as ConnectionEvent,
  },
  actions: {
    updateHeartbeat: assign({
      lastHeartbeat: () => Date.now(),
      missedHeartbeats: 0,
    }),
    incrementMissedHeartbeats: assign({
      missedHeartbeats: ({ context }) => context.missedHeartbeats + 1,
    }),
  },
  guards: {
    tooManyMissedHeartbeats: ({ context }) => 
      context.missedHeartbeats >= context.maxMissedHeartbeats,
  },
  delays: {
    HEARTBEAT_CHECK: ({ context }) => context.heartbeatInterval,
  },
}).createMachine({
  id: 'connection',
  initial: 'connected',
  context: {
    clientId: '',
    lastHeartbeat: Date.now(),
    heartbeatInterval: 30000, // 30 seconds
    missedHeartbeats: 0,
    maxMissedHeartbeats: 3,
  },
  states: {
    connected: {
      entry: ['updateHeartbeat'],
      on: {
        HEARTBEAT_RECEIVED: {
          actions: ['updateHeartbeat'],
        },
        DISCONNECT: 'disconnected',
      },
      after: {
        HEARTBEAT_CHECK: [
          {
            guard: 'tooManyMissedHeartbeats',
            target: 'disconnected',
          },
          {
            actions: ['incrementMissedHeartbeats'],
            target: 'connected', // Re-enter to restart timer
          },
        ],
      },
    },
    disconnected: {
      // Terminal state - connection is dead
    },
  },
});
