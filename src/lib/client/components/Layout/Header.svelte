<script lang="ts">
  import { connected, connecting, error } from '$lib/client/stores/websocketStore';
  import type { Snippet } from 'svelte';

  interface Props {
    onMenuClick?: () => void;
    isMobile?: boolean;
  }

  let { onMenuClick, isMobile = false }: Props = $props();
</script>

<header class="h-14 border-b border-gray-700 flex items-center justify-between px-4 md:px-6 bg-gray-900/50 shrink-0">
  <!-- Left: Menu button (mobile) + Title -->
  <div class="flex items-center gap-3">
    {#if isMobile && onMenuClick}
      <button
        onclick={onMenuClick}
        class="p-2 rounded-lg hover:bg-gray-800 text-gray-300 transition-colors"
        aria-label="Open menu"
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>
    {/if}
    <h1 class="text-lg font-semibold text-white">ARA</h1>
  </div>

  <!-- Right: Connection Status -->
  <div class="flex items-center gap-2">
    {#if $connecting}
      <div class="w-2 h-2 rounded-full bg-yellow-400 animate-pulse"></div>
      <span class="text-xs text-yellow-400">Connecting...</span>
    {:else if $connected}
      <div class="w-2 h-2 rounded-full bg-green-400"></div>
      <span class="text-xs text-green-400">Connected</span>
    {:else}
      <div class="w-2 h-2 rounded-full bg-red-400"></div>
      <span class="text-xs text-red-400">Disconnected</span>
    {/if}
  </div>
</header>
