/**
 * Conversation Reducer
 *
 * Pure functions that transform conversation state given SDK events.
 * Extracted from chatMachine — no XState dependency, independently testable.
 *
 * Two public APIs:
 *   applySdkEvent()               — Map<string, Conversation> based (router-level)
 *   applySdkEventToConversation() — single Conversation (child actor)
 */

import type { SdkEvent, KnownSdkEvent } from '$lib/shared/types/sdk';
import { isKnownSdkEvent } from '$lib/shared/types/sdk';
import type { ThinkingLevel } from '$lib/shared/types/events';
import type { Conversation, AssistantMessage, SystemMessage } from '$lib/shared/types/conversation';
import { createAssistantMessage, createSystemMessage, isAssistantMessage } from '$lib/shared/types/conversation';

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

  if (!isKnownSdkEvent(sdkEvent)) return conversations;

  const newConv = applyKnownSdkEventToConv(conv, sdkEvent);
  const newConversations = new Map(conversations);
  newConversations.set(conversationId, newConv);
  return newConversations;
}

/**
 * Apply an SDK event to a single Conversation object.
 * Used by per-conversation child actors.
 * Unknown events are returned unchanged.
 */
export function applySdkEventToConversation(
  conv: Conversation,
  sdkEvent: SdkEvent,
): Conversation {
  if (!isKnownSdkEvent(sdkEvent)) return conv;
  return applyKnownSdkEventToConv(conv, sdkEvent);
}

// ============================================================
// INTERNAL — per-conversation transformation
// ============================================================

function applyKnownSdkEventToConv(
  conv: Conversation,
  sdkEvent: KnownSdkEvent,
): Conversation {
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

      // Set usage from server-enriched agent_end (server sends cumulative values)
      if (sdkEvent.usage) {
        return {
          ...conv,
          messages: newMessages,
          isStreaming: newIsStreaming,
          title: newTitle,
          usage: {
            inputTokens: sdkEvent.usage.inputTokens,
            outputTokens: sdkEvent.usage.outputTokens,
            cacheReadTokens: sdkEvent.usage.cacheReadTokens,
            cacheWriteTokens: sdkEvent.usage.cacheWriteTokens,
            totalCost: sdkEvent.usage.totalCost,
            usingSubscription: sdkEvent.usage.usingSubscription,
            contextPercent: sdkEvent.usage.contextPercent,
            contextWindow: sdkEvent.usage.contextWindow,
          },
          updatedAt: new Date(),
        };
      }
      break;
    }

    case 'auto_retry_start': {
      newIsStreaming = true;
      break;
    }

    case 'compaction_start': {
      newMessages.push(createSystemMessage('compaction', 'running'));
      break;
    }

    case 'compaction_end': {
      // Find the running compaction banner and update it to completed
      const bannerIdx = newMessages.findLastIndex(
        (m) => m.role === 'system' && (m as SystemMessage).systemType === 'compaction' && (m as SystemMessage).status === 'running',
      );
      if (bannerIdx !== -1) {
        const banner = newMessages[bannerIdx] as SystemMessage;
        const tokensBefore = sdkEvent.result?.tokensBefore;
        const summary = sdkEvent.result?.summary;
        newMessages[bannerIdx] = {
          ...banner,
          status: 'completed',
          content: tokensBefore ? `Context compressed (was ${formatTokenCount(tokensBefore)} tokens)` : 'Context compressed',
          tokensBefore,
          compactionSummary: summary,
        };
      }
      break;
    }
  }

  return {
    ...conv,
    messages: newMessages,
    isStreaming: newIsStreaming,
    title: newTitle,
    updatedAt: new Date(),
  };
}

// ============================================================
// HELPERS
// ============================================================

/** Apply a thinking level change to a Conversation. */
export function applyThinkingLevelChange(
  conv: Conversation,
  thinkingLevel: ThinkingLevel,
): Conversation {
  return { ...conv, thinkingLevel };
}

/** Default usage object for new conversations. */
export const defaultUsage: {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalCost: number;
  usingSubscription: boolean;
  contextPercent: number | null;
  contextWindow: number;
} = Object.freeze({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  totalCost: 0,
  usingSubscription: false,
  contextPercent: null,
  contextWindow: 0,
});

/** Apply a model change to a Conversation. */
export function applyModelChange(
  conv: Conversation,
  provider: string,
  modelId: string,
): Conversation {
  return { ...conv, model: { provider, modelId } };
}

/** Format token count for display (e.g., 52300 → "52.3k"). */
function formatTokenCount(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(tokens);
}
