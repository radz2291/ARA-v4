<script lang="ts">
  import { sendMessage, abort, isStreaming, appState } from '$lib/stores/websocketStore';
  
  let text = $state('');
  
  function handleSend() {
    const id = $appState.activeConversationId;
    if (!id || !text.trim()) return;
    sendMessage(id, text.trim());
    text = '';
  }
  
  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }
</script>

<div class="border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
  <div class="max-w-3xl mx-auto flex gap-2">
    <textarea
      bind:value={text}
      onkeydown={handleKeydown}
      placeholder="Type a message..."
      rows="1"
      class="flex-1 resize-none rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 p-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
      disabled={$isStreaming}
    ></textarea>
    
    {#if $isStreaming}
      <button class="px-4 py-2 bg-red-500 text-white rounded-lg" onclick={() => abort($appState.activeConversationId!)}>
        Stop
      </button>
    {:else}
      <button class="px-4 py-2 bg-blue-600 text-white rounded-lg disabled:opacity-50" onclick={handleSend} disabled={!text.trim()}>
        Send
      </button>
    {/if}
  </div>
</div>
