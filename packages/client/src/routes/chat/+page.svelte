<script lang="ts">
  import Sidebar from '../../components/Layout/Sidebar.svelte';
  import Message from '../../components/Chat/Message.svelte';
  import ChatInput from '../../components/Chat/ChatInput.svelte';
  import { appState, activeMessages, isStreaming, createConversation } from '$lib/stores/websocketStore';
  import { onMount } from 'svelte';
  
  let messagesContainer: HTMLDivElement | undefined = $state();
  
  $effect(() => {
    if (messagesContainer && $activeMessages.length > 0) {
      messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }
  });
  
  onMount(() => {
    if ($appState.conversations.length === 0) {
      setTimeout(() => createConversation(), 500);
    }
  });
</script>

<div class="flex h-screen">
  <Sidebar />
  
  <div class="flex-1 flex flex-col min-w-0">
    <header class="h-14 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex items-center px-4">
      <h2 class="text-lg font-medium">
        {$appState.conversations.find(c => c.id === $appState.activeConversationId)?.title ?? 'New Chat'}
      </h2>
    </header>
    
    <div bind:this={messagesContainer} class="flex-1 overflow-y-auto bg-gray-50 dark:bg-gray-900 p-4">
      <div class="max-w-3xl mx-auto space-y-4">
        {#if $activeMessages.length === 0}
          <div class="text-center py-12">
            <h3 class="text-lg font-medium mb-2">Start a conversation</h3>
            <p class="text-gray-500">Type a message below to begin.</p>
          </div>
        {:else}
          {#each $activeMessages as msg (msg.id)}
            <Message message={msg} />
          {/each}
        {/if}
      </div>
    </div>
    
    <ChatInput />
  </div>
</div>
