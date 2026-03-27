/**
 * Shared types for client-server communication
 */

// Client → Server
export type ClientMessage =
  | { type: 'CREATE_CONVERSATION'; config: ConversationConfig }
  | { type: 'SEND_MESSAGE'; conversationId: string; text: string; images?: Image[] }
  | { type: 'SWITCH_CONVERSATION'; conversationId: string }
  | { type: 'ABORT'; conversationId: string }
  | { type: 'SET_AGENT'; conversationId: string; agentName: string | null }
  | { type: 'DISPOSE_CONVERSATION'; conversationId: string }
  | { type: 'LIST_HISTORY' }
  | { type: 'LOAD_HISTORY'; sessionId: string }
  | { type: 'LIST_AGENTS' }
  | { type: 'LIST_LIBRARY' };

// Server → Client
export type ServerMessage =
  | { type: 'CONNECTED'; message: string }
  | { type: 'CONVERSATION_CREATED'; conversation: ConversationSummary }
  | { type: 'CONVERSATION_STATE'; conversationId: string; messages: AgentMessage[] }
  | { type: 'CONVERSATION_DISPOSED'; conversationId: string }
  | { type: 'ERROR'; message: string; conversationId?: string }
  | { type: 'HISTORY_LIST'; sessions: SessionInfo[] }
  | { type: 'HISTORY_LOADED'; session: SessionInfo; messages: AgentMessage[] }
  | { type: 'AGENTS_LIST'; agents: AgentInfo[] }
  | { type: 'LIBRARY_LIST'; skills: LibraryItem[]; prompts: LibraryItem[] }
  | { type: 'text_delta'; conversationId: string; delta: string }
  | { type: 'thinking_delta'; conversationId: string; delta: string }
  | { type: 'tool_execution_start'; conversationId: string; toolCallId: string; toolName: string }
  | { type: 'tool_execution_end'; conversationId: string; toolCallId: string; result: any }
  | { type: 'message_start'; conversationId: string }
  | { type: 'message_end'; conversationId: string }
  | { type: 'agent_start'; conversationId: string }
  | { type: 'agent_end'; conversationId: string; messages: AgentMessage[] };

export interface ConversationConfig {
  cwd?: string;
  model?: string;
  thinkingLevel?: 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
  agent?: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  cwd?: string;
}

export interface Image {
  type: 'image';
  data: string;
  mimeType: string;
}

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  thinking?: string;
}

export interface SessionInfo {
  id: string;
  path: string;
  firstMessage: string;
  messageCount: number;
  cwd: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentInfo {
  name: string;
  description: string;
  path: string;
}

export interface LibraryItem {
  name: string;
  description: string;
  path: string;
  type: 'skill' | 'prompt';
}
