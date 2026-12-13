<script lang="ts">
  import { Check, Plus, Search, Tag, Trash2, X } from "lucide-svelte";
  import type { Item } from "$lib/store/types";
  import { normalizeNoteTags, noteMatchesTags, type NoteTagChanges } from "$lib/utils/noteTags";
  import { showSnackbar } from "$lib/store/snackbar.svelte";

  interface Props {
    tags: string[];
    notes: Item[];
    selected: string[];
    saving: boolean;
    mode: "filter" | "assign";
    selectionNotes: Item[];
    onmodechange: (mode: "filter" | "assign") => void;
    onassign: (changes: NoteTagChanges) => Promise<void>;
    onchange: (tags: string[]) => void;
    oncreate: (name: string) => Promise<void>;
    ondelete: (name: string) => Promise<void>;
    onclose: () => void;
  }
  let { tags, notes, selected, saving, mode, selectionNotes, onmodechange, onassign, onchange, oncreate, ondelete, onclose }: Props = $props();
  let query = $state("");
  let creating = $state(false);
  let name = $state("");
  let deleting = $state<string | null>(null);
  let nameInput = $state<HTMLInputElement>();
  let additions = $state<string[]>([]);
  let removals = $state<string[]>([]);
  const hasChanges = $derived(additions.length > 0 || removals.length > 0);
  const matches = $derived(tags.filter(tag => tag.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  const normalizedName = $derived(normalizeNoteTags([name])[0] ?? "");
  const duplicate = $derived(tags.some(tag => tag.toLocaleLowerCase() === normalizedName.toLocaleLowerCase()));
  const matchingCount = $derived(notes.filter(note => noteMatchesTags(note, selected)).length);

  function assignmentCount(tag: string): number {
    if (additions.includes(tag)) return selectionNotes.length;
    if (removals.includes(tag)) return 0;
    return selectionNotes.filter(note => noteMatchesTags(note, [tag])).length;
  }

  function stageAssignment(tag: string, checked: boolean): void {
    const originalCount = selectionNotes.filter(note => noteMatchesTags(note, [tag])).length;
    additions = additions.filter(value => value !== tag);
    removals = removals.filter(value => value !== tag);
    if (checked && originalCount !== selectionNotes.length) additions = [...additions, tag];
    if (!checked && originalCount > 0) removals = [...removals, tag];
  }

  async function applyAssignments(): Promise<void> {
    if (saving || !selectionNotes.length || !hasChanges) return;
    try {
      await onassign({ add: [...additions], remove: [...removals] });
      additions = [];
      removals = [];
    } catch (error) {
      showSnackbar(error instanceof Error ? error.message : "No se pudieron actualizar las etiquetas.", "error");
    }
  }

  function toggle(tag: string): void {
    onchange(selected.includes(tag) ? selected.filter(value => value !== tag) : [...selected, tag]);
  }

  async function create(): Promise<void> {
    if (!normalizedName || duplicate || saving) return;
    try {
      const tag = normalizedName;
      await oncreate(tag);
      if (mode === "assign" && selectionNotes.length) stageAssignment(tag, true);
      name = "";
      creating = false;
      query = "";
    } catch (error) {
      showSnackbar(error instanceof Error ? error.message : "No se pudo crear la etiqueta.", "error");
    }
  }

  async function remove(): Promise<void> {
    if (!deleting || saving) return;
    try {
      await ondelete(deleting);
      additions = additions.filter(tag => tag !== deleting);
      removals = removals.filter(tag => tag !== deleting);
      deleting = null;
    } catch (error) {
      showSnackbar(error instanceof Error ? error.message : "No se pudo eliminar la etiqueta.", "error");
    }
  }
</script>

<aside id="map-tags-panel" data-map-tag-controls aria-label="Etiquetas"
  class="absolute right-[4.5rem] top-4 z-30 flex max-h-[calc(100%_-_2rem)] w-[min(23rem,calc(100%_-_5.5rem))] flex-col rounded-2xl border border-slate-200 bg-white/95 shadow-xl backdrop-blur-xl">
  <header class="flex items-start gap-3 px-4 pb-3 pt-4">
    <Tag size={23} class="mt-0.5 shrink-0 text-brand-700"/>
    <div class="min-w-0 flex-1">
      <h2 class="font-bold text-slate-900">Etiquetas</h2>
      <p class="mt-0.5 text-xs text-slate-500">{mode === "assign" ? "Asigna o quita etiquetas a las notas seleccionadas" : "Filtra y resalta notas por etiquetas personalizadas"}</p>
    </div>
    <button class="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Cerrar panel de etiquetas" onclick={onclose}><X size={17}/></button>
  </header>
  <div class="mx-4 mb-3 flex shrink-0 gap-1 rounded-xl bg-slate-100 p-1">
    <button type="button" class="flex-1 rounded-lg px-2 py-2 text-xs font-semibold text-slate-600 hover:bg-white/60" class:bg-white={mode === "filter"}
      aria-pressed={mode === "filter"} disabled={saving} onclick={() => onmodechange("filter")}>Resaltar mapa</button>
    <button type="button" class="flex-1 rounded-lg px-2 py-2 text-xs font-semibold text-brand-700 hover:bg-white/60 disabled:opacity-40" class:bg-white={mode === "assign"}
      aria-pressed={mode === "assign"} disabled={saving || !selectionNotes.length} onclick={() => onmodechange("assign")}>Etiquetar selección ({selectionNotes.length})</button>
  </div>
  {#if mode === "assign"}
    <p class="mx-4 mb-3 rounded-xl bg-brand-50 px-3 py-2 text-xs text-brand-800">
      {selectionNotes.length === 1 ? "1 nota seleccionada" : `${selectionNotes.length} notas seleccionadas`}. Marca para añadir y desmarca para quitar.
      El estado parcial indica que solo algunas notas tienen la etiqueta.
    </p>
  {/if}
  <label class="mx-4 flex items-center gap-2 rounded-full border border-slate-200 px-3 py-2 text-slate-400">
    <Search size={16}/><input class="min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none" placeholder="Buscar etiqueta..." aria-label="Buscar etiqueta en el mapa" bind:value={query}/>
  </label>
  <div class="mx-3 mt-2 min-h-0 space-y-0.5 overflow-y-auto overscroll-contain pb-2">
    {#each matches as tag (tag)}
      {@const assigned = assignmentCount(tag)}
      <div class="group flex items-center rounded-lg pr-1 hover:bg-slate-50" class:bg-brand-50={mode === "filter" ? selected.includes(tag) : assigned > 0}>
        <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-2 py-2 text-sm">
          <input type="checkbox" class="h-4 w-4 shrink-0 accent-brand-800"
            checked={mode === "filter" ? selected.includes(tag) : assigned > 0 && assigned === selectionNotes.length}
            indeterminate={mode === "assign" && assigned > 0 && assigned < selectionNotes.length}
            disabled={mode === "assign" && (saving || !selectionNotes.length)}
            onchange={(event) => mode === "filter" ? toggle(tag) : stageAssignment(tag, event.currentTarget.checked)}/>
          <span class="min-w-0 flex-1 truncate font-medium text-slate-900" title={tag}>{tag}</span>
          <span class="min-w-6 rounded-full border border-slate-200 bg-slate-50 px-1.5 text-center text-xs text-slate-500" aria-label={mode === "assign" ? "Notas seleccionadas con esta etiqueta" : "Notas en este mapa"}>{mode === "assign" ? `${assigned}/${selectionNotes.length}` : notes.filter(note => noteMatchesTags(note, [tag])).length}</span>
        </label>
        <button class="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100" disabled={saving}
          title={"Eliminar etiqueta " + tag} aria-label={"Eliminar etiqueta " + tag} onclick={() => deleting = tag}><Trash2 size={14}/></button>
      </div>
    {:else}
      <p class="px-2 py-5 text-center text-sm text-slate-500">{tags.length ? "No hay etiquetas coincidentes." : "Crea tu primera etiqueta y asígnala a las notas seleccionadas en el mapa."}</p>
    {/each}
  </div>
  {#if mode === "filter" && selected.length}
    <p class="mx-4 mb-2 text-xs text-brand-700" role="status">{matchingCount} de {notes.length} notas resaltadas · Coincide con cualquiera</p>
  {/if}
  {#if mode === "assign"}
    <div class="mx-4 mb-3 shrink-0 space-y-2">
      <button type="button" class="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-700 px-3 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-40"
        disabled={saving || !selectionNotes.length || !hasChanges} onclick={() => void applyAssignments()}>
        <Check size={16}/>{saving ? "Guardando..." : `Aplicar a ${selectionNotes.length} ${selectionNotes.length === 1 ? "nota" : "notas"}`}
      </button>
      {#if hasChanges}<p class="text-xs text-slate-500">Pulsa Aplicar para guardar los cambios de etiquetas.</p>{/if}
    </div>
  {/if}
  {#if creating}
    <form class="mx-4 mb-3 space-y-2" onsubmit={(event) => { event.preventDefault(); void create(); }}>
      <input bind:this={nameInput} class="input-base w-full !text-sm" aria-label="Nombre de nueva etiqueta" placeholder="Nombre de la etiqueta" maxlength="48" bind:value={name} disabled={saving}/>
      {#if duplicate}<p class="text-xs text-amber-700">Esta etiqueta ya existe.</p>{/if}
      <div class="flex justify-end gap-2">
        <button type="button" class="rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-100" disabled={saving} onclick={() => creating = false}>Cancelar</button>
        <button type="submit" class="rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40" disabled={saving || !normalizedName || duplicate}>{saving ? "Guardando..." : "Crear etiqueta"}</button>
      </div>
    </form>
  {/if}
  {#if deleting}
    <div class="mx-4 mb-3 rounded-xl border border-rose-100 bg-rose-50 p-3 text-xs text-rose-800">
      <p>¿Eliminar «{deleting}»? Se quitará de todas las notas de la aplicación.</p>
      <div class="mt-2 flex justify-end gap-2">
        <button class="rounded-lg px-2 py-1.5 hover:bg-rose-100" disabled={saving} onclick={() => deleting = null}>Cancelar</button>
        <button class="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white disabled:opacity-40" disabled={saving}
          onclick={() => void remove()}>Eliminar etiqueta</button>
      </div>
    </div>
  {/if}
  <footer class="mx-4 flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 py-2">
    <button class="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium text-brand-700 hover:bg-brand-50" disabled={saving}
      onclick={() => { creating = true; queueMicrotask(() => nameInput?.focus()); }}><Plus size={16}/> Nueva etiqueta</button>
    {#if mode === "filter"}
      <button class="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-xs text-slate-500 hover:bg-slate-100 disabled:opacity-40" disabled={!selected.length} onclick={() => onchange([])}><X size={15}/> Limpiar filtro</button>
    {:else}
      <button class="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-xs text-slate-500 hover:bg-slate-100 disabled:opacity-40" disabled={saving || !hasChanges} onclick={() => { additions = []; removals = []; }}><X size={15}/> Descartar cambios</button>
    {/if}
  </footer>
</aside>
