/**
 * Session Manager
 * 
 * Manages SDK sessions and client connections.
 */

import {
  createAgentSession,
  SessionManager as PiSessionManager,
  AuthStorage,
  ModelRegistry,
  DefaultResourceLoader,
  type AgentSession,
} from '@mariozechner/pi-coding-agent';
import { getModel } from '@mariozechner/pi-ai';
import type { WebSocket } from 'ws';
import type { ServerMessage, ClientMessage, ConversationSummary } from '$lib/shared/types/events';
import type { SdkEvent } from '$lib/shared/types/sdk';

// ============================================================
// TYPES
// ============================================================

interface Conversation {
  id: string;
  session: AgentSession;
  title: string;
  clientIds: Set<string>;
  agent: string | null;
  createdAt: Date;
}

interface Client {
  ws: WebSocket;
  activeConversationId: string | null;
}

// ============================================================
// SESSION MANAGER CLASS
// ============================================================

export class SessionManagerClass {
  private conversations = new Map<string, Conversation>();
  private clients = new Map<string, Client>();
  private maxConversations = 20;

  // ============================================================
  // CLIENT MANAGEMENT
  // ============================================================

  connectClient(clientId: string, ws: WebSocket) {
    this.clients.set(clientId, {
      ws,
      activeConversationId: null,
    });
    console.log(`[SessionManager] Client connected: ${clientId}`);
  }

  disconnectClient(clientId: string) {
    const client = this.clients.get(clientId);
    if (!client) return;

    this.clients.delete(clientId);
    
    // Remove client from all conversations
    this.conversations.forEach(conv => {
      conv.clientIds.delete(clientId);
    });
    
    console.log(`[SessionManager] Client disconnected: ${clientId}`);
  }

  // ============================================================
  // CONVERSATION MANAGEMENT
  // ============================================================

  async createConversation(clientId: string, agent?: string, model?: string) {
    if (this.conversations.size >= this.maxConversations) {
      this.sendError(clientId, 'Maximum conversations reached');
      return;
    }

    const client = this.clients.get(clientId);
    if (!client) {
      console.error(`[SessionManager] Client not found: ${clientId}`);
      return;
    }

    const id = crypto.randomUUID();

    try {
      console.log(`[SessionManager] Creating conversation: ${id}`);

      // Determine model to use
      let modelToUse = undefined;
      if (model) {
        // Parse model string "provider/model-id" 
        const parts = model.split('/');
        if (parts.length === 2) {
          // Cast to any to avoid complex generic inference issues
          modelToUse = (getModel as any)(parts[0], parts[1]);
          if (modelToUse) {
            console.log(`[SessionManager] Using model: ${parts[0]}/${parts[1]}`);
          }
        }
      }

      // Create SDK session
      const { session } = await createAgentSession({
        sessionManager: PiSessionManager.inMemory(),
        authStorage: AuthStorage.create(),
        modelRegistry: new ModelRegistry(AuthStorage.create()),
        resourceLoader: new DefaultResourceLoader({
          cwd: process.cwd(),
        }),
        model: modelToUse,
      });

      // Subscribe to SDK events
      session.subscribe((sdkEvent) => {
        // Handle retry events
        if (sdkEvent.type === 'auto_retry_start') {
          console.log('[SessionManager] Retry:', (sdkEvent as any).errorMessage);
        }
        
        if (sdkEvent.type === 'auto_retry_end') {
          const conv = this.conversations.get(id);
          if (!(sdkEvent as any).success) {
            const errorMsg = (sdkEvent as any).finalError || 'Request failed';
            console.error('[SessionManager] Failed:', errorMsg);
            // Broadcast error to client
            if (conv) {
              this.broadcast(conv.clientIds, {
                type: 'ERROR',
                message: errorMsg,
                conversationId: id,
                code: 'API_ERROR'
              });
            }
          }
        }
        
        // Always forward SDK events to client
        const conv = this.conversations.get(id);
        if (conv) {
          this.broadcast(conv.clientIds, {
            type: 'SDK_EVENT',
            conversationId: id,
            event: sdkEvent as SdkEvent,
          });
        }
      });

      // Create conversation record
      const conversation: Conversation = {
        id,
        session,
        title: 'New Chat',
        clientIds: new Set([clientId]),
        agent: agent || null,
        createdAt: new Date(),
      };

      this.conversations.set(id, conversation);
      client.activeConversationId = id;

      // Notify client
      const summary: ConversationSummary = {
        id,
        title: conversation.title,
        createdAt: conversation.createdAt.toISOString(),
        agent: conversation.agent || undefined,
      };

      this.send(client, {
        type: 'CONVERSATION_CREATED',
        conversation: summary,
      });

      console.log(`[SessionManager] Conversation created: ${id}`);

    } catch (error) {
      console.error(`[SessionManager] Failed to create conversation:`, error);
      this.sendError(clientId, `Failed to create conversation: ${error}`);
    }
  }

  disposeConversation(conversationId: string) {
    const conv = this.conversations.get(conversationId);
    if (!conv) return;

    conv.session.dispose();
    this.conversations.delete(conversationId);

    // Notify clients
    this.broadcast(conv.clientIds, {
      type: 'CONVERSATION_DISPOSED',
      conversationId,
    });

    console.log(`[SessionManager] Conversation disposed: ${conversationId}`);
  }

  switchConversation(conversationId: string, clientId: string) {
    const conv = this.conversations.get(conversationId);
    const client = this.clients.get(clientId);

    if (!conv || !client) return;

    conv.clientIds.add(clientId);
    client.activeConversationId = conversationId;

    console.log(`[SessionManager] Client ${clientId} switched to ${conversationId}`);
  }

  // ============================================================
  // MESSAGING
  // ============================================================

  sendMessage(conversationId: string, text: string, images?: any[]) {
    const conv = this.conversations.get(conversationId);
    if (!conv) {
      console.warn(`[SessionManager] Conversation not found: ${conversationId}`);
      return;
    }

    if (conv.session.isStreaming) {
      console.warn(`[SessionManager] Conversation ${conversationId} is already streaming`);
      return;
    }

    console.log(`[SessionManager] Sending message to ${conversationId}`);
    conv.session.prompt(text, { images });
  }

  abort(conversationId: string) {
    const conv = this.conversations.get(conversationId);
    if (!conv) return;

    console.log(`[SessionManager] Aborting ${conversationId}`);
    conv.session.abort();
  }

  // ============================================================
  // AGENTS
  // ============================================================

  async setAgent(conversationId: string, agent: string | null) {
    const oldConv = this.conversations.get(conversationId);
    if (!oldConv) return;

    console.log(`[SessionManager] Setting agent to "${agent}" for ${conversationId}`);

    // Dispose old session
    oldConv.session.dispose();

    try {
      // Create new session
      const { session } = await createAgentSession({
        sessionManager: PiSessionManager.inMemory(),
        authStorage: AuthStorage.create(),
        modelRegistry: new ModelRegistry(AuthStorage.create()),
        resourceLoader: new DefaultResourceLoader({
          cwd: process.cwd(),
        }),
      });

      // Subscribe to events
      session.subscribe((sdkEvent) => {
        const conv = this.conversations.get(conversationId);
        if (conv) {
          this.broadcast(conv.clientIds, {
            type: 'SDK_EVENT',
            conversationId,
            event: sdkEvent as SdkEvent,
          });
        }
      });

      // Update conversation
      oldConv.session = session;
      oldConv.agent = agent;

    } catch (error) {
      console.error(`[SessionManager] Failed to set agent:`, error);
      this.broadcast(oldConv.clientIds, {
        type: 'ERROR',
        message: `Failed to set agent: ${error}`,
        conversationId,
      });
    }
  }

  // ============================================================
  // MESSAGE HANDLING
  // ============================================================

  handleMessage(clientId: string, msg: ClientMessage) {
    switch (msg.type) {
      case 'CREATE_CONVERSATION':
        this.createConversation(clientId, msg.agent, msg.model);
        break;

      case 'SEND_MESSAGE':
        this.sendMessage(msg.conversationId, msg.text, msg.images);
        break;

      case 'ABORT':
        this.abort(msg.conversationId);
        break;

      case 'SWITCH_CONVERSATION':
        this.switchConversation(msg.conversationId, clientId);
        break;

      case 'DISPOSE_CONVERSATION':
        this.disposeConversation(msg.conversationId);
        break;

      case 'SET_AGENT':
        this.setAgent(msg.conversationId, msg.agent);
        break;

      case 'LOAD_HISTORY':
        console.log('[SessionManager] LOAD_HISTORY not implemented');
        break;

      case 'FORK_SESSION':
        console.log('[SessionManager] FORK_SESSION not implemented');
        break;
    }
  }

  // ============================================================
  // HELPERS
  // ============================================================

  private send(client: Client, message: ServerMessage) {
    if (client.ws.readyState === 1) { // WebSocket.OPEN
      client.ws.send(JSON.stringify(message));
    }
  }

  private sendError(clientId: string, message: string) {
    const client = this.clients.get(clientId);
    if (client) {
      this.send(client, { type: 'ERROR', message });
    }
  }

  private broadcast(clientIds: Set<string>, message: ServerMessage) {
    const payload = JSON.stringify(message);
    clientIds.forEach(clientId => {
      const client = this.clients.get(clientId);
      if (client && client.ws.readyState === 1) {
        client.ws.send(payload);
      }
    });
  }
}

// Singleton instance
export const sessionManager = new SessionManagerClass();
