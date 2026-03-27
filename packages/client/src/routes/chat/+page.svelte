<script lang="ts">
  import Sidebar from '../../components/Layout/Sidebar.svelte';
  import Message from '../../components/Chat/Message.svelte';
  import ChatInput from '../../components/Chat/ChatInput.svelte';
  import { appState, activeMessages, isStreaming, createConversation } from '$lib/stores/websocketStore';
  import { onMount } from 'svelte';
  import { on } from 'svelte/events';
  
  let messagesContainer: HTMLDivElement | undefined = $state();
  let isMobile = $state(false);
  
  // Computed: current streaming text for active conversation
  let currentStreamingText = $derived(
    $appState.activeConversationId 
      ? $appState.currentText[$appState.activeConversationId] ?? ''
      : ''
  );
  
  onMount(() => {
    // Check for mobile
    const checkMobile = () => {
      isMobile = window.innerWidth < 1024;
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    
    // Create initial conversation if none exists
    if ($appState.conversations.length === 0) {
      setTimeout(() => createConversation(), 500);
    }
    
    return () => window.removeEventListener('resize', checkMobile);
  });
  
  $effect(() => {
    if (messagesContainer) {
      messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }
  });
</script>

<div class="flex h-screen">
  <!-- Desktop Sidebar -->
  {#if !isMobile}
    <Sidebar />
  {/if}
  
  <div class="flex-1 flex flex-col min-w-0">
    <header class="h-14 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex items-center px-4">
      <h2 class="text-lg font-medium">
        {$appState.conversations.find(c => c.id === $appState.activeConversationId)?.title ?? 'New Chat'}
      </h2>
      
      {#if $isStreaming}
        <span class="ml-3 text-xs text-gray-500 flex items-center gap-1">
          <span class="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></span>
          Thinking...
        </span>
      {/if}
    </header>
    
    <div bind:this={messagesContainer} class="flex-1 overflow-y-auto bg-gray-50 dark:bg-gray-900 p-4">
      <div class="max-w-3xl mx-auto space-y-4">
        {#if $activeMessages.length === 0 && !currentStreamingText}
          <div class="text-center py-12">
            <h3 class="text-lg font-medium mb-2">Start a conversation</h3>
            <p class="text-gray-500">Type a message below to begin.</p>
          </div>
        {:else}
          {#each $activeMessages as msg (msg.id)}
            <Message message={msg} />
          {/each}
          
          <!-- Streaming text display -->
          {#if currentStreamingText}
            <div class="flex gap-3">
              <div class="w-8 h-8 rounded-full bg-gray-600 flex items-center justify-center flex-shrink-0">
                <span class="text-white text-sm">A</span>
              </div>
              <div class="flex-1 max-w-[80%]">
                <div class="rounded-lg px-4 py-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                  <p class="whitespace-pre-wrap">{currentStreamingText}</p>
                  <span class="inline-block w-2 h-4 bg-gray-600 animate-pulse ml-1"></span>
                </div>
              </div>
            </div>
          {/if}
        {/if}
      </div>
    </div>
    
    <ChatInput />
  </div>
</div>
