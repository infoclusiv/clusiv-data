<script lang="ts">
  import Select from "$lib/components/ui/Select.svelte";
  import { appState } from "$lib/store/appState.svelte";
  import { getCategoryOptions } from "$lib/utils/categoryUtils";

  let { value = $bindable(), disabled = false }: { value: string; disabled?: boolean } = $props();
  const options = $derived(appState.appData
    ? getCategoryOptions(appState.appData).map(([value, label]) => ({ value, label }))
    : []);
</script>

<Select label="Categoría" bind:value {options} {disabled} />
