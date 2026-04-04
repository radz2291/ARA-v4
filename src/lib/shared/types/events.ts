/**
 * WebSocket Message Types
 * 
 * These define the communication protocol between client and server.
 */

// ============================================================
// THINKING LEVEL
// ============================================================

export type ThinkingLevel = 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

// ============================================================
// IMAGE CONTENT
// ============================================================

export interface ImageContent {
  type: 'image';
  data: string;       // base64 encoded
  mimeType: string;   // e.g., 'image/png', 'image/jpeg'
}

// ============================================================
// USAGE DATA
// ============================================================

export interface UsageData {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalCost: number;
  usingSubscription: boolean;
  contextPercent: number | null;
  contextWindow: number;
}

// ============================================================
// CLIENT → SERVER MESSAGES
// ============================================================

export interface CreateConversationMessage {
  type: 'CREATE_CONVERSATION';
  agent?: string;
  thinkingLevel?: ThinkingLevel;
}

export interface SendMessageMessage {
  type: 'SEND_MESSAGE';
  conversationId: string;
  text: string;
  images?: ImageContent[];
}

export interface AbortMessage {
  type: 'ABORT';
  conversationId: string;
}

export interface SwitchConversationMessage {
  type: 'SWITCH_CONVERSATION';
  conversationId: string;
}

export interface DisposeConversationMessage {
  type: 'DISPOSE_CONVERSATION';
  conversationId: string;
}

export interface SetAgentMessage {
  type: 'SET_AGENT';
  conversationId: string;
  agent: string | null;
}

export interface ListAgentsMessage {
  type: 'LIST_AGENTS';
}

export interface LoadHistoryMessage {
  type: 'LOAD_HISTORY';
}

export interface ResumeSessionMessage {
  type: 'RESUME_SESSION';
  sessionPath: string;
}

export interface BranchSessionMessage {
  type: 'BRANCH_SESSION';
  conversationId: string;
}

export interface SetThinkingLevelMessage {
  type: 'SET_THINKING_LEVEL';
  conversationId: string;
  thinkingLevel: ThinkingLevel;
}

export interface SetModelMessage {
  type: 'SET_MODEL';
  conversationId: string;
  provider: string;
  modelId: string;
}

export interface CompactMessage {
  type: 'COMPACT';
  conversationId: string;
  customInstructions?: string;
}

export interface ListModelsMessage {
  type: 'LIST_MODELS';
}

export type ClientMessage =
  | CreateConversationMessage
  | SendMessageMessage
  | AbortMessage
  | SwitchConversationMessage
  | DisposeConversationMessage
  | SetAgentMessage
  | ListAgentsMessage
  | LoadHistoryMessage
  | ResumeSessionMessage
  | BranchSessionMessage
  | SetThinkingLevelMessage
  | SetModelMessage
  | CompactMessage
  | ListModelsMessage;

// ============================================================
// SERVER → CLIENT MESSAGES
// ============================================================

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  agent?: string;
  model?: { provider: string; modelId: string } | null;
  thinkingLevel?: ThinkingLevel;
  availableThinkingLevels?: ThinkingLevel[];
  usage?: UsageData;
}

export interface ConversationCreatedMessage {
  type: 'CONVERSATION_CREATED';
  conversation: ConversationSummary;
}

export interface ConversationDisposedMessage {
  type: 'CONVERSATION_DISPOSED';
  conversationId: string;
}

export interface SdkEventMessage {
  type: 'SDK_EVENT';
  conversationId: string;
  event: import('./sdk').SdkEvent;
}

export interface AgentsListMessage {
  type: 'AGENTS_LIST';
  agents: AgentInfo[];
}

export interface HistoryLoadedMessage {
  type: 'HISTORY_LOADED';
  sessions: SessionInfo[];
}

export interface SessionResumedMessage {
  type: 'SESSION_RESUMED';
  conversation: ConversationSummary;
  messages: import('./conversation').DisplayMessage[];
}

export interface ConversationsListMessage {
  type: 'CONVERSATIONS_LIST';
  conversations: ConversationSummary[];
}

export interface ConversationUpdatedMessage {
  type: 'CONVERSATION_UPDATED';
  conversationId: string;
  agent: string | null;
}

export interface ThinkingLevelChangedMessage {
  type: 'THINKING_LEVEL_CHANGED';
  conversationId: string;
  thinkingLevel: ThinkingLevel;
  availableThinkingLevels: ThinkingLevel[];
}

export interface ModelChangedMessage {
  type: 'MODEL_CHANGED';
  conversationId: string;
  provider: string;
  modelId: string;
}

export interface ModelsListMessage {
  type: 'MODELS_LIST';
  models: ModelInfo[];
}

export interface ErrorMessage {
  type: 'ERROR';
  message: string;
  conversationId?: string;
  code?: string;
}

export type ServerMessage =
  | ConversationCreatedMessage
  | ConversationDisposedMessage
  | ConversationsListMessage
  | ConversationUpdatedMessage
  | AgentsListMessage
  | SdkEventMessage
  | HistoryLoadedMessage
  | SessionResumedMessage
  | ThinkingLevelChangedMessage
  | ModelChangedMessage
  | ModelsListMessage
  | ErrorMessage;

// ============================================================
// AGENT INFO
// ============================================================

export interface AgentInfo {
  name: string;
  category: string;
  description: string;
  source: 'global' | 'project';
}

// ============================================================
// SESSION INFO (for history)
// ============================================================

export interface SessionInfo {
  id: string;
  path: string;
  firstMessage: string;
  messageCount: number;
  cwd: string;
  timestamp: string;
}

// ============================================================
// MODEL INFO (for model listing)
// ============================================================

export interface ModelInfo {
  id: string;
  provider: string;
  name: string;
  thinkingSupported: boolean;
}
