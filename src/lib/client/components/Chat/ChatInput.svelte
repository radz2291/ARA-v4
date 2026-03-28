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
    <div class="relative">
      <textarea
        bind:this={textarea}
        bind:value={text}
        onkeydown={handleKeydown}
        placeholder="Type a message..."
        rows="1"
        class="w-full resize-none rounded-lg border border-gray-600 
               bg-gray-700 p-3 pr-12 text-gray-100 placeholder-gray-400
               focus:outline-none focus:ring-2 focus:ring-ara-500 focus:border-transparent
               disabled:opacity-50 disabled:cursor-not-allowed
               min-h-[48px] max-h-[200px]"
        {disabled}
      ></textarea>
      
      <button
        onclick={handleSend}
        disabled={!text.trim() || disabled}
        class="absolute right-2 bottom-2 p-2 rounded-lg
               bg-ara-600 hover:bg-ara-700 disabled:bg-gray-600 disabled:cursor-not-allowed
               text-white transition-colors"
        title="Send message"
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
        </svg>
      </button>
    </div>
    
    <p class="mt-2 text-xs text-gray-500">
      Press <kbd class="px-1.5 py-0.5 bg-gray-700 rounded text-gray-400">Enter</kbd> to send, 
      <kbd class="px-1.5 py-0.5 bg-gray-700 rounded text-gray-400">Shift+Enter</kbd> for new line
    </p>
  </div>
</div>
