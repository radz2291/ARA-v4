/**
 * Chat Store
 *
 * Thin projection of chatRouterMachine — NO business logic.
 * Creates the actor, bridges to Svelte reactivity, and provides
 * derived stores + convenience send helpers for components.
 *
 * Child actor subscriptions ensure derived stores that depend on
 * child state (activeConversation, isStreaming) update reactively.
 *
 * All mutable state (childSubs, version, actor) is encapsulated
 * inside a factory closure — no module-level mutable state (§8.4).
 */

import { writable, derived, type Readable } from 'svelte/store';
import { createActor, type SnapshotFrom } from 'xstate';
import { chatRouterMachine } from '$lib/client/machines/chatRouterMachine';
import type { Conversation } from '$lib/shared/types/conversation';
import type { AgentInfo, SessionInfo, ImageContent, ThinkingLevel, ModelInfo } from '$lib/shared/types';
import { defaultUsage } from '$lib/shared/conversationReducer';

// ============================================================
// FACTORY — all mutable state lives inside this closure
// ============================================================

type ChatSnapshot = SnapshotFrom<typeof chatRouterMachine>;

interface StoreState {
  snapshot: ChatSnapshot;
  version: number;
}

function createChatStore() {
  const actor = createActor(chatRouterMachine);
  const childSubs = new Map<string, () => void>();
  let version = 0;

  const { subscribe, set } = writable<StoreState>({
    snapshot: actor.getSnapshot(),
    version: 0,
  });

  function notify() {
    set({ snapshot: actor.getSnapshot(), version: ++version });
  }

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

  actor.subscribe((snapshot) => {
    syncChildren(snapshot);
    notify();
  });

  // ============================================================
  // DERIVED PROJECTIONS (read-only)
  // ============================================================

  const connected = derived({ subscribe }, ($s) =>
    $s.snapshot.matches('online'),
  );

  const connecting = derived({ subscribe }, ($s) =>
    $s.snapshot.matches({ online: 'connecting' }),
  );

  const isStreaming = derived({ subscribe }, ($s): boolean => {
    const id = $s.snapshot.context.activeConversationId;
    if (!id) return false;
    const ref = $s.snapshot.context.conversationActors.get(id);
    if (!ref) return false;
    return ref.getSnapshot().matches('streaming');
  });

  const reconnectFailed = derived({ subscribe }, ($s) =>
    $s.snapshot.matches({ disconnected: 'failed' }),
  );

  const conversations = derived({ subscribe }, ($s): Conversation[] => {
    const convs: Conversation[] = [];
    for (const [, ref] of $s.snapshot.context.conversationActors) {
      const snap = ref.getSnapshot();
      convs.push({
        id: snap.context.id,
        title: snap.context.title,
        messages: snap.context.messages,
        agent: snap.context.agent,
        model: snap.context.model,
        isStreaming: snap.context.isStreaming,
        createdAt: snap.context.createdAt,
        updatedAt: snap.context.updatedAt,
        thinkingLevel: snap.context.thinkingLevel,
        availableThinkingLevels: snap.context.availableThinkingLevels,
        usage: snap.context.usage,
      });
    }
    return convs.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  });

  const activeConversationId = derived(
    { subscribe },
    ($s) => $s.snapshot.context.activeConversationId,
  );

  const activeConversation = derived(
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
        model: snap.context.model,
        isStreaming: snap.context.isStreaming,
        createdAt: snap.context.createdAt,
        updatedAt: snap.context.updatedAt,
        thinkingLevel: snap.context.thinkingLevel,
        availableThinkingLevels: snap.context.availableThinkingLevels,
        usage: snap.context.usage,
      };
    },
  );

  const agents = derived({ subscribe }, ($s) => $s.snapshot.context.agents);
  const models = derived({ subscribe }, ($s): ModelInfo[] => $s.snapshot.context.models);
  const sessions = derived({ subscribe }, ($s) => $s.snapshot.context.sessions);
  const inputText = derived({ subscribe }, ($s) => $s.snapshot.context.inputText);
  const error = derived({ subscribe }, ($s) => $s.snapshot.context.error);

  const activeThinkingLevel = derived(
    { subscribe },
    ($s): ThinkingLevel => {
      const id = $s.snapshot.context.activeConversationId;
      if (!id) return 'off';
      const ref = $s.snapshot.context.conversationActors.get(id);
      if (!ref) return 'off';
      return ref.getSnapshot().context.thinkingLevel;
    },
  );

  const activeAvailableThinkingLevels = derived(
    { subscribe },
    ($s): ThinkingLevel[] => {
      const id = $s.snapshot.context.activeConversationId;
      if (!id) return ['off'];
      const ref = $s.snapshot.context.conversationActors.get(id);
      if (!ref) return ['off'];
      return ref.getSnapshot().context.availableThinkingLevels;
    },
  );

  const activeUsage = derived(
    { subscribe },
    ($s): {
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
      totalCost: number;
      usingSubscription: boolean;
      contextPercent: number | null;
      contextWindow: number;
    } => {
      const id = $s.snapshot.context.activeConversationId;
      if (!id) return defaultUsage;
      const ref = $s.snapshot.context.conversationActors.get(id);
      if (!ref) return defaultUsage;
      return ref.getSnapshot().context.usage;
    },
  );

  // ============================================================
  // SEND HELPERS
  // ============================================================

  function start() {
    actor.start();
    actor.send({ type: 'CONNECT' });
  }

  function stop() {
    // Clean up all child subscriptions
    for (const [, unsub] of childSubs) {
      unsub();
    }
    childSubs.clear();

    actor.send({ type: 'DISCONNECT' });
    actor.stop();
  }

  function setInput(text: string) {
    actor.send({ type: 'SET_INPUT', text });
  }

  function clearInput() {
    actor.send({ type: 'CLEAR_INPUT' });
  }

  function sendMessage(text: string, images?: ImageContent[]) {
    actor.send({ type: 'SEND_MESSAGE', text, images });
  }

  function createConversation(agent?: string) {
    actor.send({ type: 'CREATE_CONVERSATION', agent });
  }

  function abort() {
    actor.send({ type: 'ABORT' });
  }

  function switchConversation(conversationId: string) {
    actor.send({ type: 'SWITCH_CONVERSATION', conversationId });
  }

  function disposeConversation(conversationId: string) {
    actor.send({ type: 'DISPOSE_CONVERSATION', conversationId });
  }

  function setAgent(conversationId: string, agent: string | null) {
    actor.send({ type: 'SET_AGENT', conversationId, agent });
  }

  function setThinkingLevel(conversationId: string, thinkingLevel: ThinkingLevel) {
    actor.send({ type: 'SET_THINKING_LEVEL', conversationId, thinkingLevel });
  }

  function setModel(conversationId: string, provider: string, modelId: string) {
    actor.send({ type: 'SET_MODEL', conversationId, provider, modelId });
  }

  function compact(conversationId: string, customInstructions?: string) {
    actor.send({ type: 'COMPACT', conversationId, customInstructions });
  }

  function listModels() {
    actor.send({ type: 'LIST_MODELS' });
  }

  function listAgents() {
    actor.send({ type: 'LIST_AGENTS' });
  }

  function loadHistory() {
    actor.send({ type: 'LOAD_HISTORY' });
  }

  function resumeSession(sessionPath: string) {
    actor.send({ type: 'RESUME_SESSION', sessionPath });
  }

  function branchSession(conversationId: string) {
    actor.send({ type: 'BRANCH_SESSION', conversationId });
  }

  function clearError() {
    actor.send({ type: 'CLEAR_ERROR' });
  }

  function reconnect() {
    actor.send({ type: 'CONNECT' });
  }

  return {
    // Stores
    subscribe,
    connected,
    connecting,
    isStreaming,
    reconnectFailed,
    conversations,
    activeConversationId,
    activeConversation,
    agents,
    models,
    sessions,
    inputText,
    error,
    activeThinkingLevel,
    activeAvailableThinkingLevels,
    activeUsage,
    chatSnapshot: { subscribe } as Readable<StoreState>,

    // Lifecycle
    start,
    stop,

    // Actions
    setInput,
    clearInput,
    sendMessage,
    createConversation,
    abort,
    switchConversation,
    disposeConversation,
    setAgent,
    setThinkingLevel,
    setModel,
    compact,
    listModels,
    listAgents,
    loadHistory,
    resumeSession,
    branchSession,
    clearError,
    reconnect,
  };
}

// ============================================================
// SINGLETON EXPORT — module only holds the factory result
// ============================================================

const store = createChatStore();

export const connected = store.connected;
export const connecting = store.connecting;
export const isStreaming = store.isStreaming;
export const reconnectFailed = store.reconnectFailed;
export const conversations = store.conversations;
export const activeConversationId = store.activeConversationId;
export const activeConversation = store.activeConversation;
export const agents = store.agents;
export const models = store.models;
export const sessions = store.sessions;
export const inputText = store.inputText;
export const error = store.error;
export const activeThinkingLevel = store.activeThinkingLevel;
export const activeAvailableThinkingLevels = store.activeAvailableThinkingLevels;
export const activeUsage = store.activeUsage;
export const chatSnapshot = store.chatSnapshot;

export const start = store.start;
export const stop = store.stop;
export const setInput = store.setInput;
export const clearInput = store.clearInput;
export const sendMessage = store.sendMessage;
export const createConversation = store.createConversation;
export const abort = store.abort;
export const switchConversation = store.switchConversation;
export const disposeConversation = store.disposeConversation;
export const setAgent = store.setAgent;
export const setThinkingLevel = store.setThinkingLevel;
export const setModel = store.setModel;
export const compact = store.compact;
export const listModels = store.listModels;
export const listAgents = store.listAgents;
export const loadHistory = store.loadHistory;
export const resumeSession = store.resumeSession;
export const branchSession = store.branchSession;
export const clearError = store.clearError;
export const reconnect = store.reconnect;
