/**
 * Chat Store
 *
 * Thin projection of chatMachine — NO business logic.
 * Creates the actor, bridges to Svelte reactivity, and provides
 * derived stores + convenience send helpers for components.
 */

import { writable, derived, type Readable } from 'svelte/store';
import { createActor, type SnapshotFrom } from 'xstate';
import { chatMachine, type ChatContext, type ChatEvent } from '$lib/client/machines/chatMachine';
import type { Conversation, DisplayMessage } from '$lib/shared/types/conversation';
import type { AgentInfo, SessionInfo, ImageContent } from '$lib/shared/types';

// ============================================================
// ACTOR + BRIDGE
// ============================================================

type ChatSnapshot = SnapshotFrom<typeof chatMachine>;

const actor = createActor(chatMachine);

// Bridge: XState subscription → Svelte writable
const { subscribe, set } = writable<ChatSnapshot>(actor.getSnapshot());
actor.subscribe((snapshot) => set(snapshot));

// ============================================================
// DERIVED PROJECTIONS (read-only)
// ============================================================

/** True when in any `online` sub-state */
export const connected = derived({ subscribe }, ($s) =>
  $s.matches('online'),
);

/** True when in `online.connecting` */
export const connecting = derived({ subscribe }, ($s) =>
  $s.matches({ online: 'connecting' }),
);

/** True when in `online.streaming` */
export const isStreaming = derived({ subscribe }, ($s) =>
  $s.matches({ online: 'streaming' }),
);

/** True when reconnection failed (max attempts exceeded) */
export const reconnectFailed = derived({ subscribe }, ($s) =>
  $s.matches({ disconnected: 'failed' }),
);

/** Conversations sorted by updatedAt (newest first) */
export const conversations = derived({ subscribe }, ($s): Conversation[] => {
  const convs = Array.from($s.context.conversations.values());
  return convs.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
});

export const activeConversationId = derived(
  { subscribe },
  ($s) => $s.context.activeConversationId,
);

export const activeConversation = derived(
  { subscribe },
  ($s): Conversation | undefined => {
    const id = $s.context.activeConversationId;
    return id ? $s.context.conversations.get(id) : undefined;
  },
);

export const agents = derived({ subscribe }, ($s) => $s.context.agents);
export const sessions = derived({ subscribe }, ($s) => $s.context.sessions);
export const inputText = derived({ subscribe }, ($s) => $s.context.inputText);
export const error = derived({ subscribe }, ($s) => $s.context.error);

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
export const chatSnapshot: Readable<ChatSnapshot> = { subscribe };
