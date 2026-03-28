/**
 * SDK Event Types
 * 
 * These match the events emitted by AgentSession.subscribe() from Pi SDK.
 * Forwarded directly from SDK to clients via WebSocket.
 */

// ============================================================
// MESSAGE EVENTS
// ============================================================

export interface MessageStartEvent {
  type: 'message_start';
}

export interface MessageUpdateEvent {
  type: 'message_update';
  assistantMessageEvent: 
    | { type: 'text_delta'; delta: string }
    | { type: 'thinking_delta'; delta: string };
}

export interface MessageEndEvent {
  type: 'message_end';
}

// ============================================================
// AGENT EVENTS
// ============================================================

export interface AgentStartEvent {
  type: 'agent_start';
}

export interface AgentEndEvent {
  type: 'agent_end';
  messages: unknown[];
}

// ============================================================
// TURN EVENTS
// ============================================================

export interface TurnStartEvent {
  type: 'turn_start';
}

export interface TurnEndEvent {
  type: 'turn_end';
  message: unknown;
  toolResults: unknown[];
}

// ============================================================
// TOOL EVENTS
// ============================================================

export interface ToolExecutionStartEvent {
  type: 'tool_execution_start';
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
}

export interface ToolExecutionUpdateEvent {
  type: 'tool_execution_update';
  toolCallId: string;
  partialResult: unknown;
}

export interface ToolExecutionEndEvent {
  type: 'tool_execution_end';
  toolCallId: string;
  toolName: string;
  result: unknown;
  isError: boolean;
}

// ============================================================
// COMPACTION EVENTS
// ============================================================

export interface AutoCompactionStartEvent {
  type: 'auto_compaction_start';
}

export interface AutoCompactionEndEvent {
  type: 'auto_compaction_end';
}

// ============================================================
// RETRY EVENTS
// ============================================================

export interface AutoRetryStartEvent {
  type: 'auto_retry_start';
}

export interface AutoRetryEndEvent {
  type: 'auto_retry_end';
}

// ============================================================
// UNION TYPE
// ============================================================

export type SdkEvent =
  | MessageStartEvent
  | MessageUpdateEvent
  | MessageEndEvent
  | AgentStartEvent
  | AgentEndEvent
  | TurnStartEvent
  | TurnEndEvent
  | ToolExecutionStartEvent
  | ToolExecutionUpdateEvent
  | ToolExecutionEndEvent
  | AutoCompactionStartEvent
  | AutoCompactionEndEvent
  | AutoRetryStartEvent
  | AutoRetryEndEvent;
