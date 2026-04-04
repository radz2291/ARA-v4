<script lang="ts">
  import type { SystemMessage } from '$lib/shared/types/conversation';

  interface Props {
    msg: SystemMessage;
  }

  let { msg }: Props = $props();
  let expanded = $state(false);

  function toggle() {
    if (msg.compactionSummary) {
      expanded = !expanded;
    }
  }
</script>

<div class="flex flex-col items-center py-3">
  <!-- Trigger row -->
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="flex items-center gap-2 text-xs {msg.compactionSummary ? 'cursor-pointer select-none hover:text-gray-300 transition-colors' : ''} {msg.status === 'running' ? 'text-gray-500' : 'text-gray-400'}"
    onclick={toggle}
    role={msg.compactionSummary ? 'button' : undefined}
  >
    {#if msg.status === 'running'}
      <div class="w-3 h-3 border-2 border-gray-500 border-t-transparent rounded-full animate-spin"></div>
      <span>{msg.content}</span>
    {:else}
      <span>&mdash; &#10022; {msg.content} &mdash;</span>
      {#if msg.compactionSummary}
        <svg
          class="w-3 h-3 transition-transform duration-200 {expanded ? 'rotate-180' : ''}"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          stroke-width="2"
        >
          <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      {/if}
    {/if}
  </div>

  <!-- Expanded summary panel -->
  {#if expanded && msg.compactionSummary}
    <div class="mt-2 w-full max-w-2xl rounded border border-gray-700 bg-gray-900/50 px-4 py-3">
      <div class="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-gray-500">
        Compaction Summary &mdash; what the AI sees
      </div>
      <pre class="max-h-64 overflow-y-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-gray-300">{msg.compactionSummary}</pre>
    </div>
  {/if}
</div>
