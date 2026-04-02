<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/stores';
  import { agents, activeConversationId, connected, listAgents, createConversation, setAgent } from '$lib/client/stores/chatStore';

  onMount(() => {
    listAgents();

    // If not connected yet, retry when connection is established
    const unsub = connected.subscribe(($connected) => {
      if ($connected) {
        // Small delay to let WS transport stabilize
        setTimeout(() => listAgents(), 200);
      }
    });

    return unsub;
  });

  // Determine mode from URL
  const mode = $derived(($page.url.searchParams.get('mode') === 'switch' && $activeConversationId) ? 'switch' : 'launch');

  // Group agents by category
  const grouped = $derived.by(() => {
    const map = new Map<string, typeof $agents>();
    for (const agent of $agents) {
      if (!map.has(agent.category)) map.set(agent.category, []);
      map.get(agent.category)!.push(agent);
    }
    return map;
  });

  function handleSelectAgent(agentName: string | null) {
    if (mode === 'switch') {
      // Switch agent on current conversation
      const convId = $activeConversationId;
      if (convId) {
        setAgent(convId, agentName);
      }
      goto('/chat');
    } else {
      // Always create a fresh conversation with this agent
      createConversation(agentName ?? undefined);
      goto('/chat');
    }
  }
</script>

<div class="flex flex-col h-full">
  <!-- Header -->
  <div class="border-b border-gray-700 px-6 py-4 flex items-center justify-between bg-gray-900/50 shrink-0">
    <div>
      <h2 class="text-xl font-semibold text-white">
        {#if mode === 'switch'}
          Switch Agent
        {:else}
          Pick an Agent
        {/if}
      </h2>
      <p class="text-sm text-gray-400 mt-1">
        {#if mode === 'switch'}
          Change the agent for your current conversation — history is preserved
        {:else}
          Start a new conversation with a specialized agent
        {/if}
      </p>
    </div>
    {#if mode === 'switch'}
      <a
        href="/chat"
        class="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded-lg text-sm transition-colors"
      >
        ← Back to Chat
      </a>
    {/if}
  </div>

  <!-- Content -->
  <div class="flex-1 overflow-y-auto p-6">
    {#if $agents.length === 0}
      <!-- Loading / Empty -->
      <div class="flex items-center justify-center h-64">
        <div class="text-center">
          <div class="w-12 h-12 border-4 border-ara-400 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p class="text-gray-400">Discovering agents...</p>
        </div>
      </div>
    {:else}
      <!-- No Agent (Default) Card — only in switch mode -->
      {#if mode === 'switch'}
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
                <p class="text-sm text-gray-400">Remove the current agent and use default Pi behavior</p>
              </div>
            </div>
          </button>
        </div>
      {/if}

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
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2  2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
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
