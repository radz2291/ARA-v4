<script lang="ts">
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  
  onMount(() => {
    goto('/chat');
  });
</script>

<div class="flex items-center justify-center h-full">
  <div class="text-center">
    <div class="w-12 h-12 border-4 border-ara-400 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
    <p class="text-gray-400">Loading ARA...</p>
  </div>
</div>
