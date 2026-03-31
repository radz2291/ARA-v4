<script lang="ts">
  import { wsStore } from '$lib/client/stores/websocketStore';
  import { chatStore, inputText, isStreaming } from '$lib/client/stores/appStore';
  
  interface Props {
    conversationId: string;
    disabled?: boolean;
  }
  
  let { conversationId, disabled = false }: Props = $props();
  
  let textarea: HTMLTextAreaElement;
  
  // Get input from the chat machine
  let text = $derived($inputText);
  
  function handleInput(e: Event) {
    const target = e.target as HTMLTextAreaElement;
    chatStore.setInput(target.value);
  }
  
  function handleSend() {
    if (!$inputText.trim() || disabled || $isStreaming) return;
    
    wsStore.sendMessage(conversationId, $inputText.trim());
    chatStore.clearInput();
    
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
    if (textarea && text !== undefined) {
      textarea.style.height = 'auto';
      textarea.style.height = Math.min(textarea.scrollHeight, 200) + 'px';
    }
  });
  
  // Determine if send should be disabled
  let sendDisabled = $derived(!$inputText.trim() || disabled || $isStreaming);
</script>

<div class="border-t border-gray-700 p-4 bg-gray-800/50">
  <div class="max-w-4xl mx-auto">
    <div class="relative">
      <textarea
        bind:this={textarea}
        value={text}
        oninput={handleInput}
        onkeydown={handleKeydown}
        placeholder="Type a message..."
        rows="1"
        class="w-full resize-none rounded-lg border border-gray-600 
               bg-gray-700 p-3 pr-12 text-gray-100 placeholder-gray-400
               focus:outline-none focus:ring-2 focus:ring-ara-500 focus:border-transparent
               disabled:opacity-50 disabled:cursor-not-allowed
               min-h-[48px] max-h-[200px]"
        disabled={disabled || $isStreaming}
      ></textarea>
      
      <button
        onclick={handleSend}
        disabled={sendDisabled}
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
