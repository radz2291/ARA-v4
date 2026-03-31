<script lang="ts">
  import { wsStore } from '$lib/client/stores/websocketStore';
  
  interface Props {
    conversationId: string;
    disabled?: boolean;
  }
  
  let { conversationId, disabled = false }: Props = $props();
  
  let text = $state('');
  let textarea: HTMLTextAreaElement;
  
  function handleSend() {
    if (!text.trim() || disabled) return;
    
    wsStore.sendMessage(conversationId, text.trim());
    text = '';
    
    // Refocus textarea
    textarea?.focus();
  }
  
  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }
  
  // Auto-resize textarea
  $effect(() => {
    if (textarea) {
      textarea.style.height = 'auto';
      textarea.style.height = Math.min(textarea.scrollHeight, 200) + 'px';
    }
  });
</script>

<div class="border-t border-gray-700 p-4 bg-gray-800/50">
  <div class="max-w-4xl mx-auto">
    <div class="relative flex items-end gap-2">
      <textarea
        bind:this={textarea}
        bind:value={text}
        onkeydown={handleKeydown}
        placeholder="Type a message..."
        rows="1"
        class="flex-1 resize-none rounded-lg border border-gray-600 
               bg-gray-700 p-3 text-gray-100 placeholder-gray-400
               focus:outline-none focus:ring-2 focus:ring-ara-500 focus:border-transparent
               disabled:opacity-50 disabled:cursor-not-allowed
               min-h-[48px] max-h-[200px]"
        {disabled}
      ></textarea>
      
      {#if disabled}
        <!-- Stop/Abort button -->
        <button
          onclick={() => wsStore.abort(conversationId)}
          class="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-medium transition-colors flex items-center gap-2"
          title="Stop generating"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor" />
          </svg>
          Stop
        </button>
      {:else}
        <!-- Send button -->
        <button
          onclick={handleSend}
          disabled={!text.trim()}
          class="px-4 py-2 rounded-lg bg-ara-600 hover:bg-ara-700 disabled:bg-gray-600 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors flex items-center gap-2"
          title="Send message"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 19l9 2-9-18-9 2-9 18 9 2-9-2zm0 0v-8" />
          </svg>
          Send
        </button>
      {/if}
    </div>
    
    <p class="mt-2 text-xs text-gray-500">
      Press <kbd class="px-1.5 py-0.5 bg-gray-700 rounded text-gray-400">Enter</kbd> to send, 
      <kbd class="px-1.5 py-0.5 bg-gray-700 rounded text-gray-400">Shift+Enter</kbd> for new line
    </p>
  </div>
</div>
