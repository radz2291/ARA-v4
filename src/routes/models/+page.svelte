<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { models, activeConversation, activeConversationId, connected, listModels, setModel } from '$lib/client/stores/chatStore';
  import type { ModelInfo } from '$lib/shared/types';

  onMount(() => {
    listModels();

    const unsub = connected.subscribe(($connected) => {
      if ($connected) {
        setTimeout(() => listModels(), 200);
      }
    });

    return unsub;
  });

  // Group models by provider
  const grouped = $derived.by(() => {
    const map = new Map<string, ModelInfo[]>();
    for (const model of $models) {
      if (!map.has(model.provider)) map.set(model.provider, []);
      map.get(model.provider)!.push(model);
    }
    return map;
  });

  // Current model from active conversation
  const currentModelId = $derived($activeConversation?.model?.modelId ?? null);

  function handleSelectModel(provider: string, modelId: string) {
    const convId = $activeConversationId;
    if (convId) {
      setModel(convId, provider, modelId);
    }
    goto('/chat');
  }
</script>

<div class="flex flex-col h-full">
  <!-- Header -->
  <div class="border-b border-gray-700 px-6 py-4 flex items-center justify-between bg-gray-900/50 shrink-0">
    <div>
      <h2 class="text-xl font-semibold text-white">Model Selection</h2>
      <p class="text-sm text-gray-400 mt-1">Select a model for this conversation</p>
    </div>
    <a
      href="/chat"
      class="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded-lg text-sm transition-colors"
    >
      &larr; Back to Chat
    </a>
  </div>

  <!-- Content -->
  <div class="flex-1 overflow-y-auto p-6">
    {#if $models.length === 0}
      <div class="flex items-center justify-center h-64">
        <div class="text-center">
          <div class="w-12 h-12 border-4 border-ara-400 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p class="text-gray-400">Loading models...</p>
        </div>
      </div>
    {:else}
      {#each Array.from(grouped.entries()) as [provider, providerModels] (provider)}
        <div class="mb-6">
          <h3 class="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3 px-1">{provider}</h3>
          <div class="grid gap-3">
            {#each providerModels as model (model.id)}
              {@const isCurrent = currentModelId === model.id}
              <button
                onclick={() => handleSelectModel(model.provider, model.id)}
                class="w-full text-left p-4 rounded-xl bg-gray-800/50 border border-gray-700 hover:border-ara-500 hover:bg-gray-800 transition-all group {isCurrent ? 'border-ara-500 bg-ara-600/10' : ''}"
              >
                <div class="flex items-center justify-between">
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <h3 class="font-semibold text-gray-200 group-hover:text-white transition-colors">{model.name}</h3>
                      {#if model.thinkingSupported}
                        <span class="text-[10px] px-1.5 py-0.5 rounded-full bg-purple-600/20 text-purple-400">thinking</span>
                      {/if}
                    </div>
                    <p class="text-sm text-gray-500 mt-0.5">{model.id}</p>
                  </div>
                  {#if isCurrent}
                    <span class="text-xs text-ara-400 font-medium shrink-0 ml-2">&#10003; current</span>
                  {/if}
                </div>
              </button>
            {/each}
          </div>
        </div>
      {/each}
    {/if}
  </div>
</div>
