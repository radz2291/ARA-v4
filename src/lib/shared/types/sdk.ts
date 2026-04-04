/**
 * SDK Event Types
 *
 * These match the events emitted by AgentSession.subscribe() from Pi SDK.
 * Forwarded directly from SDK to clients via WebSocket.
 *
 * Uses a discriminated union on `type` for full type safety.
 * A loose `UnknownSdkEvent` fallback exists for unrecognised events,
 * kept separate so it doesn't poison the specific members via index signatures.
 */

// ============================================================
// ASSISTANT MESSAGE SUB-EVENTS
// ============================================================

export interface TextDeltaEvent {
  type: 'text_delta';
  delta: string;
}

export interface ThinkingDeltaEvent {
  type: 'thinking_delta';
  delta: string;
}

export type AssistantMessageEvent = TextDeltaEvent | ThinkingDeltaEvent;

// ============================================================
// SDK EVENT DISCRIMINATED UNION
// ============================================================

export type KnownSdkEvent =
  | { type: 'message_start' }
  | { type: 'message_update'; assistantMessageEvent: AssistantMessageEvent }
  | { type: 'tool_execution_start'; toolCallId: string; toolName: string; args: Record<string, unknown> }
  | { type: 'tool_execution_end'; toolCallId: string; isError: boolean; result: unknown }
  | { type: 'agent_end'; usage?: {
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
      totalCost: number;
      usingSubscription: boolean;
      contextPercent: number | null;
      contextWindow: number;
    } }
  | { type: 'auto_retry_start'; errorMessage?: string }
  | { type: 'auto_retry_end'; success?: boolean; finalError?: string }
  | { type: 'compaction_start'; reason: 'manual' | 'threshold' | 'overflow' }
  | { type: 'compaction_end'; reason: 'manual' | 'threshold' | 'overflow'; result?: { summary: string; tokensBefore: number }; aborted?: boolean };

/**
 * Loose fallback for unrecognised SDK events we just forward to the client.
 * Kept separate from KnownSdkEvent so the index signature doesn't erase
 * typed properties on the specific members.
 */
export interface UnknownSdkEvent {
  type: string;
  [key: string]: unknown;
}

/** Full union — use KnownSdkEvent in switch statements for full narrowing. */
export type SdkEvent = KnownSdkEvent | UnknownSdkEvent;

/** Type guard: narrows SdkEvent to KnownSdkEvent for proper switch narrowing. */
export function isKnownSdkEvent(event: SdkEvent): event is KnownSdkEvent {
  return typeof event.type === 'string' && knownTypes.has(event.type);
}
const knownTypes = new Set([
  'message_start',
  'message_update',
  'tool_execution_start',
  'tool_execution_end',
  'agent_end',
  'auto_retry_start',
  'auto_retry_end',
  'compaction_start',
  'compaction_end',
]);

// ============================================================
// HELPERS: Type-safe event checks
// ============================================================

export function isTextDeltaEvent(
  event: SdkEvent,
): event is KnownSdkEvent & { type: 'message_update'; assistantMessageEvent: TextDeltaEvent } {
  return (
    event.type === 'message_update' &&
    'assistantMessageEvent' in event &&
    (event.assistantMessageEvent as AssistantMessageEvent)?.type === 'text_delta'
  );
}

export function isThinkingDeltaEvent(
  event: SdkEvent,
): event is KnownSdkEvent & { type: 'message_update'; assistantMessageEvent: ThinkingDeltaEvent } {
  return (
    event.type === 'message_update' &&
    'assistantMessageEvent' in event &&
    (event.assistantMessageEvent as AssistantMessageEvent)?.type === 'thinking_delta'
  );
}
