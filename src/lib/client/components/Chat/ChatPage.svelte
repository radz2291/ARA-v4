<script lang="ts">
  import { wsStore, activeConversation, connected } from '$lib/client/stores/websocketStore';
  import { chatStore, isStreaming } from '$lib/client/stores/appStore';
  import MessageList from '$lib/client/components/Chat/MessageList.svelte';
  import ChatInput from '$lib/client/components/Chat/ChatInput.svelte';
  import TypingIndicator from '$lib/client/components/Chat/TypingIndicator.svelte';
  
  function handleNewChat() {
    wsStore.createConversation();
  }
  
  // Sync streaming state with chat machine
  $effect(() => {
    if ($activeConversation?.isStreaming && !$isStreaming) {
      chatStore.streamingStart();
    } else if (!$activeConversation?.isStreaming && $isStreaming) {
      chatStore.streamingEnd();
    }
  });
  
  // Debug: log active conversation
  $effect(() => {
    const conv = $activeConversation;
    console.log('[ChatPage] Active conversation:', conv?.id, 'messages:', conv?.messages?.length, 'isStreaming:', conv?.isStreaming);
  });
</script>

<div class="flex flex-col h-full">
  {#if $activeConversation}
    <!-- Messages Area -->
    <div class="flex-1 overflow-y-auto">
      <MessageList messages={$activeConversation.messages} />
      
      <!-- Show typing indicator when streaming -->
      {#if $activeConversation.isStreaming}
        <TypingIndicator />
      {/if}
    </div>
    
    <!-- Input Area -->
    <ChatInput 
      conversationId={$activeConversation.id}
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
