<script lang="ts">
  import { onMount } from 'svelte';
  import { wsStore, connected, connecting, error } from '$lib/client/stores/websocketStore';
  import type { Snippet } from 'svelte';
  
  interface Props {
    children: Snippet;
  }
  
  let { children }: Props = $props();
  
  let selectedModel = $state('minimax/MiniMax-M2.5');
  
  // Available models (provider/model-id format)
  const models = [
    { value: 'minimax/MiniMax-M2.5', label: 'MiniMax M2.5' },
    { value: 'anthropic/claude-sonnet-4-20250514', label: 'Claude Sonnet 4' },
    { value: 'anthropic/claude-opus-4-5', label: 'Claude Opus 4' },
    { value: 'openai/gpt-4o', label: 'GPT-4o' },
    { value: 'openai/o3', label: 'OpenAI O3' },
    { value: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
  ];
  
  function handleModelChange(e: Event) {
    const target = e.target as HTMLSelectElement;
    selectedModel = target.value;
    wsStore.setModel(selectedModel);
  }
  
  // Connect WebSocket on mount
  onMount(() => {
    wsStore.connect();
    return () => wsStore.disconnect();
  });
</script>

<div class="flex h-screen bg-gray-900 text-gray-100">
  <!-- Main Content -->
  <div class="flex-1 flex flex-col min-w-0">
    <!-- Header -->
    <header class="h-14 border-b border-gray-700 flex items-center px-4 bg-gray-800/50">
      <h1 class="text-lg font-semibold text-ara-400">ARA</h1>
      <span class="text-xs text-gray-500 ml-2">Advanced Resolution Agent</span>
      
      <div class="ml-auto flex items-center gap-4">
        <!-- Model Selector -->
        <select
          value={selectedModel}
          onchange={handleModelChange}
          class="text-sm bg-gray-700 border border-gray-600 rounded px-2 py-1 text-gray-200 focus:outline-none focus:ring-2 focus:ring-ara-500"
        >
          {#each models as model}
            <option value={model.value}>{model.label}</option>
          {/each}
        </select>
        
        <!-- Connection Status -->
        {#if $connecting}
          <span class="text-xs text-yellow-400">Connecting...</span>
        {:else if $connected}
          <span class="text-xs text-green-400">● Connected</span>
        {:else}
          <span class="text-xs text-red-400">● Disconnected</span>
        {/if}
      </div>
    </header>
    
    <!-- Page Content -->
    <main class="flex-1 overflow-hidden">
      {@render children()}
    </main>
  </div>
</div>

<!-- Error Toast -->
{#if $error}
  <div class="fixed bottom-4 right-4 bg-red-900/90 border border-red-700 text-red-100 px-4 py-3 rounded-lg shadow-lg flex items-center gap-3 z-50">
    <svg class="w-5 h-5 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
    <span class="text-sm">{$error}</span>
    <button 
      onclick={() => wsStore.clearError()}
      class="text-red-400 hover:text-red-300"
    >
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>
  </div>
{/if}
