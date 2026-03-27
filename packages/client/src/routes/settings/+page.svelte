<script lang="ts">
  import Sidebar from '../../components/Layout/Sidebar.svelte';
  
  let isMobile = $state(false);
  
  // Simple theme management
  let theme = $state('dark');
  
  function toggleTheme() {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('theme', theme);
  }
  
  // Load saved theme on mount
  $effect(() => {
    const saved = localStorage.getItem('theme');
    if (saved) {
      theme = saved;
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
  });
  
  $effect(() => {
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
      <h2 class="text-lg font-medium">Settings</h2>
    </header>
    <div class="flex-1 overflow-y-auto p-4">
      <div class="max-w-2xl mx-auto space-y-6">
        <!-- Theme -->
        <div class="bg-white dark:bg-gray-800 rounded-lg border p-6">
          <h3 class="font-medium mb-4">Appearance</h3>
          <div class="flex items-center justify-between">
            <span class="text-gray-700 dark:text-gray-300">Theme</span>
            <button 
              class="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700"
              onclick={toggleTheme}
            >
              {theme === 'dark' ? '🌙 Dark' : '☀️ Light'}
            </button>
          </div>
        </div>
        
        <!-- About -->
        <div class="bg-white dark:bg-gray-800 rounded-lg border p-6">
          <h3 class="font-medium mb-4">About</h3>
          <div class="space-y-2 text-sm">
            <div class="flex justify-between">
              <span class="text-gray-500">Version</span>
              <span>0.1.0</span>
            </div>
            <div class="flex justify-between">
              <span class="text-gray-500">SDK</span>
              <span class="text-xs">@mariozechner/pi-coding-agent</span>
            </div>
            <div class="flex justify-between">
              <span class="text-gray-500">Framework</span>
              <span>SvelteKit + XState</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
