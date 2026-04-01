/**
 * App Machine
 *
 * Client-side machine that owns global application state:
 * - Theme (light/dark/system)
 * - Sidebar visibility
 * - Initialization state
 */

import { setup, assign, assertEvent } from 'xstate';

// ============================================================
// TYPES
// ============================================================

export type Theme = 'light' | 'dark' | 'system';

export interface AppContext {
  theme: Theme;
  sidebarOpen: boolean;
  initialized: boolean;
}

export type AppEvent =
  | { type: 'INIT' }
  | { type: 'SET_THEME'; theme: Theme }
  | { type: 'TOGGLE_SIDEBAR' }
  | { type: 'OPEN_SIDEBAR' }
  | { type: 'CLOSE_SIDEBAR' };

// ============================================================
// HELPERS (pure reads, impure writes separated)
// ============================================================

function loadStoredTheme(): Theme {
  if (typeof localStorage !== 'undefined') {
    const stored = localStorage.getItem('ara-theme');
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored;
    }
  }
  return 'dark';
}

function applyTheme(theme: Theme): void {
  if (typeof window === 'undefined') return;

  const root = document.documentElement;

  if (theme === 'system') {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.classList.toggle('dark', prefersDark);
  } else {
    root.classList.toggle('dark', theme === 'dark');
  }
}

function saveTheme(theme: Theme): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('ara-theme', theme);
  }
}

// ============================================================
// MACHINE DEFINITION
// ============================================================

export const appMachine = setup({
  types: {
    context: {} as AppContext,
    events: {} as AppEvent,
  },
  actions: {
    loadTheme: assign({
      theme: () => loadStoredTheme(),
    }),
    applyThemeOnInit: ({ context }) => {
      applyTheme(context.theme);
    },
    assignTheme: assign({
      theme: ({ event }) => {
        assertEvent(event, 'SET_THEME');
        return event.theme;
      },
    }),
    effectSetTheme: ({ context }) => {
      saveTheme(context.theme);
      applyTheme(context.theme);
    },
    toggleSidebar: assign({
      sidebarOpen: ({ context }) => !context.sidebarOpen,
    }),
    markInitialized: assign({
      initialized: true,
    }),
  },
}).createMachine({
  id: 'app',
  initial: 'initializing',
  context: {
    theme: 'dark',
    sidebarOpen: true,
    initialized: false,
  },
  states: {
    initializing: {
      entry: ['loadTheme'],
      on: {
        INIT: {
          target: 'ready',
          actions: ['applyThemeOnInit', 'markInitialized'],
        },
      },
    },
    ready: {
      on: {
        SET_THEME: {
          actions: ['assignTheme', 'effectSetTheme'],
        },
        TOGGLE_SIDEBAR: {
          actions: ['toggleSidebar'],
        },
        OPEN_SIDEBAR: {
          actions: assign({ sidebarOpen: true }),
        },
        CLOSE_SIDEBAR: {
          actions: assign({ sidebarOpen: false }),
        },
      },
    },
  },
});
