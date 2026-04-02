<script lang="ts">
  import { marked } from 'marked';
  import DOMPurify from 'dompurify';
  
  interface Props {
    content: string;
  }
  
  let { content }: Props = $props();
  let container: HTMLDivElement;
  
  // Configure marked
  marked.setOptions({
    breaks: true,
    gfm: true,
  });
  
  $effect(() => {
    if (container && content) {
      const raw = marked.parse(content) as string;
      container.innerHTML = DOMPurify.sanitize(raw);
    }
  });
</script>

<div bind:this={container} class="markdown-content text-sm text-gray-200 leading-relaxed">
  {#if !content}
    <span class="text-gray-500">...</span>
  {/if}
</div>

<style>
  .markdown-content :global(code) {
    background: #1f2937;
    padding: 0.75rem 1rem;
    border-radius: 0.375rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.75rem;
    overflow-x: auto;
    white-space: pre-wrap;
  }
  
  .markdown-content :global(pre) {
    background: transparent;
    padding: 0;
  }
  
  .markdown-content :global(ul),
  .markdown-content :global(ol) {
    padding-left: 1.5rem;
    margin-bottom: 0.5rem;
  }
  
  .markdown-content :global(li) {
    margin-bottom: 0.25rem;
  }
  
  .markdown-content :global(th) {
    background: #1f2937;
    font-weight: 600;
  }
</style>
