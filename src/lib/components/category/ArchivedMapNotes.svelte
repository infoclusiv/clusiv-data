<script lang="ts">
  import { Archive, ArchiveRestore, FileText, Search, X } from "lucide-svelte";
  import Modal from "$lib/components/ui/Modal.svelte";
  import ConceptNotePreview from "$lib/components/category/ConceptNotePreview.svelte";
  import type { Item } from "$lib/store/types";
  import type { MapArchiveEntry } from "$lib/utils/conceptMapArchive";
  import { mapArchiveMotion } from "$lib/utils/mapArchiveMotion";

  let { title, entries, saving, onclose, onrestore, onopen }: {
    title: string;
    entries: (MapArchiveEntry & { note: Item | undefined; title: string })[];
    saving: boolean;
    onclose: () => void;
    onrestore: (keys: string[]) => void;
    onopen: (entry: MapArchiveEntry) => void;
  } = $props();
  let search = $state("");
  const filtered = $derived(entries.filter(entry =>
    (entry.title + " " + (entry.note?.comment ?? "")).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())));
</script>

<Modal open title="Notas archivadas" {onclose} widthClass="max-w-2xl">
  <div in:mapArchiveMotion={{ x: 0, y: 12 }}>
    <div class="mb-5 flex items-start gap-3">
      <span class="rounded-2xl border border-orange-200 bg-orange-50 p-3 text-amber-800"><Archive size={24}/></span>
      <div class="min-w-0 flex-1">
        <p class="truncate font-semibold text-slate-800">{title}</p>
        <p class="mt-1 text-sm leading-relaxed text-slate-500">Las notas conservan su contenido y sus conexiones. Al restaurar una rama, volverá a su lugar en el mapa.</p>
      </div>
      <button class="rounded-xl p-2 text-slate-400 hover:bg-slate-100" aria-label="Cerrar notas archivadas" onclick={onclose}><X size={20}/></button>
    </div>
    {#if entries.length}
      <label class="mb-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-400">
        <Search size={17}/><input bind:value={search} aria-label="Buscar notas archivadas" placeholder="Buscar en archivadas…" class="min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none"/>
      </label>
      <div class="max-h-[45vh] space-y-3 overflow-y-auto p-1" aria-busy={saving}>
        {#each filtered as entry (entry.key)}
          <div class="rounded-2xl border border-orange-100 bg-gradient-to-br from-orange-50/60 to-white p-4" transition:mapArchiveMotion={{ x: 0, y: 14 }}>
            <div class="flex items-start gap-3">
              <FileText size={18} class="mt-0.5 shrink-0 text-amber-700"/>
              <div class="min-w-0 flex-1">
                <button class="break-words text-left text-sm font-semibold text-slate-800 hover:text-amber-800 disabled:cursor-default" disabled={!entry.note} onclick={() => onopen(entry)}>{entry.title}</button>
                {#if entry.note?.comment?.trim()}<ConceptNotePreview text={entry.note.comment} lines={2} class="mt-1 text-xs leading-relaxed text-slate-500"/>{/if}
                {#if entry.descendantCount}<p class="mt-2 text-xs text-amber-800">Incluye {entry.descendantCount} {entry.descendantCount === 1 ? "nota descendiente" : "notas descendientes"}</p>{/if}
              </div>
              <button class="flex shrink-0 items-center gap-1.5 rounded-xl border border-orange-200 bg-white px-3 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-orange-100 disabled:opacity-50"
                disabled={saving} aria-label={"Restaurar " + entry.title} onclick={() => onrestore([entry.key])}><ArchiveRestore size={15}/>Restaurar</button>
            </div>
          </div>
        {:else}
          <p class="py-8 text-center text-sm text-slate-500">No hay notas que coincidan con la búsqueda.</p>
        {/each}
      </div>
    {:else}
      <div class="rounded-2xl border border-dashed border-orange-200 bg-orange-50/40 px-6 py-10 text-center" role="status">
        <ArchiveRestore size={30} class="mx-auto mb-3 text-amber-600"/>
        <p class="font-semibold text-slate-700">Todas las notas están de vuelta</p>
        <p class="mt-1 text-sm text-slate-500">Ya puedes verlas en el mapa principal.</p>
      </div>
    {/if}
  </div>
  {#snippet actions()}
    <button class="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100" onclick={onclose}>Cerrar</button>
    {#if entries.length}
      <button class="flex items-center gap-2 rounded-xl bg-amber-800 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-900 disabled:opacity-50" disabled={saving}
        onclick={() => onrestore(entries.map(entry => entry.key))}><ArchiveRestore size={17}/>{saving ? "Restaurando…" : `Restaurar todas (${entries.length})`}</button>
    {/if}
  {/snippet}
</Modal>
