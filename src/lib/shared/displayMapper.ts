/**
 * Display Mapper
 *
 * Pure functions that convert Pi SDK message types into display-ready types
 * for the client. Extracted from sessionManagerMachine — no XState dependency.
 *
 * These are used when resuming sessions from disk (history) where SDK messages
 * need to be transformed into DisplayMessage[] for the client.
 */

import type { AgentMessage } from '@mariozechner/pi-agent-core';
import type { DisplayMessage } from '$lib/shared/types/conversation';
import type { ToolCallDisplay } from '$lib/shared/types/conversation';

// ============================================================
// PUBLIC API
// ============================================================

/**
 * Convert SDK messages from session history into DisplayMessage[] for the client.
 */
export function sdkMessagesToDisplayMessages(messages: AgentMessage[]): DisplayMessage[] {
  const result: DisplayMessage[] = [];

  for (const msg of messages) {
    if (msg.role === 'user') {
      const content = typeof msg.content === 'string'
        ? msg.content
        : msg.content
            .filter((c): c is { type: 'text'; text: string } => c.type === 'text')
            .map((c) => c.text)
            .join('\n');

      result.push({
        role: 'user',
        id: crypto.randomUUID(),
        content,
        timestamp: msg.timestamp,
      });
    } else if (msg.role === 'assistant') {
      let text = '';
      let thinking = '';
      const toolCalls: ToolCallDisplay[] = [];

      for (const block of msg.content) {
        if (block.type === 'text') {
          text += block.text;
        } else if (block.type === 'thinking') {
          thinking += block.thinking;
        } else if (block.type === 'toolCall') {
          toolCalls.push({
            id: block.id,
            name: block.name,
            args: block.arguments,
            status: 'completed',
          });
        }
      }

      result.push({
        role: 'assistant',
        id: crypto.randomUUID(),
        content: text,
        thinking: thinking || undefined,
        toolCalls,
        timestamp: msg.timestamp,
      });
    }
    // toolResult messages are represented inside the preceding assistant message's toolCalls
  }

  return result;
}

/**
 * Extract a title from the first user message in an SDK message list.
 */
export function deriveTitle(messages: AgentMessage[]): string {
  const firstUser = messages.find(
    (m): m is Extract<typeof m, { role: 'user' }> => m.role === 'user',
  );
  if (!firstUser) return 'Resumed Chat';

  let text = '';
  if (typeof firstUser.content === 'string') {
    text = firstUser.content;
  } else if (Array.isArray(firstUser.content)) {
    text = firstUser.content
      .filter((c): c is { type: 'text'; text: string } => c.type === 'text')
      .map((c) => c.text)
      .join('\n');
  }

  return text.slice(0, 50) + (text.length > 50 ? '…' : '') || 'Resumed Chat';
}
