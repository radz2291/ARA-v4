<script lang="ts">
  import type { SystemMessage } from '$lib/shared/types/conversation';

  interface Props {
    msg: SystemMessage;
  }

  let { msg }: Props = $props();
</script>

<div class="flex items-center justify-center py-3">
  <div class="flex items-center gap-2 text-xs text-gray-500">
    {#if msg.status === 'running'}
      <div class="w-3 h-3 border-2 border-gray-500 border-t-transparent rounded-full animate-spin"></div>
      <span>{msg.content}</span>
    {:else}
      <span class="text-gray-400">&mdash; &#10022; {msg.content} &mdash;</span>
    {/if}
  </div>
</div>
