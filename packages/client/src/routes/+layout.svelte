<script lang="ts">
  import '../app.css';
  import { onMount } from 'svelte';
  import { connection, connect } from '$lib/stores/websocketStore';
  import MobileDrawer from './components/Layout/MobileDrawer.svelte';
  
  let { children } = $props();
  
  let drawerOpen = $state(false);
  let isMobile = $state(false);
  
  onMount(() => {
    if (!$connection.connected && !$connection.connecting) {
      connect();
    }
    
    // Check for mobile
    const checkMobile = () => {
      isMobile = window.innerWidth < 1024;
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  });
  
  function toggleDrawer() {
    drawerOpen = !drawerOpen;
  }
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
  
  <!-- Mobile Header with Hamburger -->
  {#if isMobile}
    <header class="h-14 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex items-center px-4 sticky top-0 z-30">
      <button class="p-2 -ml-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg" onclick={toggleDrawer}>
        <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>
      <span class="ml-3 font-semibold">ARA</span>
    </header>
  {/if}
  
  <main class="flex-1 flex">
    <MobileDrawer open={drawerOpen} onClose={() => drawerOpen = false} />
    {@render children()}
  </main>
</div>
