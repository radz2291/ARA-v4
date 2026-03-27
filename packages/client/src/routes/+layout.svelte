<script lang="ts">
  import '../app.css';
  import { onMount } from 'svelte';
  import { connection, connect } from '$lib/stores/websocketStore';
  
  let { children } = $props();
  
  onMount(() => {
    if (!$connection.connected && !$connection.connecting) {
      connect();
    }
  });
</script>

<div class="min-h-screen flex flex-col bg-gray-50 dark:bg-gray-900">
  {#if !$connection.connected}
    <div class="bg-yellow-500 text-yellow-900 px-4 py-1 text-sm text-center">
      {#if $connection.connecting}
        Connecting...
      {:else}
        Disconnected. {$connection.error ?? 'Reconnecting...'}
      {/if}
    </div>
  {/if}
  
  <main class="flex-1 flex">
    {@render children()}
  </main>
</div>
