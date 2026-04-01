/**
 * Session Manager Machine
 * 
 * Core orchestration machine that manages SDK sessions and client connections.
 * 
 * Agent switching is metadata-only — no session disposal.
 * Agent system prompts are injected per-turn via the before_agent_start extension hook,
 * matching the pattern used in the multi-agent extension.
 */

import { setup, assign, fromPromise } from 'xstate';
import {
  createAgentSession,
  SessionManager as PiSessionManager,
  AuthStorage,
  ModelRegistry,
  DefaultResourceLoader,
  type AgentSession,
  type ExtensionAPI,
  type BeforeAgentStartEvent,
} from '@mariozechner/pi-coding-agent';
import type { WebSocket } from 'ws';
import type { ServerMessage, ConversationSummary, SdkEvent } from '$lib/shared/types';
import { loadAgentSystemPromptByName } from '$lib/server/agents';

// ============================================================
// TYPES
// ============================================================

export interface Conversation {
  id: string;
  session: AgentSession;
  title: string;
  clientIds: Set<string>;
  agent: string | null;
  createdAt: Date;
}

export interface Client {
  ws: WebSocket;
  activeConversationId: string | null;
}

export interface SessionManagerContext {
  conversations: Map<string, Conversation>;
  clients: Map<string, Client>;
  maxConversations: number;
  pendingClientId: string | null;
  pendingAgent: string | null;
}

export type SessionManagerEvent =
  | { type: 'CLIENT_CONNECTED'; clientId: string; ws: WebSocket }
  | { type: 'CLIENT_DISCONNECTED'; clientId: string }
  | { type: 'CREATE_CONVERSATION'; clientId: string; agent?: string }
  | { type: 'DISPOSE_CONVERSATION'; conversationId: string }
  | { type: 'SEND_MESSAGE'; conversationId: string; text: string; images?: import('$lib/shared/types').ImageContent[] }
  | { type: 'ABORT'; conversationId: string }
  | { type: 'SWITCH_CONVERSATION'; conversationId: string; clientId: string }
  | { type: 'SET_AGENT'; conversationId: string; agent: string | null };

// ============================================================
// HELPERS
// ============================================================

function broadcastToClients(
  clients: Map<string, Client>,
  clientIds: Set<string>,
  message: ServerMessage
): void {
  const payload = JSON.stringify(message);
  clientIds.forEach(clientId => {
    const client = clients.get(clientId);
    if (client && client.ws.readyState === 1) {
      client.ws.send(payload);
    }
  });
}

function sendToClient(client: Client, message: ServerMessage): void {
  if (client.ws.readyState === 1) {
    client.ws.send(JSON.stringify(message));
  }
}

// ============================================================
// AGENT SYSTEM PROMPT INJECTION
// ============================================================

/**
 * Map of conversation ID → agent name.
 * Shared mutable ref that the before_agent_start extension reads each turn.
 * Updated by SET_AGENT without touching the session.
 */
const conversationAgents = new Map<string, string | null>();

// ============================================================
// SESSION CREATION
// ============================================================

/**
 * Create an SDK session with an optional agent.
 * 
 * The agent's system prompt is injected via before_agent_start extension,
 * NOT via systemPromptOverride. This means:
 *   - The session is never destroyed when switching agents
 *   - The agent's personality takes effect on the NEXT turn
 *   - Conversation history is fully preserved
 */
async function createSdkSession(agentName?: string | null, conversationId?: string): Promise<AgentSession> {
  // Capture the agent name in a closure that the extension can read each turn.
  // This is a mutable ref — SET_AGENT updates it without recreating the session.
  const agentRef = { current: agentName ?? null };
  
  // If we know the conversationId, register the agent ref
  if (conversationId) {
    conversationAgents.set(conversationId, agentName ?? null);
  }
  
  // Create extension factory that closes over the agent ref
  const agentExtensionFactory = (pi: ExtensionAPI): void => {
    pi.on('before_agent_start', (event: BeforeAgentStartEvent) => {
      const currentAgent = agentRef.current;
      
      if (!currentAgent) {
        return {}; // No agent — use default system prompt
      }
      
      const systemPrompt = loadAgentSystemPromptByName(currentAgent, process.cwd());
      if (!systemPrompt) {
        console.warn(`[SessionManager] Agent "${currentAgent}" has no SYSTEM.md, using default`);
        return {};
      }
      
      console.log(`[SessionManager] Injecting agent "${currentAgent}" system prompt (${systemPrompt.length} chars)`);
      
      return {
        systemPrompt: `${event.systemPrompt}\n\n---\n\n# Agent: ${currentAgent}\n\n${systemPrompt}`,
      };
    });
  };
  
  const loader = new DefaultResourceLoader({
    cwd: process.cwd(),
    extensionFactories: [agentExtensionFactory],
  });
  await loader.reload();
  
  const { session } = await createAgentSession({
    sessionManager: PiSessionManager.inMemory(),
    authStorage: AuthStorage.create(),
    modelRegistry: new ModelRegistry(AuthStorage.create()),
    resourceLoader: loader,
  });
  
  // Store the agentRef on the session so SET_AGENT can update it later
  (session as any)._araAgentRef = agentRef;
  
  return session;
}

/**
 * Update the agent for an existing session without recreating it.
 * Updates the mutable ref that before_agent_start reads each turn.
 */
function updateSessionAgent(session: AgentSession, agentName: string | null): void {
  const agentRef = (session as any)._araAgentRef;
  if (agentRef) {
    agentRef.current = agentName;
    console.log(`[SessionManager] Updated session agent ref to "${agentName}"`);
  }
}

// Store reference to context for SDK event forwarding
let contextRef: SessionManagerContext | null = null;

// ============================================================
// MACHINE DEFINITION
// ============================================================

export const sessionManagerMachine = setup({
  types: {
    context: {} as SessionManagerContext,
    events: {} as SessionManagerEvent,
  },
  actors: {
    createSdkSession: fromPromise(({ input }: { input: { agent?: string } }) => createSdkSession(input.agent)),
  },
}).createMachine({
  id: 'session-manager',
  initial: 'ready',
  context: {
    conversations: new Map(),
    clients: new Map(),
    maxConversations: 20,
    pendingClientId: null,
    pendingAgent: null,
  },
  states: {
    ready: {
      entry: [({ context }) => {
        contextRef = context;
      }],
      on: {
        CLIENT_CONNECTED: {
          actions: [assign(({ context, event }) => {
            const newClients = new Map(context.clients);
            newClients.set(event.clientId, {
              ws: event.ws,
              activeConversationId: null,
            });
            console.log(`[SessionManager] Client connected: ${event.clientId}`);

            // Send existing conversations to the newly connected client
            if (context.conversations.size > 0) {
              const summaries: ConversationSummary[] = [];
              context.conversations.forEach(conv => {
                conv.clientIds.add(event.clientId);
                summaries.push({
                  id: conv.id,
                  title: conv.title,
                  createdAt: conv.createdAt.toISOString(),
                  agent: conv.agent || undefined,
                });
              });
              sendToClient(newClients.get(event.clientId)!, {
                type: 'CONVERSATIONS_LIST',
                conversations: summaries,
              });
              console.log(`[SessionManager] Sent ${summaries.length} existing conversations to client ${event.clientId}`);
            }

            return { ...context, clients: newClients };
          })],
        },
        CLIENT_DISCONNECTED: {
          actions: [assign(({ context, event }) => {
            const newClients = new Map(context.clients);
            newClients.delete(event.clientId);
            const newConversations = new Map(context.conversations);
            newConversations.forEach(conv => {
              conv.clientIds.delete(event.clientId);
            });
            console.log(`[SessionManager] Client disconnected: ${event.clientId}`);
            return { ...context, clients: newClients, conversations: newConversations };
          })],
        },
        CREATE_CONVERSATION: {
          guard: ({ context }) => context.conversations.size < context.maxConversations,
          target: 'creatingConversation',
          actions: [assign(({ context, event }) => ({
            ...context,
            pendingClientId: event.clientId,
            pendingAgent: event.agent ?? null,
          }))],
        },
        DISPOSE_CONVERSATION: {
          guard: ({ context, event }) => context.conversations.has(event.conversationId),
          actions: [assign(({ context, event }) => {
            const conv = context.conversations.get(event.conversationId);
            if (conv) {
              conv.session.dispose();
              conversationAgents.delete(event.conversationId);
              broadcastToClients(context.clients, conv.clientIds, {
                type: 'CONVERSATION_DISPOSED',
                conversationId: event.conversationId,
              });
              const newConversations = new Map(context.conversations);
              newConversations.delete(event.conversationId);
              console.log(`[SessionManager] Conversation disposed: ${event.conversationId}`);
              return { ...context, conversations: newConversations };
            }
            return context;
          })],
        },
        SEND_MESSAGE: {
          guard: ({ context, event }) => context.conversations.has(event.conversationId),
          actions: [({ context, event }) => {
            const conv = context.conversations.get(event.conversationId);
            if (conv && !conv.session.isStreaming) {
              console.log(`[SessionManager] Sending message to ${event.conversationId}${conv.agent ? ` (agent: ${conv.agent})` : ''}`);
              conv.session.prompt(event.text, { images: event.images });
            }
          }],
        },
        ABORT: {
          guard: ({ context, event }) => context.conversations.has(event.conversationId),
          actions: [({ context, event }) => {
            const conv = context.conversations.get(event.conversationId);
            if (conv) {
              console.log(`[SessionManager] Aborting ${event.conversationId}`);
              conv.session.abort();
            }
          }],
        },
        SWITCH_CONVERSATION: {
          guard: ({ context, event }) => context.conversations.has(event.conversationId),
          actions: [assign(({ context, event }) => {
            const conv = context.conversations.get(event.conversationId);
            const client = context.clients.get(event.clientId);
            if (conv && client) {
              conv.clientIds.add(event.clientId);
              client.activeConversationId = event.conversationId;
              console.log(`[SessionManager] Client ${event.clientId} switched to ${event.conversationId}`);
            }
            return context;
          })],
        },
        SET_AGENT: {
          guard: ({ context, event }) => context.conversations.has(event.conversationId),
          actions: [({ context, event }) => {
            const conv = context.conversations.get(event.conversationId);
            if (!conv) return;
            
            const prevAgent = conv.agent;
            const newAgent = event.agent;
            
            console.log(`[SessionManager] Setting agent from "${prevAgent}" to "${newAgent}" for ${event.conversationId}`);
            
            // Update the agent metadata on the conversation
            conv.agent = newAgent;
            
            // Update the mutable ref that the before_agent_start extension reads
            // This takes effect on the NEXT prompt call — no session recreation needed
            updateSessionAgent(conv.session, newAgent);
            
            // Update the global conversation agents map
            conversationAgents.set(event.conversationId, newAgent);
            
            // Notify clients immediately
            broadcastToClients(context.clients, conv.clientIds, {
              type: 'CONVERSATION_UPDATED',
              conversationId: event.conversationId,
              agent: newAgent,
            });
            
            console.log(`[SessionManager] Agent set to "${newAgent}" for ${event.conversationId} — takes effect on next message`);
          }],
        },
      },
    },
    creatingConversation: {
      invoke: {
        src: 'createSdkSession',
        input: ({ context }) => ({ agent: context.pendingAgent ?? undefined }),
        onDone: {
          target: 'ready',
          actions: [assign(({ context, event }) => {
            const session = event.output;
            const clientId = context.pendingClientId;
            
            if (!clientId) {
              console.error('[SessionManager] No pending client for conversation creation');
              return { ...context, pendingClientId: null };
            }
            
            const id = crypto.randomUUID();
            
            // Register the conversation agent mapping
            conversationAgents.set(id, context.pendingAgent);
            
            // Create conversation
            const conversation: Conversation = {
              id,
              session,
              title: 'New Chat',
              clientIds: new Set([clientId]),
              agent: context.pendingAgent,
              createdAt: new Date(),
            };
            
            const newConversations = new Map(context.conversations);
            newConversations.set(id, conversation);
            
            // Subscribe to SDK events
            session.subscribe((sdkEvent) => {
              const conv = newConversations.get(id);
              if (conv) {
                if (sdkEvent.type === 'auto_retry_start') {
                  console.log('[SessionManager] Retry:', (sdkEvent as { errorMessage?: string }).errorMessage);
                }
                if (sdkEvent.type === 'auto_retry_end') {
                  const retryEvent = sdkEvent as { success?: boolean; finalError?: string };
                  if (!retryEvent.success) {
                    const errorMsg = retryEvent.finalError || 'Request failed';
                    console.error('[SessionManager] Failed:', errorMsg);
                    broadcastToClients(context.clients, conv.clientIds, {
                      type: 'ERROR',
                      message: errorMsg,
                      conversationId: id,
                      code: 'API_ERROR',
                    });
                  }
                }
                broadcastToClients(context.clients, conv.clientIds, {
                  type: 'SDK_EVENT',
                  conversationId: id,
                  event: sdkEvent as SdkEvent,
                });
              }
            });
            
            // Update client's active conversation
            const client = context.clients.get(clientId);
            if (client) {
              client.activeConversationId = id;
              
              const summary: ConversationSummary = {
                id,
                title: conversation.title,
                createdAt: conversation.createdAt.toISOString(),
                agent: conversation.agent || undefined,
              };
              
              sendToClient(client, {
                type: 'CONVERSATION_CREATED',
                conversation: summary,
              });
            }
            
            console.log(`[SessionManager] Conversation created: ${id}${context.pendingAgent ? ` (agent: ${context.pendingAgent})` : ''}`);
            return { ...context, conversations: newConversations, pendingClientId: null, pendingAgent: null };
          })],
        },
        onError: {
          target: 'ready',
          actions: [assign(({ context, event }) => {
            const clientId = context.pendingClientId;
            if (clientId) {
              const client = context.clients.get(clientId);
              if (client) {
                sendToClient(client, {
                  type: 'ERROR',
                  message: `Failed to create conversation: ${String(event.error)}`,
                });
              }
            }
            return { ...context, pendingClientId: null, pendingAgent: null };
          })],
        },
      },
    },
  },
});
