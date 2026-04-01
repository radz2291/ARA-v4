<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { wsStore, agents, activeConversationId } from '$lib/client/stores/websocketStore';

  onMount(() => {
    wsStore.listAgents();
  });

  function handleSelectAgent(agentName: string | null) {
    const convId = $activeConversationId;
    if (convId) {
      wsStore.setAgent(convId, agentName);
    }
    goto('/chat');
  }

  // Group agents by category
  const grouped = $derived.by(() => {
    const map = new Map<string, typeof $agents>();
    for (const agent of $agents) {
      if (!map.has(agent.category)) map.set(agent.category, []);
      map.get(agent.category)!.push(agent);
    }
    return map;
  });
</script>

<div class="flex flex-col h-full">
  <!-- Header -->
  <div class="border-b border-gray-700 px-6 py-4 flex items-center justify-between bg-gray-900/50 shrink-0">
    <div>
      <h2 class="text-xl font-semibold text-white">Agents</h2>
      <p class="text-sm text-gray-400 mt-1">Select an agent to change the behavior of your current conversation</p>
    </div>
    <a
      href="/chat"
      class="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded-lg text-sm transition-colors"
    >
      ← Back to Chat
    </a>
  </div>

  <!-- Content -->
  <div class="flex-1 overflow-y-auto p-6">
    {#if $agents.length === 0}
      <!-- Loading / Empty -->
      <div class="flex items-center justify-center h-64">
        <div class="text-center">
          {#if $agents.length === 0}
            <div class="w-12 h-12 border-4 border-ara-400 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <p class="text-gray-400">Discovering agents...</p>
          {:else}
            <div class="w-16 h-16 bg-gray-800 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <svg class="w-8 h-8 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </div>
            <h3 class="text-lg font-semibold text-gray-200 mb-2">No Agents Found</h3>
            <p class="text-gray-400 text-sm max-w-md">
              Add agents to <code class="bg-gray-800 px-1.5 py-0.5 rounded text-xs">~/.pi/agent/agents/</code>
              to see them here.
            </p>
          {/if}
        </div>
      </div>
    {:else}
      <!-- No Agent (Default) Card -->
      <div class="mb-6">
        <button
          onclick={() => handleSelectAgent(null)}
          class="w-full text-left p-4 rounded-xl border-2 border-dashed border-gray-600 hover:border-ara-500 hover:bg-gray-800/50 transition-all group"
        >
          <div class="flex items-center gap-4">
            <div class="w-12 h-12 rounded-xl bg-gray-700 flex items-center justify-center group-hover:bg-gray-600 transition-colors">
              <svg class="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <div>
              <h3 class="font-semibold text-gray-200 group-hover:text-white transition-colors">No Agent (Default)</h3>
              <p class="text-sm text-gray-400">Use the default Pi behavior without any agent personality</p>
            </div>
          </div>
        </button>
      </div>

      <!-- Agent Cards by Category -->
      {#each Array.from(grouped.entries()) as [category, categoryAgents] (category)}
        <div class="mb-6">
          <h3 class="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3 px-1">{category}</h3>
          <div class="grid gap-3">
            {#each categoryAgents as agent (agent.name)}
              <button
                onclick={() => handleSelectAgent(agent.name)}
                class="w-full text-left p-4 rounded-xl bg-gray-800/50 border border-gray-700 hover:border-ara-500 hover:bg-gray-800 transition-all group"
              >
                <div class="flex items-center gap-4">
                  <div class="w-12 h-12 rounded-xl bg-ara-600/20 flex items-center justify-center group-hover:bg-ara-600/30 transition-colors shrink-0">
                    <svg class="w-6 h-6 text-ara-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <h3 class="font-semibold text-gray-200 group-hover:text-white transition-colors">{agent.name}</h3>
                      <span class="text-[10px] px-1.5 py-0.5 rounded-full bg-gray-700 text-gray-400 uppercase">{agent.source}</span>
                    </div>
                    <p class="text-sm text-gray-400 mt-0.5 line-clamp-2">{agent.description}</p>
                  </div>
                </div>
              </button>
            {/each}
          </div>
        </div>
      {/each}
    {/if}
  </div>
</div>
