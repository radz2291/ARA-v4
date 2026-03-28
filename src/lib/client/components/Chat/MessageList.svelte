<script lang="ts">
  import type { DisplayMessage } from '$lib/shared/types/conversation';
  import Message from './Message.svelte';
  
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
    <Message {msg} />
  {/each}
</div>
