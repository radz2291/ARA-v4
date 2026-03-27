<script lang="ts">
  import { onMount } from 'svelte';
  import { appState, listAgents } from '$lib/stores/websocketStore';
  import Sidebar from '../../components/Layout/Sidebar.svelte';
  
  onMount(() => listAgents());
</script>

<div class="flex h-screen">
  <Sidebar />
  <div class="flex-1 flex flex-col">
    <header class="h-14 border-b dark:border-gray-700 bg-white dark:bg-gray-800 flex items-center px-4">
      <h2 class="text-lg font-medium">Agents</h2>
    </header>
    <div class="flex-1 overflow-y-auto p-4">
      {#if $appState.agents.length === 0}
        <p class="text-center text-gray-500 py-12">No agents found</p>
      {:else}
        <div class="grid gap-4 md:grid-cols-2 max-w-4xl mx-auto">
          {#each $appState.agents as a (a.name)}
            <div class="p-4 bg-white dark:bg-gray-800 rounded-lg border">
              <h3 class="font-medium">{a.name}</h3>
              <p class="text-sm text-gray-500">{a.description || 'No description'}</p>
            </div>
          {/each}
        </div>
      {/if}
    </div>
  </div>
</div>
