<script lang="ts">
  import {
    conversations,
    activeConversationId,
    createConversation,
    switchConversation,
    disposeConversation,
  } from '$lib/client/stores/chatStore';
  import { page } from '$app/stores';
  import { goto } from '$app/navigation';
  
  interface Props {
    onClose?: () => void;
  }
  
  let { onClose }: Props = $props();
  
  let currentPath = $derived($page?.url?.pathname || '/');
  
  function handleNewChat() {
    createConversation();
    if (currentPath !== '/chat') {
      goto('/chat');
    }
    onClose?.();
  }
  
  function handleSelect(id: string) {
    switchConversation(id);
    if (currentPath !== '/chat') {
      goto('/chat');
    }
    onClose?.();
  }
  
  function handleDelete(e: Event, convId: string) {
    e.stopPropagation();
    disposeConversation(convId);
  }
  
  function isActive(path: string) {
    return currentPath === path;
  }
</script>

<aside class="fixed inset-y-0 left-0 z-40 w-64 bg-gray-900 border-r border-gray-700 flex flex-col">
  <!-- Logo -->
  <div class="p-4 border-b border-gray-700">
    <a href="/chat" class="flex flex-col items-center gap-2">
      <div class="w-10 h-10 rounded-xl bg-ara-600 flex items-center justify-center">
        <svg class="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
        </svg>
      </div>
      <span class="font-bold text-xl text-white">ARA</span>
      <span class="text-xs text-gray-500">Advanced Resolution Agent</span>
    </a>
  </div>
  
  <!-- Navigation -->
  <nav class="flex-1 overflow-y-auto px-3 py-4">
    <!-- New Chat Button -->
    <button
      onclick={handleNewChat}
      class="w-full bg-ara-600 hover:bg-ara-700 text-white rounded-lg px-4 py-2.5 flex items-center justify-center gap-2 font-medium mb-4"
    >
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
      </svg>
      New Chat
    </button>
    
    <!-- Nav Links -->
    <div class="space-y-1 mb-6">
      <a href="/chat" class="flex items-center gap-3 px-3 py-2.5 rounded-lg {isActive('/chat') ? 'bg-gray-800 text-white' : 'text-gray-300 hover:bg-gray-800'}">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
        </svg>
        <span class="text-sm">Chat</span>
      </a>
      
      <a href="/agents" class="flex items-center gap-3 px-3 py-2.5 rounded-lg {isActive('/agents') ? 'bg-gray-800 text-white' : 'text-gray-300 hover:bg-gray-800'}">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
        </svg>
        <span class="text-sm">Agents</span>
      </a>
      
      <a href="/history" class="flex items-center gap-3 px-3 py-2.5 rounded-lg {isActive('/history') ? 'bg-gray-800 text-white' : 'text-gray-300 hover:bg-gray-800'}">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span class="text-sm">History</span>
      </a>
      
      <a href="/library" class="flex items-center gap-3 px-3 py-2.5 rounded-lg {isActive('/library') ? 'bg-gray-800 text-white' : 'text-gray-300 hover:bg-gray-800'}">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
        </svg>
        <span class="text-sm">Library</span>
      </a>
    </div>
    
    <!-- Conversations -->
    <div>
      <h3 class="text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 mb-2">Recent</h3>
      <div class="space-y-1">
        {#if $conversations.length === 0}
          <p class="text-xs text-gray-500 px-3 py-2">No conversations yet</p>
        {:else}
          {#each $conversations as conv (conv.id)}
            <div 
              class="group relative flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors {$activeConversationId === conv.id ? 'bg-gray-800 text-white' : 'text-gray-300 hover:bg-gray-800'}"
              onclick={() => handleSelect(conv.id)}
              role="button"
              tabindex="0"
              onkeydown={(e) => e.key === 'Enter' && handleSelect(conv.id)}
            >
              <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
              <span class="text-sm truncate flex-1">{conv.title}</span>
              {#if conv.isStreaming}
                <svg class="w-3 h-3 animate-spin text-ara-400" fill="none" viewBox="0 0 24 24">
                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                </svg>
              {/if}
              <button 
                onclick={(e) => handleDelete(e, conv.id)}
                class="opacity-0 group-hover:opacity-100 p-1 hover:bg-red-500/20 rounded text-red-400"
                aria-label="Delete"
              >
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M6 7H4a1 1 0 00-1 1v1a1 1 0 001 1h16a1 1 0 001-1V8a1 1 0 00-1-1h-2" />
                </svg>
              </button>
            </div>
          {/each}
        {/if}
      </div>
    </div>
  </nav>
  
  <!-- Footer -->
  <div class="p-4 border-t border-gray-700">
    <a href="/settings" class="flex items-center gap-3 px-3 py-2.5 rounded-lg {isActive('/settings') ? 'bg-gray-800 text-white' : 'text-gray-300 hover:bg-gray-800'}">
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
      <span class="text-sm">Settings</span>
    </a>
  </div>
</aside>
