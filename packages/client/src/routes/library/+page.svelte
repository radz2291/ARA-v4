<script lang="ts">
  import { onMount } from 'svelte';
  import { appState, listLibrary } from '$lib/stores/websocketStore';
  import Sidebar from '../../components/Layout/Sidebar.svelte';
  
  let isMobile = $state(false);
  
  onMount(() => {
    listLibrary();
    const checkMobile = () => { isMobile = window.innerWidth < 1024; };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  });
</script>

<div class="flex h-screen">
  {#if !isMobile}
    <Sidebar />
  {/if}
  <div class="flex-1 flex flex-col">
    <header class="h-14 border-b dark:border-gray-700 bg-white dark:bg-gray-800 flex items-center px-4">
      <h2 class="text-lg font-medium">Library</h2>
    </header>
    <div class="flex-1 overflow-y-auto p-4">
      <div class="max-w-4xl mx-auto space-y-8">
        <section>
          <h3 class="text-sm font-semibold text-gray-500 uppercase mb-3">Skills</h3>
          {#if $appState.skills.length === 0}
            <p class="text-gray-500 text-sm">No skills found</p>
          {:else}
            <div class="grid gap-3">
              {#each $appState.skills as s (s.name)}
                <div class="p-4 bg-white dark:bg-gray-800 rounded-lg border">
                  <h4 class="font-medium">{s.name}</h4>
                  <p class="text-sm text-gray-500">{s.description}</p>
                </div>
              {/each}
            </div>
          {/if}
        </section>
        
        <section>
          <h3 class="text-sm font-semibold text-gray-500 uppercase mb-3">Prompts</h3>
          {#if $appState.prompts.length === 0}
            <p class="text-gray-500 text-sm">No prompts found</p>
          {:else}
            <div class="grid gap-3">
              {#each $appState.prompts as p (p.name)}
                <div class="p-4 bg-white dark:bg-gray-800 rounded-lg border">
                  <h4 class="font-medium">{p.name}</h4>
                  <p class="text-sm text-gray-500">{p.description}</p>
                </div>
              {/each}
            </div>
          {/if}
        </section>
      </div>
    </div>
  </div>
</div>
