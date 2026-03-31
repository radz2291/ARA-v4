<script lang="ts">
  import type { DisplayMessage, AssistantMessage } from '$lib/shared/types/conversation';
  import ReasoningSection from './ReasoningSection.svelte';
  import ToolCallList from './ToolCallList.svelte';
  import MarkdownContent from './MarkdownContent.svelte';
  
  interface Props {
    msg: DisplayMessage;
  }
  
  let { msg }: Props = $props();
  
  const isUser = $derived(msg.role === 'user');
  const timeStr = $derived(new Date(msg.timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  }));
</script>

{#if isUser}
  <!-- User Message -->
  <div class="flex justify-end gap-3">
    <div class="flex flex-col items-end max-w-[80%]">
      <div class="bg-ara-600 text-white rounded-2xl rounded-tr-sm px-4 py-3 shadow-sm">
        <p class="text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
      </div>
      <span class="text-xs text-gray-500 mt-1">{timeStr}</span>
    </div>
    <div class="w-8 h-8 rounded-full bg-gray-700 flex items-center justify-center shrink-0">
      <span class="text-xs font-semibold text-gray-300">U</span>
    </div>
  </div>
{:else}
  {@const assistantMsg = msg as AssistantMessage}
  
  <!-- Assistant Message -->
  <div class="flex gap-3">
    <div class="w-8 h-8 rounded-full bg-ara-600 flex items-center justify-center shrink-0">
      <span class="text-xs font-bold text-white">A</span>
    </div>
    
    <div class="flex-1 min-w-0">
      <!-- Reasoning Section -->
      {#if assistantMsg.thinking}
        <ReasoningSection 
          reasoning={assistantMsg.thinking} 
          isStreaming={assistantMsg.isStreaming}
        />
      {/if}
      
      <!-- Tool Calls -->
      {#if assistantMsg.toolCalls && assistantMsg.toolCalls.length > 0}
        <ToolCallList toolCalls={assistantMsg.toolCalls} />
      {/if}
      
      <!-- Main Content -->
      {#if assistantMsg.content}
        <div class="prose prose-invert prose-sm max-w-none">
          <MarkdownContent content={assistantMsg.content} />
        </div>
        {#if assistantMsg.isStreaming}
          <span class="inline-block w-0.5 h-4 bg-ara-400 animate-pulse ml-1"></span>
        {/if}
      {:else if assistantMsg.isStreaming && (!assistantMsg.toolCalls || assistantMsg.toolCalls.length === 0) && !assistantMsg.thinking}
        <div class="flex gap-1 py-2">
          <div class="w-2 h-2 rounded-full bg-gray-400 animate-bounce"></div>
          <div class="w-2 h-2 rounded-full bg-gray-400 animate-bounce" style="animation-delay: 0.15s;"></div>
          <div class="w-2 h-2 rounded-full bg-gray-400 animate-bounce" style="animation-delay: 0.3s;"></div>
        </div>
      {/if}
      
      <span class="text-xs text-gray-500 mt-2 block">{timeStr}</span>
    </div>
  </div>
{/if}
