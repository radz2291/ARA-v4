<script lang="ts">
  import { onMount } from 'svelte';
  import { wsStore, connected, connecting, error } from '$lib/client/stores/websocketStore';
  import { initializeMachines, cleanupMachines } from '$lib/client/stores/appStore';
  import Sidebar from './Sidebar.svelte';
  import type { Snippet } from 'svelte';
  
  interface Props {
    children: Snippet;
  }
  
  let { children }: Props = $props();
  
  onMount(() => {
    initializeMachines();
    wsStore.connect();
    
    return () => {
      wsStore.disconnect();
      cleanupMachines();
    };
  });
</script>

<div class="flex h-screen bg-gray-950 text-gray-100">
  <!-- Sidebar -->
  <Sidebar />
  
  <!-- Main Content -->
  <main class="flex-1 flex flex-col min-w-0 md:ml-64">
    <!-- Header -->
    <header class="h-14 border-b border-gray-700 flex items-center justify-between px-6 bg-gray-900/50 shrink-0">
      <h1 class="text-lg font-semibold text-white">ARA</h1>
      
      <!-- Connection Status -->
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
    
    <!-- Page Content -->
    <div class="flex-1 overflow-hidden">
      {@render children()}
    </div>
  </main>
</div>

<!-- Error Toast -->
{#if $error}
  <div class="fixed bottom-4 right-4 bg-red-900/90 border border-red-700 text-red-100 px-4 py-3 rounded-lg shadow-lg flex items-center gap-3 z-50 max-w-md">
    <svg class="w-5 h-5 text-red-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
    <span class="text-sm">{$error}</span>
    <button 
      onclick={() => wsStore.clearError()}
      class="text-red-400 hover:text-red-300 shrink-0"
      aria-label="Dismiss"
    >
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>
  </div>
{/if}
