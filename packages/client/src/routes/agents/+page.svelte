<script lang="ts">
  import { onMount } from 'svelte';
  import { appState, listAgents } from '$lib/stores/websocketStore';
  import Sidebar from '../../components/Layout/Sidebar.svelte';
  
  let isMobile = $state(false);
  let selectedAgent = $state<string | null>(null);
  
  onMount(() => {
    listAgents();
    const checkMobile = () => { isMobile = window.innerWidth < 1024; };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  });
  
  function handleSelect(agentName: string) {
    selectedAgent = selectedAgent === agentName ? null : agentName;
  }
</script>

<div class="flex h-screen">
  {#if !isMobile}
    <Sidebar />
  {/if}
  <div class="flex-1 flex flex-col">
    <header class="h-14 border-b dark:border-gray-700 bg-white dark:bg-gray-800 flex items-center px-4">
      <h2 class="text-lg font-medium">Agents</h2>
    </header>
    <div class="flex-1 overflow-y-auto p-4">
      <div class="max-w-2xl mx-auto mb-6">
        <p class="text-sm text-gray-500 mb-4">
          Select an agent to use in your conversations. The agent will provide specific instructions and behavior.
        </p>
      </div>
      
      {#if $appState.agents.length === 0}
        <p class="text-center text-gray-500 py-12">No agents found</p>
        <p class="text-center text-sm text-gray-400">Add agents to ~/.pi/agent/agents/</p>
      {:else}
        <div class="grid gap-4 md:grid-cols-2 max-w-4xl mx-auto">
          {#each $appState.agents as a (a.name)}
            <button
              class="text-left p-4 bg-white dark:bg-gray-800 rounded-lg border transition-all
                     {selectedAgent === a.name 
                       ? 'ring-2 ring-blue-500 border-blue-500' 
                       : 'hover:border-gray-300 dark:hover:border-gray-600'}"
              onclick={() => handleSelect(a.name)}
            >
              <div class="flex items-center justify-between">
                <h3 class="font-medium">{a.name}</h3>
                {#if selectedAgent === a.name}
                  <span class="text-xs bg-blue-500 text-white px-2 py-1 rounded">Selected</span>
                {/if}
              </div>
              <p class="text-sm text-gray-500 mt-2">{a.description || 'No description'}</p>
            </button>
          {/each}
        </div>
      {/if}
    </div>
  </div>
</div>
