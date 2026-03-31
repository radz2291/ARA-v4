<script lang="ts">
  import type { ToolCallDisplay } from '$lib/shared/types/conversation';
  
  interface Props {
    toolCall: ToolCallDisplay;
  }
  
  let { toolCall }: Props = $props();
  
  let isExpanded = $state(false);
  
  const statusIcon = $derived.by(() => {
    switch (toolCall.status) {
      case 'running':
        return 'animate-spin text-blue-400';
      case 'completed':
        return 'text-green-400';
      case 'error':
        return 'text-red-400';
      default:
        return 'text-gray-500';
    }
  });
  
  const statusColor = $derived.by(() => {
    switch (toolCall.status) {
      case 'running': return 'border-blue-500/50 bg-blue-500/5';
      case 'completed': return 'border-green-500/50 bg-green-500/5';
      case 'error': return 'border-red-500/50 bg-red-500/5';
      default: return 'border-gray-600/50 bg-gray-800/30';
    }
  });
</script>

<div class="tool-call rounded-lg border overflow-hidden {statusColor}">
  <!-- Header -->
  <button
    onclick={() => isExpanded = !isExpanded}
    class="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-white/5 transition-colors"
  >
    <!-- Status Icon -->
    {#if toolCall.status === 'running'}
      <svg class="w-4 h-4 animate-spin text-blue-400" fill="none" viewBox="0 0 24 24">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
      </svg>
    {:else if toolCall.status === 'completed'}
      <svg class="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
      </svg>
    {:else if toolCall.status === 'error'}
      <svg class="w-4 h-4 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
      </svg>
    {:else}
      <svg class="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2" fill="none" />
      </svg>
    {/if}
    
    <!-- Tool Name -->
    <span class="font-mono text-xs text-gray-300 flex-1">
      {toolCall.name}
    </span>
    
    <!-- Expand/Collapse Icon -->
    <svg 
      class="w-4 h-4 text-gray-500 transition-transform duration-200"
      class:rotate-90={isExpanded}
      fill="none" 
      stroke="currentColor" 
      viewBox="0 0 24 24"
    >
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
    </svg>
  </button>
  
  <!-- Expanded Content -->
  {#if isExpanded}
    <div class="border-t border-gray-700/50">
      <!-- Arguments -->
      {#if toolCall.args && Object.keys(toolCall.args).length > 0}
        <div class="px-3 py-2 bg-black/20">
          <div class="text-[10px] uppercase tracking-widest text-gray-500 mb-1">Arguments</div>
          <pre class="text-xs text-gray-400 overflow-x-auto">{JSON.stringify(toolCall.args, null, 2)}</pre>
        </div>
      {/if}
      
      <!-- Result -->
      {#if toolCall.status === 'completed' && toolCall.result !== undefined}
        <div class="px-3 py-2 bg-black/20 border-t border-gray-700/50">
          <div class="text-[10px] uppercase tracking-widest text-green-500/70 mb-1">Result</div>
          <pre class="text-xs text-gray-400 overflow-x-auto max-h-[200px] overflow-y-auto">
            {typeof toolCall.result === 'string' ? toolCall.result : JSON.stringify(toolCall.result, null, 2)}
          </pre>
        </div>
      {/if}
      
      <!-- Error -->
      {#if toolCall.status === 'error' && toolCall.error}
        <div class="px-3 py-2 bg-red-500/10 border-t border-red-500/20">
          <div class="text-[10px] uppercase tracking-widest text-red-400 mb-1">Error</div>
          <pre class="text-xs text-red-300 overflow-x-auto">{toolCall.error}</pre>
        </div>
      {/if}
    </div>
  {/if}
</div>
