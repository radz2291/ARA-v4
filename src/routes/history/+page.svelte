<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { sessions, loadHistory, connected, resumeSession } from '$lib/client/stores/chatStore';

  let loading = $state(true);

  let unsub: (() => void) | null = null;
  let loadingTimeout: ReturnType<typeof setTimeout> | null = null;

  onMount(() => {
    if ($connected) {
      loadHistory();

      let handled = false;
      unsub = sessions.subscribe(($sessions) => {
        if (handled) return;
        if ($sessions.length > 0) {
          handled = true;
          loading = false;
        }
      });

      loadingTimeout = setTimeout(() => {
        loading = false;
      }, 3000);
    } else {
      loading = false;
    }

    return () => {
      unsub?.();
      if (loadingTimeout) clearTimeout(loadingTimeout);
    };
  });

  function handleSessionClick(sessionPath: string) {
    resumeSession(sessionPath);
    goto('/chat');
  }

  function formatDate(timestamp: string): string {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
      return 'Today';
    } else if (diffDays === 1) {
      return 'Yesterday';
    } else if (diffDays < 7) {
      return `${diffDays} days ago`;
    } else {
      return date.toLocaleDateString();
    }
  }

  function truncate(text: string, maxLen: number): string {
    if (text.length <= maxLen) return text;
    return text.slice(0, maxLen) + '…';
  }
</script>

<div class="flex flex-col h-full">
  <!-- Header -->
  <div class="px-6 py-4 border-b border-gray-200 dark:border-gray-700">
    <h1 class="text-xl font-semibold text-gray-900 dark:text-gray-100">History</h1>
    <p class="text-sm text-gray-500 dark:text-gray-400 mt-1">Browse past conversations</p>
  </div>

  <!-- Content -->
  <div class="flex-1 overflow-y-auto">
    {#if loading}
      <div class="flex items-center justify-center py-20">
        <div class="text-center">
          <div class="animate-spin h-8 w-8 border-2 border-blue-500 border-t-transparent rounded-full mx-auto mb-3"></div>
          <p class="text-gray-500 dark:text-gray-400">Loading sessions…</p>
        </div>
      </div>
    {:else if $sessions.length === 0}
      <div class="flex items-center justify-center py-20">
        <div class="text-center">
          <p class="text-gray-400 dark:text-gray-500 text-lg mb-1">No past sessions</p>
          <p class="text-gray-400 dark:text-gray-500 text-sm">Your conversation history will appear here</p>
        </div>
      </div>
    {:else}
      <div class="divide-y divide-gray-100 dark:divide-gray-800">
        {#each $sessions as session (session.path)}
          <button
            class="w-full text-left px-6 py-4 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
            onclick={() => handleSessionClick(session.path)}
          >
            <div class="flex items-start justify-between gap-4">
              <div class="flex-1 min-w-0">
                <p class="text-gray-900 dark:text-gray-100 font-medium truncate">
                  {truncate(session.firstMessage || 'Untitled', 80)}
                </p>
                <div class="flex items-center gap-3 mt-1">
                  <span class="text-xs text-gray-400 dark:text-gray-500">
                    {session.messageCount} message{session.messageCount !== 1 ? 's' : ''}
                  </span>
                  {#if session.cwd}
                    <span class="text-xs text-gray-400 dark:text-gray-500 truncate max-w-[200px]">
                      {session.cwd}
                    </span>
                  {/if}
                </div>
              </div>
              <span class="text-xs text-gray-400 dark:text-gray-500 whitespace-nowrap mt-1">
                {formatDate(session.timestamp)}
              </span>
            </div>
          </button>
        {/each}
      </div>
    {/if}
  </div>
</div>
