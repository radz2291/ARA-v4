/**
 * WebSocket Store
 */

import { writable, derived } from 'svelte/store';
import type { 
  ClientMessage, 
  ServerMessage, 
  ConversationSummary,
  AgentMessage,
  SessionInfo,
  AgentInfo,
  LibraryItem,
} from '@ara-v4/shared';

interface ConnectionState {
  connected: boolean;
  connecting: boolean;
  error: string | null;
}

interface AppState {
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  messages: Record<string, AgentMessage[]>;
  streaming: Record<string, boolean>;
  currentText: Record<string, string>;
  history: SessionInfo[];
  agents: AgentInfo[];
  skills: LibraryItem[];
  prompts: LibraryItem[];
}

export const connection = writable<ConnectionState>({
  connected: false,
  connecting: false,
  error: null,
});

export const appState = writable<AppState>({
  conversations: [],
  activeConversationId: null,
  messages: {},
  streaming: {},
  currentText: {},
  history: [],
  agents: [],
  skills: [],
  prompts: [],
});

export const activeMessages = derived(appState, ($s) => 
  $s.activeConversationId ? $s.messages[$s.activeConversationId] ?? [] : []
);

export const isStreaming = derived(appState, ($s) => 
  $s.activeConversationId ? $s.streaming[$s.activeConversationId] ?? false : false
);

let ws: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

export function connect() {
  if (ws?.readyState === WebSocket.OPEN) return;
  
  connection.update(s => ({ ...s, connecting: true, error: null }));
  
  // Use relative WebSocket URL - Vite proxy handles /ws -> ws://localhost:8080
  // In production, this would need to be configured via environment variable
  const wsUrl = typeof window !== 'undefined' 
    ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`
    : 'ws://localhost:8080';
  
  ws = new WebSocket(wsUrl);
  
  ws.onopen = () => {
    connection.update(s => ({ ...s, connected: true, connecting: false, error: null }));
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  };
  
  ws.onmessage = (event) => {
    try {
      const msg: ServerMessage = JSON.parse(event.data);
      handleMessage(msg);
    } catch {}
  };
  
  ws.onclose = () => {
    connection.update(s => ({ ...s, connected: false, connecting: false }));
    ws = null;
    if (!reconnectTimer) {
      reconnectTimer = setTimeout(connect, 3000);
    }
  };
  
  ws.onerror = () => {
    connection.update(s => ({ ...s, error: 'Connection error' }));
  };
}

function handleMessage(msg: ServerMessage) {
  switch (msg.type) {
    case 'CONVERSATION_CREATED':
      appState.update(s => ({
        ...s,
        conversations: [...s.conversations, msg.conversation],
        activeConversationId: msg.conversation.id,
        messages: { ...s.messages, [msg.conversation.id]: [] },
        streaming: { ...s.streaming, [msg.conversation.id]: false },
        currentText: { ...s.currentText, [msg.conversation.id]: '' },
      }));
      break;
      
    case 'CONVERSATION_STATE':
      appState.update(s => ({
        ...s,
        messages: { ...s.messages, [msg.conversationId]: msg.messages },
      }));
      break;
      
    case 'text_delta':
      appState.update(s => {
        const current = s.currentText[msg.conversationId] ?? '';
        return { ...s, currentText: { ...s.currentText, [msg.conversationId]: current + msg.delta } };
      });
      break;
      
    case 'thinking_delta':
      // Currently thinking is displayed inline with text
      // Could add separate thinking display in the future
      break;
      
    case 'message_start':
      appState.update(s => ({
        ...s,
        streaming: { ...s.streaming, [msg.conversationId]: true },
      }));
      break;
      
    case 'message_end':
    case 'agent_end':
      appState.update(s => ({
        ...s,
        streaming: { ...s.streaming, [msg.conversationId]: false },
        currentText: { ...s.currentText, [msg.conversationId]: '' },
      }));
      if (msg.type === 'agent_end') {
        appState.update(s => ({
          ...s,
          messages: { ...s.messages, [msg.conversationId]: msg.messages },
        }));
      }
      break;
      
    case 'HISTORY_LIST':
      appState.update(s => ({ ...s, history: msg.sessions }));
      break;
      
    case 'AGENTS_LIST':
      appState.update(s => ({ ...s, agents: msg.agents }));
      break;
      
    case 'LIBRARY_LIST':
      appState.update(s => ({ ...s, skills: msg.skills, prompts: msg.prompts }));
      break;
  }
}

function send(msg: ClientMessage) {
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
    return true;
  }
  return false;
}

export function createConversation(config: any = {}) {
  return send({ type: 'CREATE_CONVERSATION', config });
}

export function sendMessage(conversationId: string, text: string) {
  appState.update(s => {
    const messages = s.messages[conversationId] ?? [];
    return {
      ...s,
      streaming: { ...s.streaming, [conversationId]: true },
      currentText: { ...s.currentText, [conversationId]: '' },
      messages: {
        ...s.messages,
        [conversationId]: [...messages, {
          id: crypto.randomUUID(),
          role: 'user' as const,
          content: text,
          timestamp: new Date().toISOString(),
        }],
      },
    };
  });
  return send({ type: 'SEND_MESSAGE', conversationId, text });
}

export function abort(conversationId: string) {
  return send({ type: 'ABORT', conversationId });
}

export function switchConversation(conversationId: string) {
  appState.update(s => ({ ...s, activeConversationId: conversationId }));
  return send({ type: 'SWITCH_CONVERSATION', conversationId });
}

export function disposeConversation(conversationId: string) {
  return send({ type: 'DISPOSE_CONVERSATION', conversationId });
}

export function listHistory() { return send({ type: 'LIST_HISTORY' }); }
export function listAgents() { return send({ type: 'LIST_AGENTS' }); }
export function listLibrary() { return send({ type: 'LIST_LIBRARY' }); }

if (typeof window !== 'undefined') {
  setTimeout(connect, 100);
}
