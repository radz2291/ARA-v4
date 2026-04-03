/**
 * Conversation Types
 * 
 * Types for managing conversation state on the client.
 */

import type { ImageContent, ThinkingLevel } from './events';

// ============================================================
// TOOL CALL DISPLAY
// ============================================================

export interface ToolCallDisplay {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: 'pending' | 'running' | 'completed' | 'error';
  result?: unknown;
  error?: string;
}

// ============================================================
// MESSAGE TYPES (for display)
// ============================================================

export interface UserMessage {
  role: 'user';
  id: string;
  content: string;
  images?: ImageContent[];
  timestamp: number;
}

export interface AssistantMessage {
  role: 'assistant';
  id: string;
  content: string;
  thinking?: string;
  toolCalls: ToolCallDisplay[];
  timestamp: number;
  isStreaming?: boolean;
}

export type DisplayMessage = UserMessage | AssistantMessage;

// ============================================================
// CONVERSATION STATE
// ============================================================

export interface Conversation {
  id: string;
  title: string;
  messages: DisplayMessage[];
  agent: string | null;
  isStreaming: boolean;
  createdAt: Date;
  updatedAt: Date;
  thinkingLevel: ThinkingLevel;
  availableThinkingLevels: ThinkingLevel[];
  usage: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    totalCost: number;
    usingSubscription: boolean;
    contextPercent: number | null;
    contextWindow: number;
  };
}

// ============================================================
// HELPERS
// ============================================================

export function createUserMessage(content: string, images?: ImageContent[]): UserMessage {
  return {
    role: 'user',
    id: crypto.randomUUID(),
    content,
    images,
    timestamp: Date.now(),
  };
}

export function createAssistantMessage(): AssistantMessage {
  return {
    role: 'assistant',
    id: crypto.randomUUID(),
    content: '',
    thinking: '',
    toolCalls: [],
    timestamp: Date.now(),
    isStreaming: true,
  };
}

// Type guard
export function isAssistantMessage(msg: DisplayMessage): msg is AssistantMessage {
  return msg.role === 'assistant';
}
