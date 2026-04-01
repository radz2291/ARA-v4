/**
 * App Store
 *
 * Creates and manages XState actors for app and sidebar machines.
 * Chat machine is managed separately in chatStore.ts.
 * Provides reactive Svelte stores for machine state.
 */

import { writable, derived, type Readable } from 'svelte/store';
import { createActor, type SnapshotFrom } from 'xstate';
import { appMachine, type AppContext } from '$lib/client/machines/appMachine';
import { sidebarMachine, type SidebarContext } from '$lib/client/machines/sidebarMachine';

// ============================================================
// APP MACHINE STORE
// ============================================================

type AppSnapshot = SnapshotFrom<typeof appMachine>;

let appActor: ReturnType<typeof createActor<typeof appMachine>> | null = null;

function createAppStore() {
  const { subscribe, set } = writable<AppSnapshot | null>(null);
  
  return {
    subscribe: subscribe as Readable<AppSnapshot | null>['subscribe'],
    start: () => {
      if (!appActor) {
        appActor = createActor(appMachine);
        appActor.subscribe((snapshot) => set(snapshot));
        appActor.start();
        appActor.send({ type: 'INIT' });
      }
      return appActor;
    },
    stop: () => {
      appActor?.stop();
      appActor = null;
      set(null);
    },
    setTheme: (theme: 'light' | 'dark' | 'system') => {
      appActor?.send({ type: 'SET_THEME', theme });
    },
    toggleSidebar: () => {
      const current = appActor?.getSnapshot().context.sidebarOpen ?? true;
      if (current) {
        appActor?.send({ type: 'CLOSE_SIDEBAR' });
      } else {
        appActor?.send({ type: 'OPEN_SIDEBAR' });
      }
    },
    openSidebar: () => {
      appActor?.send({ type: 'OPEN_SIDEBAR' });
    },
    closeSidebar: () => {
      appActor?.send({ type: 'CLOSE_SIDEBAR' });
    },
  };
}

export const appStore = createAppStore();

// Derived stores for convenience
export const theme = derived(appStore, ($s) => $s?.context?.theme ?? 'dark');
export const sidebarOpen = derived(appStore, ($s) => $s?.context?.sidebarOpen ?? true);
export const appInitialized = derived(appStore, ($s) => $s?.context?.initialized ?? false);

// ============================================================
// SIDEBAR MACHINE STORE
// ============================================================

type SidebarSnapshot = SnapshotFrom<typeof sidebarMachine>;

let sidebarActor: ReturnType<typeof createActor<typeof sidebarMachine>> | null = null;

function createSidebarStore() {
  const { subscribe, set } = writable<SidebarSnapshot | null>(null);
  
  return {
    subscribe: subscribe as Readable<SidebarSnapshot | null>['subscribe'],
    start: () => {
      if (!sidebarActor) {
        sidebarActor = createActor(sidebarMachine);
        sidebarActor.subscribe((snapshot) => set(snapshot));
        sidebarActor.start();
      }
      return sidebarActor;
    },
    stop: () => {
      sidebarActor?.stop();
      sidebarActor = null;
      set(null);
    },
    selectConversation: (conversationId: string) => {
      sidebarActor?.send({ type: 'SELECT_CONVERSATION', conversationId });
    },
    clearSelection: () => {
      sidebarActor?.send({ type: 'CLEAR_SELECTION' });
    },
    toggleExpanded: () => {
      sidebarActor?.send({ type: 'TOGGLE_EXPANDED' });
    },
    open: () => {
      sidebarActor?.send({ type: 'OPEN' });
    },
    close: () => {
      sidebarActor?.send({ type: 'CLOSE' });
    },
    setSection: (section: 'chats' | 'history' | 'agents' | 'library' | 'settings') => {
      sidebarActor?.send({ type: 'SET_SECTION', section });
    },
  };
}

export const sidebarStore = createSidebarStore();

// Derived stores for convenience
export const selectedConversationId = derived(sidebarStore, ($s) => $s?.context?.selectedConversationId ?? null);
export const sidebarExpanded = derived(sidebarStore, ($s) => $s?.context?.expanded ?? false);
export const activeSection = derived(sidebarStore, ($s) => $s?.context?.activeSection ?? 'chats');

// ============================================================
// INITIALIZATION HELPER
// ============================================================

export function initializeMachines() {
  appStore.start();
  sidebarStore.start();
}

export function cleanupMachines() {
  appStore.stop();
  sidebarStore.stop();
}
