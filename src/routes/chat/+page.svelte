<script lang="ts">
  import ChatPage from '$lib/client/components/Chat/ChatPage.svelte';
  import { activeConversationId, createConversation, chatSnapshot } from '$lib/client/stores/chatStore';
  import { onMount } from 'svelte';
  
  // Auto-create conversation if none exists
  onMount(() => {
    // Small delay to let WebSocket connect
    setTimeout(() => {
      if (!$activeConversationId) {
        createConversation();
      }
    }, 500);
  });
</script>

<ChatPage />
