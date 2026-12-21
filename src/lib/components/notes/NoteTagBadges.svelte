<script lang="ts">
  import { Tag } from "lucide-svelte";
  let { tags }: { tags: string[] } = $props();
</script>

{#if tags?.length}
  <span class="mt-2 flex flex-wrap gap-1" aria-label="Etiquetas de la nota">
    {#each tags as tag (tag)}
      <span class="inline-flex max-w-full items-center gap-1 rounded-full border border-current/25 bg-white/75 px-2 py-0.5 text-[11px] font-semibold leading-4 text-slate-800" title={tag}>
        <Tag size={12} class="shrink-0"/><span class="truncate">{tag}</span>
      </span>
    {/each}
  </span>
{/if}
