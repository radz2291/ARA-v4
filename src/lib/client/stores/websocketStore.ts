/**
 * WebSocket Store
 * 
 * Manages WebSocket connection and conversation state on the client.
 */

import { writable, derived, get } from 'svelte/store';
import type {
  ClientMessage,
  ServerMessage,
  ConversationSummary,
  SessionInfo,
} from '$lib/shared/types/events';
import type {
  Conversation,
  DisplayMessage,
  AssistantMessage,
} from '$lib/shared/types/conversation';
import { createAssistantMessage, createUserMessage } from '$lib/shared/types/conversation';

// ============================================================
// SIMPLE STATE - Using array instead of Map for Svelte 5 reactivity
// ============================================================

interface WebSocketState {
  connected: boolean;
  connecting: boolean;
  conversations: Conversation[];  // Array for better reactivity
  activeConversationId: string | null;
  agents: import('$lib/shared/types/events').AgentInfo[];
  sessions: SessionInfo[];
  error: string | null;
}

function createWebSocketStore() {
  const { subscribe, set, update } = writable<WebSocketState>({
    connected: false,
    connecting: false,
    conversations: [],
    activeConversationId: null,
    agents: [],
    sessions: [],
    error: null,
  });
  
  let ws: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempts = 0;
  const maxReconnectAttempts = 10;
  const baseReconnectDelay = 1000;
  
  // ============================================================
  // CONNECTION MANAGEMENT
  // ============================================================
  
  function connect(url: string = 'ws://localhost:8080') {
    if (ws?.readyState === WebSocket.OPEN || ws?.readyState === WebSocket.CONNECTING) {
      return;
    }
    
    update(s => ({ ...s, connecting: true, error: null }));
    ws = new WebSocket(url);
    
    ws.onopen = () => {
      reconnectAttempts = 0;
      update(s => ({ ...s, connected: true, connecting: false, error: null }));
      console.log('[WebSocket] Connected');
    };
    
    ws.onmessage = (event) => {
      try {
        const msg: ServerMessage = JSON.parse(event.data);
        handleMessage(msg);
      } catch (err) {
        console.error('[WebSocket] Failed to parse message:', err);
      }
    };
    
    ws.onclose = () => {
      update(s => ({ ...s, connected: false, connecting: false }));
      console.log('[WebSocket] Disconnected');
      
      if (reconnectAttempts < maxReconnectAttempts) {
        const delay = Math.min(baseReconnectDelay * Math.pow(2, reconnectAttempts), 30000);
        reconnectTimer = setTimeout(() => {
          reconnectAttempts++;
          connect(url);
        }, delay);
      } else {
        update(s => ({ ...s, error: 'Connection lost. Please refresh the page.' }));
      }
    };
    
    ws.onerror = (error) => {
      console.error('[WebSocket] Error:', error);
      update(s => ({ ...s, error: 'WebSocket error' }));
    };
  }
  
  function disconnect() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    reconnectAttempts = maxReconnectAttempts;
    ws?.close();
    ws = null;
  }
  
  // ============================================================
  // MESSAGE HANDLING
  // ============================================================
  
  function handleMessage(msg: ServerMessage) {
    switch (msg.type) {
      case 'CONVERSATION_CREATED':
        handleConversationCreated(msg.conversation);
        break;
        
      case 'CONVERSATION_DISPOSED':
        handleConversationDisposed(msg.conversationId);
        break;
        
      case 'SDK_EVENT':
        handleSdkEvent(msg.conversationId, msg.event);
        break;
        
      case 'CONVERSATIONS_LIST':
        handleConversationsList(msg.conversations);
        break;
        
      case 'AGENTS_LIST':
        update(s => ({ ...s, agents: msg.agents }));
        break;
      
      case 'CONVERSATION_UPDATED':
        update(s => ({
          ...s,
          conversations: s.conversations.map(c =>
            c.id === msg.conversationId
              ? { ...c, agent: msg.agent }
              : c
          ),
        }));
        break;
        
      case 'HISTORY_LOADED':
        update(s => ({ ...s, sessions: msg.sessions }));
        break;
        
      case 'ERROR':
        update(s => ({ ...s, error: msg.message }));
        console.error('[WebSocket] Server error:', msg.message);
        break;
    }
  }
  
  function handleConversationCreated(summary: ConversationSummary) {
    const conversation: Conversation = {
      id: summary.id,
      title: summary.title,
      messages: [],
      agent: summary.agent || null,
      isStreaming: false,
      createdAt: new Date(summary.createdAt),
      updatedAt: new Date(),
    };
    
    update(s => {
      const newConversations = [...s.conversations, conversation];
      return {
        ...s,
        conversations: newConversations,
        activeConversationId: summary.id,
        error: null,
      };
    });
    
    console.log(`[Store] Conversation created: ${summary.id}`);
  }
  
  function handleConversationsList(summaries: ConversationSummary[]) {
    update(s => {
      // Build conversations from server data, preserving any we already have
      const existingMap = new Map(s.conversations.map(c => [c.id, c]));
      const restored: Conversation[] = [];
      
      for (const summary of summaries) {
        const existing = existingMap.get(summary.id);
        if (existing) {
          // We already have this one (e.g. just created), keep it
          restored.push(existing);
        } else {
          // Restore from server
          restored.push({
            id: summary.id,
            title: summary.title,
            messages: [],
            agent: summary.agent || null,
            isStreaming: false,
            createdAt: new Date(summary.createdAt),
            updatedAt: new Date(),
          });
        }
      }
      
      // Set active to the most recently updated conversation if we don't have one
      const activeId = s.activeConversationId || (restored.length > 0 ? restored[restored.length - 1].id : null);
      
      console.log(`[Store] Restored ${restored.length} conversations from server`);
      return { ...s, conversations: restored, activeConversationId: activeId };
    });
  }

  function handleConversationDisposed(id: string) {
    update(s => {
      const newConversations = s.conversations.filter(c => c.id !== id);
      return {
        ...s,
        conversations: newConversations,
        activeConversationId: s.activeConversationId === id ? null : s.activeConversationId,
      };
    });
    
    console.log(`[Store] Conversation disposed: ${id}`);
  }
  
  function handleSdkEvent(conversationId: string, event: any) {
    update(s => {
      const convIndex = s.conversations.findIndex(c => c.id === conversationId);
      if (convIndex === -1) {
        return s;
      }
      
      const conv = s.conversations[convIndex];
      let newMessages = [...conv.messages];
      let newIsStreaming = conv.isStreaming;
      let newTitle = conv.title;
      
      switch (event.type) {
        case 'message_start':
          // Find any existing streaming assistant message
          const existingStreamingIndex = newMessages.findIndex(
            m => m.role === 'assistant' && (m as AssistantMessage).isStreaming
          );
          
          if (existingStreamingIndex === -1) {
            // No existing streaming assistant, create new one
            newMessages = [...newMessages, createAssistantMessage()];
            newIsStreaming = true;
          }
          // If streaming assistant already exists, do nothing (don't create duplicate)
          break;
          
        case 'message_update':
          // Find the streaming assistant message and update it (immutably)
          const lastMsgIndex = newMessages.length - 1;
          const lastMsg = newMessages[lastMsgIndex];
          
          if (lastMsg?.role === 'assistant' && (lastMsg as AssistantMessage).isStreaming) {
            const assistantMsg = lastMsg as AssistantMessage;
            const assistantMessageEvent = event.assistantMessageEvent;
            
            if (assistantMessageEvent?.type === 'text_delta') {
              newMessages[lastMsgIndex] = {
                ...assistantMsg,
                content: (assistantMsg.content || '') + assistantMessageEvent.delta,
              };
            } else if (assistantMessageEvent?.type === 'thinking_delta') {
              newMessages[lastMsgIndex] = {
                ...assistantMsg,
                thinking: (assistantMsg.thinking || '') + assistantMessageEvent.delta,
              };
            }
          }
          break;
          
        case 'tool_execution_start':
          // Add tool call to the streaming message
          const toolMsgIndex = newMessages.findIndex(
            m => m.role === 'assistant' && (m as AssistantMessage).isStreaming
          );
          if (toolMsgIndex !== -1) {
            const toolMsg = newMessages[toolMsgIndex] as AssistantMessage;
            newMessages[toolMsgIndex] = {
              ...toolMsg,
              toolCalls: [
                ...toolMsg.toolCalls,
                {
                  id: event.toolCallId,
                  name: event.toolName,
                  args: event.args,
                  status: 'running' as const,
                },
              ],
            };
          }
          break;
          
        case 'tool_execution_end':
          // Update tool call status
          const toolEndIndex = newMessages.findIndex(
            m => m.role === 'assistant' && (m as AssistantMessage).isStreaming
          );
          if (toolEndIndex !== -1) {
            const toolEndMsg = newMessages[toolEndIndex] as AssistantMessage;
            const toolCalls = toolEndMsg.toolCalls.map(tc => 
              tc.id === event.toolCallId
                ? {
                    ...tc,
                    status: event.isError ? 'error' as const : 'completed' as const,
                    result: event.result,
                    error: event.isError ? String(event.result) : undefined,
                  }
                : tc
            );
            newMessages[toolEndIndex] = {
              ...toolEndMsg,
              toolCalls,
            };
          }
          break;
          
        case 'agent_end':
          // Mark streaming as complete
          const streamingIndex = newMessages.findIndex(
            m => m.role === 'assistant' && (m as AssistantMessage).isStreaming
          );
          if (streamingIndex !== -1) {
            const streamingMsg = newMessages[streamingIndex] as AssistantMessage;
            newMessages[streamingIndex] = {
              ...streamingMsg,
              isStreaming: false,
            };
          }
          newIsStreaming = false;
          
          // Auto-title
          if (newTitle === 'New Chat' && newMessages.length > 0) {
            const firstUserMsg = newMessages.find(m => m.role === 'user');
            if (firstUserMsg) {
              newTitle = firstUserMsg.content.slice(0, 50) + (firstUserMsg.content.length > 50 ? '...' : '');
            }
          }
          break;
          
        case 'auto_retry_start':
          newIsStreaming = true;
          break;
          
        case 'auto_retry_end':
          // Will be handled by subsequent agent_end
          break;
      }
      
      // Create new conversation with updated state
      const newConv = { 
        ...conv, 
        messages: newMessages, 
        isStreaming: newIsStreaming,
        title: newTitle,
        updatedAt: new Date() 
      };
      
      const newConversations = [...s.conversations];
      newConversations[convIndex] = newConv;
      
      return { ...s, conversations: newConversations };
    });
  }
  
  // ============================================================
  // SEND METHODS
  // ============================================================
  
  function send(msg: ClientMessage) {
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    } else {
      console.error('[WebSocket] Cannot send - not connected');
      update(s => ({ ...s, error: 'Not connected to server' }));
    }
  }
  
  function createConversation(options: { agent?: string } = {}) {
    send({ type: 'CREATE_CONVERSATION', ...options });
  }
  
  function sendMessage(conversationId: string, text: string, images?: any[]) {
    // Optimistic update
    update(s => {
      const convIndex = s.conversations.findIndex(c => c.id === conversationId);
      if (convIndex === -1) return s;
      
      const conv = s.conversations[convIndex];
      const newMessages = [...conv.messages, createUserMessage(text, images)];
      
      const newConv = { ...conv, messages: newMessages, updatedAt: new Date() };
      const newConversations = [...s.conversations];
      newConversations[convIndex] = newConv;
      
      return { ...s, conversations: newConversations };
    });
    
    send({ type: 'SEND_MESSAGE', conversationId, text, images });
  }
  
  function abort(conversationId: string) {
    send({ type: 'ABORT', conversationId });
  }
  
  function switchConversation(conversationId: string) {
    update(s => ({ ...s, activeConversationId: conversationId }));
    send({ type: 'SWITCH_CONVERSATION', conversationId });
  }
  
  function disposeConversation(conversationId: string) {
    send({ type: 'DISPOSE_CONVERSATION', conversationId });
  }
  
  function setAgent(conversationId: string, agent: string | null) {
    send({ type: 'SET_AGENT', conversationId, agent });
  }
  
  function loadHistory() {
    send({ type: 'LOAD_HISTORY' });
  }
  
  function forkSession(sessionPath: string) {
    send({ type: 'FORK_SESSION', sessionPath });
  }
  
  function listAgents() {
    send({ type: 'LIST_AGENTS' });
  }
  
  function clearError() {
    update(s => ({ ...s, error: null }));
  }
  
  return {
    subscribe,
    connect,
    disconnect,
    createConversation,
    sendMessage,
    abort,
    switchConversation,
    disposeConversation,
    setAgent,
    listAgents,
    loadHistory,
    forkSession,
    clearError,
  };
}

export const wsStore = createWebSocketStore();

// ============================================================
// DERIVED STORES
// ============================================================

export const connected = derived(wsStore, $s => $s.connected);
export const connecting = derived(wsStore, $s => $s.connecting);
export const conversations = derived(wsStore, $s => 
  $s.conversations.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
);
export const activeConversationId = derived(wsStore, $s => $s.activeConversationId);
export const activeConversation = derived(wsStore, $s => 
  $s.conversations.find(c => c.id === $s.activeConversationId)
);
export const agents = derived(wsStore, $s => $s.agents);
export const sessions = derived(wsStore, $s => $s.sessions);
export const error = derived(wsStore, $s => $s.error);