/**
 * History Machine
 * 
 * Manages session history browsing and forking.
 */

import { setup, assign, fromPromise } from 'xstate';
import { SessionManager as PiSessionManager } from '@mariozechner/pi-coding-agent';

// ============================================================
// TYPES
// ============================================================

export interface SessionInfoLocal {
  id: string;
  path: string;
  firstMessage: string;
  messageCount: number;
  cwd: string;
  timestamp: string;
}

export interface HistoryContext {
  sessions: SessionInfoLocal[];
  selectedId: string | null;
  error: string | null;
}

export type HistoryEvent =
  | { type: 'LOAD_SESSIONS' }
  | { type: 'SELECT_SESSION'; id: string }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'FORK_SESSION'; sessionPath: string };

// ============================================================
// ACTORS
// ============================================================

const loadSessionsActor = fromPromise(async (): Promise<SessionInfoLocal[]> => {
  const sessions = await PiSessionManager.listAll();
  return sessions.map(s => ({
    id: s.id,
    path: s.path,
    firstMessage: s.firstMessage?.slice(0, 100) || '',
    messageCount: s.messageCount,
    cwd: s.cwd,
    timestamp: new Date().toISOString(), // Use current time as fallback
  }));
});

// ============================================================
// MACHINE DEFINITION
// ============================================================

export const historyMachine = setup({
  types: {
    context: {} as HistoryContext,
    events: {} as HistoryEvent,
  },
  actors: {
    loadSessionsActor,
  },
}).createMachine({
  id: 'history',
  initial: 'idle',
  context: {
    sessions: [],
    selectedId: null,
    error: null,
  },
  states: {
    idle: {
      on: {
        LOAD_SESSIONS: 'loading',
      },
    },
    loading: {
      invoke: {
        src: 'loadSessionsActor',
        onDone: {
          target: 'loaded',
          actions: assign({
            sessions: ({ event }) => event.output,
            error: () => null,
          }),
        },
        onError: {
          target: 'error',
          actions: assign({
            error: ({ event }) => String(event.error),
            sessions: [],
          }),
        },
      },
    },
    loaded: {
      on: {
        LOAD_SESSIONS: 'loading',
        SELECT_SESSION: {
          actions: assign({
            selectedId: ({ event }) => event.id,
          }),
        },
        CLEAR_SELECTION: {
          actions: assign({
            selectedId: null,
          }),
        },
      },
    },
    error: {
      on: {
        LOAD_SESSIONS: 'loading',
      },
    },
  },
});
