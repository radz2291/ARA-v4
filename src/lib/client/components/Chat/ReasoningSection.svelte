<script lang="ts">
  import { onMount } from 'svelte';
  
  interface Props {
    reasoning: string;
    isStreaming?: boolean;
  }
  
  let { reasoning, isStreaming = false }: Props = $props();
  
  let isExpanded = $state(true);
  let wasStreaming = $state(false);
  
  // Auto-expand when stream starts; auto-collapse only when stream ends
  $effect(() => {
    if (isStreaming && !wasStreaming) {
      // Stream just started - expand to show thinking
      isExpanded = true;
      wasStreaming = true;
    } else if (!isStreaming && wasStreaming) {
      // Stream just ended - collapse (reasoning is now complete)
      isExpanded = false;
      wasStreaming = false;
    }
  });
  
  function toggle() {
    isExpanded = !isExpanded;
  }
</script>

<div class="mb-3 rounded-lg border border-gray-700/60 bg-gray-800/40 overflow-hidden">
  <button
    onclick={toggle}
    class="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-gray-700/60 transition-colors"
  >
    <!-- Brain Icon -->
    <svg class="w-4 h-4 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.663 17h4.073 1.07-1.315-2.052a2.055 0 1.07-1 4.347m1.697a.496.49 0 0-.75.63.75-1.53h-3.38a8 8 0 011.18-1.142 7.5 7.5 0 011.18 1.142c0 0-.636.664-.33l-4.003-1.007-.495-.588-.172-.683.004-.088-.059-.05-.003-2.898z" />
    </svg>
    
    <span class="text-xs font-medium text-gray-400 flex-1">
      {#if isStreaming && !reasoning}
        Thinking...
      {:else}
        Reasoning
      {/if}
    </span>
    
    <!-- Expand/Collapse Icon -->
    {#if isExpanded}
      <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 15l7-7 7 7" />
      </svg>
    {:else}
      <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
      </svg>
    {/if}
  </button>

  {#if isExpanded}
    <div class="px-3 pb-3 pt-1 border-t border-gray-700/60">
      {#if isStreaming && !reasoning}
        <div class="flex gap-1 py-1">
          <div class="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce"></div>
          <div class="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce" style="animation-delay: 0.15s;"></div>
          <div class="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce" style="animation-delay: 0.3s;"></div>
        </div>
      {:else}
        <p class="text-xs text-gray-400 whitespace-pre-wrap leading-relaxed">
          {reasoning}
          {#if isStreaming}
            <span class="inline-block w-0.5 h-3 bg-gray-400 animate-pulse ml-0.5 align-middle"></span>
          {/if}
        </p>
      {/if}
    </div>
  {/if}
</div>
