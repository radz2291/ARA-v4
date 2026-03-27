<script lang="ts">
  import { appState, createConversation, switchConversation, disposeConversation } from '$lib/stores/websocketStore';
  
  function handleNewChat() {
    createConversation();
  }
  
  function handleSelectChat(id: string) {
    appState.update(s => ({ ...s, activeConversationId: id }));
  }
  
  function handleDelete(id: string, e: Event) {
    e.stopPropagation();
    if (confirm('Delete this chat?')) {
      disposeConversation(id);
    }
  }
</script>

<aside class="w-64 bg-white dark:bg-gray-800 border-r border-gray-200 dark:border-gray-700 flex flex-col h-full">
  <div class="p-4 border-b border-gray-200 dark:border-gray-700">
    <h1 class="text-lg font-semibold">ARA</h1>
  </div>
  
  <div class="p-3">
    <button
      class="w-full flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
      onclick={handleNewChat}
    >
      <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
      </svg>
      New Chat
    </button>
  </div>
  
  <div class="flex-1 overflow-y-auto">
    <div class="px-3 py-2 text-xs font-semibold text-gray-500 uppercase">Chats</div>
    
    {#each $appState.conversations as conv (conv.id)}
      <button
        class="w-full flex items-center gap-3 px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 group {conv.id === $appState.activeConversationId ? 'bg-gray-100 dark:bg-gray-700' : ''}"
        onclick={() => handleSelectChat(conv.id)}
      >
        <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
        </svg>
        <span class="flex-1 text-left text-sm truncate">{conv.title}</span>
        <button class="opacity-0 group-hover:opacity-100 p-1" onclick={(e) => handleDelete(conv.id, e)}>
          <svg class="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </button>
    {:else}
      <div class="px-3 py-4 text-sm text-gray-500 text-center">No chats yet</div>
    {/each}
  </div>
  
  <div class="border-t border-gray-200 dark:border-gray-700 p-2">
    <a href="/history" class="flex items-center gap-3 px-3 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
      History
    </a>
    <a href="/agents" class="flex items-center gap-3 px-3 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">Agents</a>
    <a href="/library" class="flex items-center gap-3 px-3 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">Library</a>
    <a href="/settings" class="flex items-center gap-3 px-3 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg">Settings</a>
  </div>
</aside>
