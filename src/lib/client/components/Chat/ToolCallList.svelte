<script lang="ts">
  import type { ToolCallDisplay } from '$lib/shared/types/conversation';
  import ToolCall from './ToolCall.svelte';
  
  interface Props {
    toolCalls: ToolCallDisplay[];
  }
  
  let { toolCalls }: Props = $props();
</script>

<div class="my-3 space-y-2">
  {#each toolCalls as tc (tc.id)}
    <ToolCall toolCall={tc} />
  {/each}
</div>

{#if toolCalls.length === 0}
  <div class="text-xs text-gray-500 italic">No tool calls</div>
{/if}
