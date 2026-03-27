/**
 * Server-side types for XState machines
 */

import type { AgentSession } from '@mariozechner/pi-coding-agent';
import type { WebSocket } from 'ws';
import type { ConversationConfig, AgentMessage } from '../../../shared/types/events';

export interface ConversationContext {
  id: string;
  config: ConversationConfig;
  sdkSession: AgentSession | null;
  status: 'disconnected' | 'connecting' | 'connected' | 'streaming' | 'error';
  messages: AgentMessage[];
  currentText: string;
  currentThinking: string;
  agent: string | null;
  model: string | null;
  error: string | null;
  clientSockets: Set<WebSocket>;
}

export type ConversationEvent =
  | { type: 'CONNECT' }
  | { type: 'SEND_MESSAGE'; text: string; images?: Array<{ type: 'image'; data: string; mimeType: string }> }
  | { type: 'ABORT' }
  | { type: 'SET_AGENT'; agentName: string | null }
  | { type: 'DISPOSE' }
  | { type: 'ADD_CLIENT'; ws: WebSocket }
  | { type: 'REMOVE_CLIENT'; ws: WebSocket };

// Simplified session manager types (using shared types)
export interface SessionManagerContext {
  conversations: Map<string, any>;
  maxConversations: number;
  historySessions: any[];
  agents: any[];
  library: { skills: any[]; prompts: any[] };
}

export type SessionManagerEvent =
  | { type: 'CREATE_CONVERSATION'; config: ConversationConfig; ws: WebSocket }
  | { type: 'DISPOSE_CONVERSATION'; conversationId: string }
  | { type: 'SEND_MESSAGE'; conversationId: string; text: string; images?: Array<{ type: 'image'; data: string; mimeType: string }>; ws: WebSocket }
  | { type: 'ABORT'; conversationId: string; ws: WebSocket }
  | { type: 'SET_AGENT'; conversationId: string; agentName: string | null; ws: WebSocket }
  | { type: 'CLIENT_DISCONNECTED'; ws: WebSocket }
  | { type: 'LIST_HISTORY'; ws: WebSocket }
  | { type: 'LOAD_HISTORY'; sessionId: string; ws: WebSocket }
  | { type: 'LIST_AGENTS'; ws: WebSocket }
  | { type: 'LIST_LIBRARY'; ws: WebSocket }
  | { type: 'SCAN_RESOURCES' };

// Additional event types for client communication
export type ClientToServerEvent =
  | { type: 'DISPOSE_CONVERSATION'; conversationId: string }
  | { type: 'SEND_MESSAGE'; conversationId: string; text: string; images?: Array<{ type: 'image'; data: string; mimeType: string }>; ws: WebSocket }
  | { type: 'CLIENT_DISCONNECTED'; ws: WebSocket };
