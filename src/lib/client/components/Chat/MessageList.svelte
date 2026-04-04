<script lang="ts">
  import type { DisplayMessage, SystemMessage } from '$lib/shared/types/conversation';
  import Message from './Message.svelte';
  import CompactionBanner from './CompactionBanner.svelte';

  interface Props {
    messages: DisplayMessage[];
  }

  let { messages }: Props = $props();
  let container: HTMLDivElement;

  // Auto-scroll on new messages
  $effect(() => {
    if (messages && container) {
      container.scrollTop = container.scrollHeight;
    }
  });
</script>

<div bind:this={container} class="p-4 space-y-4 max-w-4xl mx-auto">
  {#each messages as msg (msg.id)}
    {#if msg.role === 'system'}
      <CompactionBanner msg={msg as SystemMessage} />
    {:else}
      <Message {msg} />
    {/if}
  {/each}
</div>
