/**
 * Chat Store
 *
 * Thin projection of chatRouterMachine — NO business logic.
 * Creates the actor, bridges to Svelte reactivity, and provides
 * derived stores + convenience send helpers for components.
 *
 * Child actor subscriptions ensure derived stores that depend on
 * child state (activeConversation, isStreaming) update reactively.
 */

import { writable, derived, type Readable } from 'svelte/store';
import { createActor, type SnapshotFrom } from 'xstate';
import { chatRouterMachine, type ChatRouterContext, type ChatRouterEvent } from '$lib/client/machines/chatRouterMachine';
import { clientConversationMachine } from '$lib/client/machines/conversationMachine';
import type { Conversation, DisplayMessage } from '$lib/shared/types/conversation';
import type { AgentInfo, SessionInfo, ImageContent } from '$lib/shared/types';

// ============================================================
// ACTOR + BRIDGE
// ============================================================

type ChatSnapshot = SnapshotFrom<typeof chatRouterMachine>;

const actor = createActor(chatRouterMachine);

// Versioned wrapper — bumping version forces Svelte reactivity
// even when only child state changed (not the router itself)
interface StoreState {
  snapshot: ChatSnapshot;
  version: number;
}

let version = 0;
const { subscribe, set } = writable<StoreState>({
  snapshot: actor.getSnapshot(),
  version: 0,
});

function notify() {
  set({ snapshot: actor.getSnapshot(), version: ++version });
}

// Track child subscriptions for reactive derived stores
const childSubs = new Map<string, () => void>();

function syncChildren(snapshot: ChatSnapshot) {
  const actors = snapshot.context.conversationActors;

  // Subscribe to new children
  for (const [id, ref] of actors) {
    if (!childSubs.has(id)) {
      const sub = ref.subscribe(() => notify());
      childSubs.set(id, () => sub.unsubscribe());
    }
  }

  // Unsubscribe from removed children
  for (const [id, unsub] of childSubs) {
    if (!actors.has(id)) {
      unsub();
      childSubs.delete(id);
    }
  }
}

// Router subscription → sync children + notify
actor.subscribe((snapshot) => {
  syncChildren(snapshot);
  notify();
});

// ============================================================
// DERIVED PROJECTIONS (read-only)
// ============================================================

/** True when in any `online` sub-state */
export const connected = derived({ subscribe }, ($s) =>
  $s.snapshot.matches('online'),
);

/** True when in `online.connecting` */
export const connecting = derived({ subscribe }, ($s) =>
  $s.snapshot.matches({ online: 'connecting' }),
);

/** True when the active child is streaming */
export const isStreaming = derived({ subscribe }, ($s): boolean => {
  const id = $s.snapshot.context.activeConversationId;
  if (!id) return false;
  const ref = $s.snapshot.context.conversationActors.get(id);
  if (!ref) return false;
  return ref.getSnapshot().matches('streaming');
});

/** True when reconnection failed (max attempts exceeded) */
export const reconnectFailed = derived({ subscribe }, ($s) =>
  $s.snapshot.matches({ disconnected: 'failed' }),
);

/** Conversations sorted by updatedAt (newest first), read from child snapshots */
export const conversations = derived({ subscribe }, ($s): Conversation[] => {
  const convs: Conversation[] = [];
  for (const [id, ref] of $s.snapshot.context.conversationActors) {
    const snap = ref.getSnapshot();
    convs.push({
      id: snap.context.id,
      title: snap.context.title,
      messages: snap.context.messages,
      agent: snap.context.agent,
      isStreaming: snap.context.isStreaming,
      createdAt: snap.context.createdAt,
      updatedAt: snap.context.updatedAt,
    });
  }
  return convs.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
});

export const activeConversationId = derived(
  { subscribe },
  ($s) => $s.snapshot.context.activeConversationId,
);

export const activeConversation = derived(
  { subscribe },
  ($s): Conversation | undefined => {
    const id = $s.snapshot.context.activeConversationId;
    if (!id) return undefined;
    const ref = $s.snapshot.context.conversationActors.get(id);
    if (!ref) return undefined;
    const snap = ref.getSnapshot();
    return {
      id: snap.context.id,
      title: snap.context.title,
      messages: snap.context.messages,
      agent: snap.context.agent,
      isStreaming: snap.context.isStreaming,
      createdAt: snap.context.createdAt,
      updatedAt: snap.context.updatedAt,
    };
  },
);

export const agents = derived({ subscribe }, ($s) => $s.snapshot.context.agents);
export const sessions = derived({ subscribe }, ($s) => $s.snapshot.context.sessions);
export const inputText = derived({ subscribe }, ($s) => $s.snapshot.context.inputText);
export const error = derived({ subscribe }, ($s) => $s.snapshot.context.error);

// ============================================================
// CONVENIENCE SEND HELPERS
// ============================================================

/** Start the actor (call in onMount) */
export function start() {
  actor.start();
  // Auto-connect on start
  actor.send({ type: 'CONNECT' });
}

/** Stop the actor (call in onDestroy) */
export function stop() {
  actor.send({ type: 'DISCONNECT' });
  actor.stop();
}

export function setInput(text: string) {
  actor.send({ type: 'SET_INPUT', text });
}

export function clearInput() {
  actor.send({ type: 'CLEAR_INPUT' });
}

export function sendMessage(text: string, images?: ImageContent[]) {
  actor.send({ type: 'SEND_MESSAGE', text, images });
}

export function createConversation(agent?: string) {
  actor.send({ type: 'CREATE_CONVERSATION', agent });
}

export function abort() {
  actor.send({ type: 'ABORT' });
}

export function switchConversation(conversationId: string) {
  actor.send({ type: 'SWITCH_CONVERSATION', conversationId });
}

export function disposeConversation(conversationId: string) {
  actor.send({ type: 'DISPOSE_CONVERSATION', conversationId });
}

export function setAgent(conversationId: string, agent: string | null) {
  actor.send({ type: 'SET_AGENT', conversationId, agent });
}

export function listAgents() {
  actor.send({ type: 'LIST_AGENTS' });
}

export function loadHistory() {
  actor.send({ type: 'LOAD_HISTORY' });
}

export function resumeSession(sessionPath: string) {
  actor.send({ type: 'RESUME_SESSION', sessionPath });
}

export function branchSession(conversationId: string) {
  actor.send({ type: 'BRANCH_SESSION', conversationId });
}

export function clearError() {
  actor.send({ type: 'CLEAR_ERROR' });
}

export function reconnect() {
  actor.send({ type: 'CONNECT' });
}

// Expose raw subscribe for advanced usage
export const chatSnapshot: Readable<StoreState> = { subscribe };
