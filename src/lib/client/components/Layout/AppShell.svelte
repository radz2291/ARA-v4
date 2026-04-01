<script lang="ts">
  import { onMount } from 'svelte';
  import { error, clearError, start, stop } from '$lib/client/stores/chatStore';
  import { initializeMachines, cleanupMachines } from '$lib/client/stores/appStore';
  import Sidebar from './Sidebar.svelte';
  import Header from './Header.svelte';
  import type { Snippet } from 'svelte';
  
  interface Props {
    children: Snippet;
  }
  
  let { children }: Props = $props();
  
  let isMobile = $state(false);
  let mobileDrawerOpen = $state(false);
  
  function checkMobile() {
    isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  }
  
  onMount(() => {
    initializeMachines();
    start(); // chatMachine: starts actor + auto-connects
    
    checkMobile();
    window.addEventListener('resize', checkMobile);
    
    return () => {
      stop(); // chatMachine: disconnect + stop actor
      cleanupMachines();
      window.removeEventListener('resize', checkMobile);
    };
  });
</script>

<div class="flex h-screen bg-gray-950 text-gray-100">
  <!-- Sidebar: always visible on desktop, hidden on mobile -->
  {#if !isMobile}
    <Sidebar />
  {/if}
  
  <!-- Main Content -->
  <main class="flex-1 flex flex-col min-w-0 {isMobile ? '' : 'md:ml-64'}">
    <Header 
      onMenuClick={() => mobileDrawerOpen = true}
      {isMobile}
    />
    
    <div class="flex-1 overflow-hidden">
      {@render children()}
    </div>
  </main>
  
  <!-- Mobile Drawer -->
  {#if isMobile && mobileDrawerOpen}
    <!-- Backdrop -->
    <div 
      class="fixed inset-0 bg-black/50 z-40"
      onclick={() => mobileDrawerOpen = false}
      role="presentation"
    ></div>
    <!-- Drawer -->
    <div class="fixed inset-y-0 left-0 z-50 transform transition-transform duration-300">
      <Sidebar onClose={() => mobileDrawerOpen = false} />
    </div>
  {/if}
</div>

<!-- Error Toast -->
{#if $error}
  <div class="fixed bottom-4 right-4 bg-red-900/90 border border-red-700 text-red-100 px-4 py-3 rounded-lg shadow-lg flex items-center gap-3 z-50 max-w-md">
    <svg class="w-5 h-5 text-red-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
    <span class="text-sm">{$error}</span>
    <button 
      onclick={() => clearError()}
      class="text-red-400 hover:text-red-300 shrink-0"
      aria-label="Dismiss"
    >
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>
  </div>
{/if}
