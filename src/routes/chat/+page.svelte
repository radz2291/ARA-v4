<script lang="ts">
  import ChatPage from '$lib/client/components/Chat/ChatPage.svelte';
  import { wsStore, activeConversationId } from '$lib/client/stores/websocketStore';
  import { onMount } from 'svelte';
  
  // Auto-create conversation if none exists
  onMount(() => {
    // Small delay to let WebSocket connect
    setTimeout(() => {
      if (!$activeConversationId) {
        wsStore.createConversation();
      }
    }, 500);
  });
</script>

<ChatPage />
