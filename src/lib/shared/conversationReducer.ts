/**
 * Conversation Reducer
 *
 * Pure functions that transform conversation state given SDK events.
 * Extracted from chatMachine — no XState dependency, independently testable.
 *
 * These functions take the conversations Map and return a new Map (immutable).
 * The machine simply delegates: assign({ conversations: ({ context, event }) => applySdkEvent(...) })
 */

import type { SdkEvent, KnownSdkEvent } from '$lib/shared/types/sdk';
import { isKnownSdkEvent } from '$lib/shared/types/sdk';
import type { Conversation, AssistantMessage } from '$lib/shared/types/conversation';
import { createAssistantMessage, isAssistantMessage } from '$lib/shared/types/conversation';

// ============================================================
// PUBLIC API
// ============================================================

/**
 * Apply an SDK event to the conversations map.
 * Unknown events are ignored — they don't affect conversation state.
 */
export function applySdkEvent(
  conversations: Map<string, Conversation>,
  conversationId: string,
  sdkEvent: SdkEvent,
): Map<string, Conversation> {
  const conv = conversations.get(conversationId);
  if (!conv) return conversations;

  // Narrow to known events — unknown events are forwarded to the client
  // but don't affect conversation state.
  if (!isKnownSdkEvent(sdkEvent)) return conversations;

  return applyKnownSdkEvent(conversations, conversationId, sdkEvent);
}

// ============================================================
// INTERNAL
// ============================================================

function applyKnownSdkEvent(
  conversations: Map<string, Conversation>,
  conversationId: string,
  sdkEvent: KnownSdkEvent,
): Map<string, Conversation> {
  const conv = conversations.get(conversationId);
  if (!conv) return conversations;

  const newMessages = [...conv.messages];
  let newIsStreaming = conv.isStreaming;
  let newTitle = conv.title;

  switch (sdkEvent.type) {
    case 'message_start': {
      const existingIdx = newMessages.findIndex(
        (m) => m.role === 'assistant' && isAssistantMessage(m) && m.isStreaming,
      );
      if (existingIdx === -1) {
        newMessages.push(createAssistantMessage());
        newIsStreaming = true;
      }
      break;
    }

    case 'message_update': {
      const lastIdx = newMessages.length - 1;
      const lastMsg = newMessages[lastIdx];
      if (lastMsg?.role === 'assistant' && isAssistantMessage(lastMsg) && lastMsg.isStreaming) {
        const ame = sdkEvent.assistantMessageEvent;
        if (ame.type === 'text_delta') {
          newMessages[lastIdx] = { ...lastMsg, content: lastMsg.content + ame.delta };
        } else if (ame.type === 'thinking_delta') {
          newMessages[lastIdx] = { ...lastMsg, thinking: (lastMsg.thinking || '') + ame.delta };
        }
      }
      break;
    }

    case 'tool_execution_start': {
      const tIdx = newMessages.findIndex(
        (m) => m.role === 'assistant' && isAssistantMessage(m) && m.isStreaming,
      );
      if (tIdx !== -1) {
        const msg = newMessages[tIdx] as AssistantMessage;
        newMessages[tIdx] = {
          ...msg,
          toolCalls: [
            ...msg.toolCalls,
            {
              id: sdkEvent.toolCallId,
              name: sdkEvent.toolName,
              args: sdkEvent.args,
              status: 'running' as const,
            },
          ],
        };
      }
      break;
    }

    case 'tool_execution_end': {
      const teIdx = newMessages.findIndex(
        (m) => m.role === 'assistant' && isAssistantMessage(m) && m.isStreaming,
      );
      if (teIdx !== -1) {
        const msg = newMessages[teIdx] as AssistantMessage;
        const toolCalls = msg.toolCalls.map((tc) =>
          tc.id === sdkEvent.toolCallId
            ? {
                ...tc,
                status: (sdkEvent.isError ? 'error' : 'completed') as 'error' | 'completed',
                result: sdkEvent.result,
                error: sdkEvent.isError ? String(sdkEvent.result) : undefined,
              }
            : tc,
        );
        newMessages[teIdx] = { ...msg, toolCalls };
      }
      break;
    }

    case 'agent_end': {
      const sIdx = newMessages.findIndex(
        (m) => m.role === 'assistant' && isAssistantMessage(m) && m.isStreaming,
      );
      if (sIdx !== -1) {
        const msg = newMessages[sIdx] as AssistantMessage;
        newMessages[sIdx] = { ...msg, isStreaming: false };
      }
      newIsStreaming = false;

      if (newTitle === 'New Chat' && newMessages.length > 0) {
        const firstUserMsg = newMessages.find((m) => m.role === 'user');
        if (firstUserMsg) {
          newTitle =
            firstUserMsg.content.slice(0, 50) +
            (firstUserMsg.content.length > 50 ? '...' : '');
        }
      }
      break;
    }

    case 'auto_retry_start': {
      newIsStreaming = true;
      break;
    }
  }

  const newConversations = new Map(conversations);
  newConversations.set(conversationId, {
    ...conv,
    messages: newMessages,
    isStreaming: newIsStreaming,
    title: newTitle,
    updatedAt: new Date(),
  });

  return newConversations;
}
