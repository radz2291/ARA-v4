<script lang="ts">
  import ChatPage from '$lib/client/components/Chat/ChatPage.svelte';
  import { activeConversationId, connected, createConversation } from '$lib/client/stores/chatStore';

  // Auto-create conversation once connected when none exists
  let created = $state(false);
  $effect(() => {
    if ($connected && !$activeConversationId && !created) {
      created = true;
      createConversation();
    }
  });
</script>

<ChatPage />
