/**
 * SDK Event Types
 * 
 * These match the events emitted by AgentSession.subscribe() from Pi SDK.
 * Forwarded directly from SDK to clients via WebSocket.
 * 
 * Note: We use a loose type here since we just forward events to the client.
 * The client handles the specific event structure.
 */

// ============================================================
// SDK EVENT (loose type for forwarding)
// ============================================================

export interface SdkEvent {
  type: string;
  [key: string]: unknown;
}

// ============================================================
// HELPER: Check if event has text_delta
// ============================================================

export function isTextDeltaEvent(event: SdkEvent): event is SdkEvent & {
  type: 'message_update';
  assistantMessageEvent: { type: 'text_delta'; delta: string };
} {
  return (
    event.type === 'message_update' &&
    (event as any).assistantMessageEvent?.type === 'text_delta'
  );
}

export function isThinkingDeltaEvent(event: SdkEvent): event is SdkEvent & {
  type: 'message_update';
  assistantMessageEvent: { type: 'thinking_delta'; delta: string };
} {
  return (
    event.type === 'message_update' &&
    (event as any).assistantMessageEvent?.type === 'thinking_delta'
  );
}
