<script lang="ts">
  import type { DisplayMessage, AssistantMessage } from '$lib/shared/types/conversation';
  
  interface Props {
    msg: DisplayMessage;
  }
  
  let { msg }: Props = $props();
  
  const isUser = $derived(msg.role === 'user');
</script>

<div class="flex {isUser ? 'justify-end' : 'justify-start'}">
  <div 
    class="max-w-3xl rounded-lg px-4 py-3 {isUser 
      ? 'bg-ara-600 text-white' 
      : 'bg-gray-800 border border-gray-700'}"
  >
    {#if isUser}
      <!-- User Message -->
      <p class="whitespace-pre-wrap">{msg.content}</p>
    {:else}
      <!-- Assistant Message -->
      {@const assistantMsg = msg as AssistantMessage}
      
      <!-- Thinking Block -->
      {#if assistantMsg.thinking}
        <details class="mb-3">
          <summary class="cursor-pointer text-sm text-gray-400 hover:text-gray-300 select-none">
            💭 Thinking...
          </summary>
          <div class="mt-2 p-2 bg-gray-900/50 rounded text-sm text-gray-400 whitespace-pre-wrap">
            {assistantMsg.thinking}
          </div>
        </details>
      {/if}
      
      <!-- Tool Calls -->
      {#if assistantMsg.toolCalls.length > 0}
        <div class="space-y-2 mb-3">
          {#each assistantMsg.toolCalls as tc (tc.id)}
            <div class="tool-call {tc.status}">
              <div class="flex items-center gap-2 text-sm">
                {#if tc.status === 'running'}
                  <svg class="w-4 h-4 animate-spin text-blue-400" fill="none" viewBox="0 0 24 24">
                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                {:else if tc.status === 'completed'}
                  <span class="text-green-400">✓</span>
                {:else if tc.status === 'error'}
                  <span class="text-red-400">✗</span>
                {:else}
                  <span class="text-gray-500">○</span>
                {/if}
                <span class="font-mono text-xs text-gray-300">{tc.name}</span>
              </div>
            </div>
          {/each}
        </div>
      {/if}
      
      <!-- Content -->
      {#if assistantMsg.content}
        <div class="prose prose-invert max-w-none">
          <p class="whitespace-pre-wrap">{assistantMsg.content}</p>
        </div>
      {/if}
      
      <!-- Streaming Cursor -->
      {#if assistantMsg.isStreaming}
        <span class="inline-block w-2 h-4 bg-ara-400 animate-cursor-pulse ml-1"></span>
      {/if}
    {/if}
  </div>
</div>
