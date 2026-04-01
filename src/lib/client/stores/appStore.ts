/**
 * App Store
 *
 * Creates and manages the XState actor for the appMachine.
 * Sidebar state lives in appMachine (sidebarOpen flag).
 * Chat machine is managed separately in chatStore.ts.
 * Provides reactive Svelte stores for machine state.
 */

import { writable, derived, type Readable } from 'svelte/store';
import { createActor, type SnapshotFrom } from 'xstate';
import { appMachine } from '$lib/client/machines/appMachine';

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
// INITIALIZATION HELPER
// ============================================================

export function initializeMachines() {
  appStore.start();
}

export function cleanupMachines() {
  appStore.stop();
}
