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
import { createAssistantMessage } from '$lib/shared/types/conversation';

// ============================================================
// SIMPLE STATE - Using array instead of Map for Svelte 5 reactivity
// ============================================================

interface WebSocketState {
  connected: boolean;
  connecting: boolean;
  conversations: Conversation[];  // Array for better reactivity
  activeConversationId: string | null;
  sessions: SessionInfo[];
  error: string | null;
}

function createWebSocketStore() {
  const { subscribe, set, update } = writable<WebSocketState>({
    connected: false,
    connecting: false,
    conversations: [],
    activeConversationId: null,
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
        
      case 'HISTORY_LOADED':
        update(s => ({ ...s, sessions: msg.sessions }));
        break;
        
      case 'ERROR':
        update(s => ({ ...s, error: msg.message }));
        console.error('[WebSocket] Server error:', msg.message);
        break;
        
      case 'SDK_ERROR':
        // Handle error events from server
        update(s => ({ ...s, error: msg.message }));
        break;
    }
  }
  
  function handleConversationCreated(summary: ConversationSummary) {
    const conversation: Conversation = {
      id: summary.id,
      title: summary.title,
      messages: [],
      agent: summary.agent || null,
      model: summary.model || null,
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
    console.log('[Store] SDK Event:', event.type);
    
    update(s => {
      const convIndex = s.conversations.findIndex(c => c.id === conversationId);
      if (convIndex === -1) {
        console.warn('[Store] Conversation not found:', conversationId);
        return s;
      }
      
      const conv = s.conversations[convIndex];
      const newMessages = [...conv.messages];
      let messagesChanged = false;
      
      switch (event.type) {
        case 'message_start':
          const newMsg = createAssistantMessage();
          newMessages.push(newMsg);
          messagesChanged = true;
          conv.isStreaming = true;
          console.log('[Store] Message started');
          break;
          
        case 'message_update':
          const lastMsg = newMessages[newMessages.length - 1] as AssistantMessage | undefined;
          if (lastMsg?.role === 'assistant' && lastMsg.isStreaming) {
            if (event.assistantMessageEvent?.type === 'text_delta') {
              lastMsg.content = (lastMsg.content || '') + event.assistantMessageEvent.delta;
              messagesChanged = true;
            } else if (event.assistantMessageEvent?.type === 'thinking_delta') {
              lastMsg.thinking = (lastMsg.thinking || '') + event.assistantMessageEvent.delta;
              messagesChanged = true;
            }
          }
          break;
          
        case 'tool_execution_start':
          const assistantWithTools = newMessages.find(
            m => m.role === 'assistant' && (m as AssistantMessage).isStreaming
          ) as AssistantMessage | undefined;
          if (assistantWithTools) {
            assistantWithTools.toolCalls.push({
              id: event.toolCallId,
              name: event.toolName,
              args: event.args,
              status: 'running',
            });
            messagesChanged = true;
          }
          break;
          
        case 'tool_execution_end':
          const toolMsg = newMessages.find(
            m => m.role === 'assistant' && (m as AssistantMessage).isStreaming
          ) as AssistantMessage | undefined;
          if (toolMsg) {
            const toolCall = toolMsg.toolCalls.find(tc => tc.id === event.toolCallId);
            if (toolCall) {
              toolCall.status = event.isError ? 'error' : 'completed';
              toolCall.result = event.result;
              if (event.isError) {
                toolCall.error = String(event.result);
              }
              messagesChanged = true;
            }
          }
          break;
          
        case 'agent_end':
          const streamingMsg = newMessages.find(
            m => m.role === 'assistant' && (m as AssistantMessage).isStreaming
          ) as AssistantMessage | undefined;
          if (streamingMsg) {
            streamingMsg.isStreaming = false;
            messagesChanged = true;
          }
          conv.isStreaming = false;
          
          // Auto-title
          if (conv.title === 'New Chat' && newMessages.length > 0) {
            const firstUserMsg = newMessages.find(m => m.role === 'user');
            if (firstUserMsg) {
              conv.title = firstUserMsg.content.slice(0, 50) + (firstUserMsg.content.length > 50 ? '...' : '');
            }
          }
          console.log('[Store] Agent ended');
          break;
          
        case 'auto_retry_start':
          // Update state to show retrying
          conv.isStreaming = true;
          break;
          
        case 'auto_retry_end':
          // Final state - will be handled by subsequent agent_end
          break;
      }
      
      // Create new conversation with updated messages
      const newConv = { ...conv, messages: newMessages, updatedAt: new Date() };
      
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
  
  function createConversation(options: { agent?: string; model?: string } = {}) {
    // Use stored model if not provided in options
    const model = options.model || currentModel;
    send({ type: 'CREATE_CONVERSATION', ...options, model });
  }
  
  function sendMessage(conversationId: string, text: string, images?: any[]) {
    // Optimistic update
    update(s => {
      const convIndex = s.conversations.findIndex(c => c.id === conversationId);
      if (convIndex === -1) return s;
      
      const conv = s.conversations[convIndex];
      const newMessages = [...conv.messages, {
        role: 'user',
        id: crypto.randomUUID(),
        content: text,
        images,
        timestamp: Date.now(),
      }];
      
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
  
  function clearError() {
    update(s => ({ ...s, error: null }));
  }
  
  // Store selected model for new conversations
  let currentModel = '';
  
  function setModel(model: string) {
    currentModel = model;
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
    loadHistory,
    forkSession,
    clearError,
    setModel,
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
export const sessions = derived(wsStore, $s => $s.sessions);
export const error = derived(wsStore, $s => $s.error);