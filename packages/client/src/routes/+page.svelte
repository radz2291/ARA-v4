<script lang="ts">
  import { goto } from '$app/navigation';
  import { connection } from '$lib/stores/websocketStore';
  
  $effect(() => {
    if ($connection.connected) {
      goto('/chat');
    }
  });
</script>

<div class="min-h-screen flex items-center justify-center">
  <div class="text-center">
    <div class="animate-spin w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full mx-auto mb-4"></div>
    <p class="text-gray-600 dark:text-gray-400">Loading...</p>
  </div>
</div>
