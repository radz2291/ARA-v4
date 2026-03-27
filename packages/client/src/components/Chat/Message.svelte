<script lang="ts">
  import type { AgentMessage } from '../../../shared/types/events';
  
  interface Props {
    message: AgentMessage;
  }
  
  let { message }: Props = $props();
</script>

<div class="flex gap-3 {message.role === 'user' ? 'flex-row-reverse' : ''}">
  <div class="w-8 h-8 rounded-full {message.role === 'user' ? 'bg-blue-500' : 'bg-gray-600'} flex items-center justify-center flex-shrink-0">
    <span class="text-white text-sm">{message.role === 'user' ? 'U' : 'A'}</span>
  </div>
  <div class="flex-1 max-w-[80%]">
    <div class="rounded-lg px-4 py-3 {message.role === 'user' 
      ? 'bg-blue-500 text-white' 
      : 'bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700'}">
      <p class="whitespace-pre-wrap">{message.content}</p>
    </div>
  </div>
</div>
