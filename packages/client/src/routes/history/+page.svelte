<script lang="ts">
  import { onMount } from 'svelte';
  import { appState, listHistory } from '$lib/stores/websocketStore';
  import Sidebar from '../../components/Layout/Sidebar.svelte';
  
  let isMobile = $state(false);
  
  onMount(() => listHistory());
  
  function formatDate(dateStr: string): string {
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString(undefined, { 
        month: 'short', 
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return dateStr;
    }
  }
  
  onMount(() => {
    const checkMobile = () => { isMobile = window.innerWidth < 1024; };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  });
</script>

<div class="flex h-screen">
  {#if !isMobile}
    <Sidebar />
  {/if}
  <div class="flex-1 flex flex-col">
    <header class="h-14 border-b dark:border-gray-700 bg-white dark:bg-gray-800 flex items-center px-4">
      <h2 class="text-lg font-medium">History</h2>
    </header>
    <div class="flex-1 overflow-y-auto p-4">
      {#if $appState.history.length === 0}
        <p class="text-center text-gray-500 py-12">No history yet</p>
      {:else}
        <div class="space-y-2 max-w-2xl mx-auto">
          {#each $appState.history as s (s.id)}
            <button 
              class="w-full text-left p-4 bg-white dark:bg-gray-800 rounded-lg border hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
              onclick={() => alert('View history: ' + s.id)}
            >
              <p class="font-medium truncate">{s.firstMessage || 'Untitled'}</p>
              <div class="flex items-center gap-4 mt-2 text-sm text-gray-500">
                <span>{s.messageCount} messages</span>
                <span>{formatDate(s.updatedAt)}</span>
              </div>
            </button>
          {/each}
        </div>
      {/if}
    </div>
  </div>
</div>
