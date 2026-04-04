<script lang="ts">
  import {
    activeConversation,
    activeConversationId,
    connected,
    isStreaming,
    activeThinkingLevel,
    activeAvailableThinkingLevels,
    activeUsage,
    createConversation,
    abort,
    setThinkingLevel,
    branchSession,
    compact,
  } from '$lib/client/stores/chatStore';
  import type { ThinkingLevel } from '$lib/shared/types';
  import MessageList from '$lib/client/components/Chat/MessageList.svelte';
  import ChatInput from '$lib/client/components/Chat/ChatInput.svelte';

  function handleNewChat() {
    createConversation();
  }
  
  function handleAbort() {
    abort();
  }

  function handleBranch() {
    if ($activeConversationId) {
      branchSession($activeConversationId);
    }
  }

  function handleCompact() {
    if ($activeConversationId) {
      compact($activeConversationId);
    }
  }

  const modelDisplayName = $derived(
    $activeConversation?.model?.modelId ?? 'default',
  );

  function cycleThinkingLevel() {
    if (!$activeConversationId) return;
    const levels = $activeAvailableThinkingLevels;
    if (levels.length <= 1) return; // model doesn't support thinking
    const current = $activeThinkingLevel;
    const idx = levels.indexOf(current);
    const next = levels[(idx + 1) % levels.length];
    setThinkingLevel($activeConversationId, next);
  }

  const thinkingSupported = $derived($activeAvailableThinkingLevels.length > 1);

  function formatTokens(count: number): string {
    if (count >= 1_000_000) return (count / 1_000_000).toFixed(1) + 'M';
    if (count >= 10_000) return Math.round(count / 1_000) + 'k';
    if (count >= 1_000) return (count / 1_000).toFixed(1) + 'k';
    return String(count);
  }

  function formatUsage(usage: typeof $activeUsage): string {
    const parts: string[] = [];
    if (usage.inputTokens) parts.push(`↑${formatTokens(usage.inputTokens)}`);
    if (usage.outputTokens) parts.push(`↓${formatTokens(usage.outputTokens)}`);
    if (usage.cacheReadTokens) parts.push(`R${formatTokens(usage.cacheReadTokens)}`);
    if (usage.cacheWriteTokens) parts.push(`W${formatTokens(usage.cacheWriteTokens)}`);
    if (!usage.usingSubscription && usage.totalCost) {
      parts.push(`$${usage.totalCost.toFixed(3)}`);
    }
    if (usage.contextWindow > 0 && usage.contextPercent !== null) {
      parts.push(`${usage.contextPercent.toFixed(1)}%/${formatTokens(usage.contextWindow)}`);
    }
    return parts.length > 0 ? parts.join(' ') : '0';
  }

  function thinkingLabel(level: ThinkingLevel): string {
    if (level === 'off') return '';
    return `🧠 ${level}`;
  }
</script>

<div class="flex flex-col h-full">
  {#if $activeConversation}
    <!-- Conversation Toolbar -->
    <div class="flex items-center justify-between px-4 py-2 border-b border-gray-700/50 bg-gray-900/30 shrink-0">
      <div class="flex items-center gap-2">
        <!-- Model Badge (clickable → /models) -->
        <a
          href="/models"
          class="text-xs px-2 py-1 rounded-full bg-blue-600/20 text-blue-400 border border-blue-600/30 hover:bg-blue-600/30 transition-colors cursor-pointer"
          title="Change model"
        >
          {modelDisplayName}
        </a>
        <!-- Thinking Level -->
        {#if thinkingSupported}
          {#if $activeThinkingLevel !== 'off'}
            <button
              onclick={cycleThinkingLevel}
              class="text-xs px-2 py-1 rounded-full bg-purple-600/20 text-purple-400 border border-purple-600/30 hover:bg-purple-600/30 transition-colors cursor-pointer"
              title="Thinking level (click to cycle)"
            >
              {thinkingLabel($activeThinkingLevel)}
            </button>
          {:else}
            <button
              onclick={cycleThinkingLevel}
              class="text-xs px-2 py-1 rounded-full bg-gray-700/50 text-gray-400 hover:bg-gray-700/70 hover:text-gray-300 transition-colors cursor-pointer"
              title="Thinking level (click to cycle)"
            >
              🧠 off
            </button>
          {/if}
        {:else}
          <span
            class="text-xs px-2 py-1 rounded-full bg-gray-800/50 text-gray-600 cursor-default"
            title="Thinking not supported by current model"
          >
            🧠 —
          </span>
        {/if}
        <!-- Agent -->
        {#if $activeConversation.agent}
          <span class="text-xs px-2 py-1 rounded-full bg-ara-600/20 text-ara-400 border border-ara-600/30">{$activeConversation.agent}</span>
        {:else}
          <span class="text-xs px-2 py-1 rounded-full bg-gray-700/50 text-gray-400">Default</span>
        {/if}
      </div>
      <div class="flex items-center gap-1">
        <!-- Usage Badge -->
        <span class="text-xs px-2 py-1 text-gray-500 tabular-nums">
          {formatUsage($activeUsage)}
        </span>
        <!-- Stop Button (only when streaming) -->
        {#if $isStreaming}
          <button
            onclick={handleAbort}
            class="p-2 rounded-lg hover:bg-red-900/50 text-red-400 hover:text-red-300 transition-colors"
            title="Stop streaming"
          >
            <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
              <rect x="6" y="6" width="12" height="12" rx="1" />
            </svg>
          </button>
        {/if}
        <!-- Branch Button -->
        {#if $activeConversation.messages.length > 0}
          <button
            onclick={handleBranch}
            class="p-2 rounded-lg hover:bg-gray-700/50 text-gray-400 hover:text-gray-200 transition-colors"
            title="Branch this conversation"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </button>
        {/if}
        <!-- Compact Button -->
        {#if $activeConversation.messages.length > 0}
          <button
            onclick={handleCompact}
            class="p-2 rounded-lg hover:bg-gray-700/50 text-gray-400 hover:text-gray-200 transition-colors"
            title="Compress context"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
            </svg>
          </button>
        {/if}
        <!-- Agent Settings -->
        <a
          href="/agents?mode=switch"
          class="p-2 rounded-lg hover:bg-gray-700/50 text-gray-400 hover:text-gray-200 transition-colors"
          title="Change agent"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </a>
      </div>
    </div>
    
    <!-- Messages Area -->
    <div class="flex-1 overflow-y-auto">
      <MessageList messages={$activeConversation.messages} />
    </div>
    
    <!-- Input Area -->
    <ChatInput 
      disabled={$activeConversation.isStreaming}
    />
  {:else if $connected}
    <!-- Empty State - Connected but no conversation -->
    <div class="flex-1 flex items-center justify-center">
      <div class="text-center max-w-md px-4">
        <div class="w-16 h-16 bg-ara-600/20 rounded-2xl flex items-center justify-center mx-auto mb-6">
          <svg class="w-8 h-8 text-ara-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
          </svg>
        </div>
        <h2 class="text-2xl font-semibold text-gray-100 mb-2">
          Welcome to ARA
        </h2>
        <p class="text-gray-400 mb-6">
          Your Advanced Resolution Agent. Start a conversation to begin.
        </p>
        <button
          onclick={handleNewChat}
          class="px-6 py-3 bg-ara-600 hover:bg-ara-700 text-white rounded-lg font-medium transition-colors"
        >
          + New Chat
        </button>
      </div>
    </div>
  {:else}
    <!-- Connecting State -->
    <div class="flex-1 flex items-center justify-center">
      <div class="text-center">
        <div class="w-12 h-12 border-4 border-ara-400 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
        <p class="text-gray-400">Connecting to server...</p>
      </div>
    </div>
  {/if}
</div>
