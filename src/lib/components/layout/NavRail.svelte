<script lang="ts">
  import { Plus } from "lucide-svelte";
  import CategoryDialog from "$lib/components/dialogs/CategoryDialog.svelte";
  import NavRailNode from "$lib/components/layout/NavRailNode.svelte";
  import { appState } from "$lib/store/appState.svelte";
  import { getRootCategories } from "$lib/utils/categoryUtils";

  let creating = $state(false);
  const rootCategories = $derived(
    appState.appData ? getRootCategories(appState.appData) : [],
  );
</script>

<nav class="flex-1 overflow-x-hidden overflow-y-auto px-2 pb-4">
  <div class="space-y-1">
    <button type="button" class="btn-ghost w-full justify-start text-brand-700"
      onclick={() => (creating = true)}>
      <Plus size={17} />
      Nueva categoría
    </button>
    {#each rootCategories as category (category.id)}
      <NavRailNode {category} depth={0} />
    {/each}
  </div>
</nav>

<CategoryDialog open={creating} onclose={() => (creating = false)} />
