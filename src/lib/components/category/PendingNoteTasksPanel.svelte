<script lang="ts">
  import { ArrowRight, ClipboardCheck, ClipboardList, FileText, Folder, X } from "lucide-svelte";
  import NoteTaskProgress from "$lib/components/notes/NoteTaskProgress.svelte";
  import type { PendingMapNote } from "$lib/utils/conceptMapPendingNotes";
  import { getItemDisplayTitle } from "$lib/utils/categoryUtils";

  interface Props {
    notes: PendingMapNote[];
    completedNotes: PendingMapNote[];
    saving: boolean;
    onclose: () => void;
    onopen: (entry: PendingMapNote) => void;
    ontoggle: (noteId: string, taskId: string, done: boolean) => void;
  }
  let { notes, completedNotes, saving, onclose, onopen, ontoggle }: Props = $props();
  let expanded = $state(new Set<string>());
  let showCompleted = $state(false);
  const visibleNotes = $derived(showCompleted ? completedNotes : notes);
  const completedCount = $derived(completedNotes.reduce((total, entry) => total + entry.completed.length, 0));
  const previewLimit = 3;
</script>

<aside id="map-pending-tasks" aria-label={showCompleted ? "Tareas completadas" : "Tareas pendientes"} data-map-task-controls
  class="absolute inset-y-0 right-0 z-30 flex w-full max-w-[26rem] flex-col border-l border-slate-200 bg-white shadow-soft sm:static sm:w-[min(46%,26rem)] sm:shrink-0">
  <header class="flex items-start gap-3 border-b border-slate-200 px-4 py-4 sm:px-5">
    <ClipboardList size={22} class="mt-0.5 shrink-0 text-brand-700"/>
    <div class="min-w-0 flex-1">
      <h2 class="font-bold text-slate-900">{showCompleted ? "Tareas completadas" : "Tareas pendientes"}</h2>
      <p class="mt-0.5 text-sm text-slate-500" aria-live="polite">{showCompleted ? "Notas con tareas completadas" : "Notas con tareas por completar"} ({visibleNotes.length})</p>
    </div>
    <button type="button" class="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
      aria-label="Cerrar panel de tareas" onclick={onclose}><X size={19}/></button>
  </header>

  {#key showCompleted}
  <div id="map-task-list" class="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-slate-50/65 p-3 sm:p-4">
    {#each visibleNotes as entry (entry.note.id)}
      {@const title = getItemDisplayTitle(entry.note)}
      {@const completed = entry.completed.length}
      {@const tasks = showCompleted ? entry.completed : entry.pending}
      {@const isExpanded = expanded.has(entry.note.id)}
      <article class="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
        <div class="flex items-start gap-2.5">
          <div class="rounded-lg bg-brand-50 p-2 text-brand-700"><FileText size={16}/></div>
          <div class="min-w-0 flex-1">
            <h3 class="break-words text-sm font-bold leading-snug text-slate-900">{title}</h3>
            <p class="mt-1 flex items-center gap-1.5 text-xs text-slate-500"><Folder size={13} class="shrink-0"/><span class="truncate" title={entry.context}>{entry.context}</span></p>
          </div>
          <button type="button" class="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50"
            aria-label={"Ver nota " + title} onclick={() => onopen(entry)}>Ver nota <ArrowRight size={13}/></button>
        </div>
        <div class="mt-2 grid gap-1">
          <p class="text-right text-xs text-slate-500">{completed}/{entry.note.note_tasks.length} completadas</p>
          <NoteTaskProgress {completed} total={entry.note.note_tasks.length}/>
        </div>
        <ul class="mt-2 space-y-1">
          {#each (isExpanded ? tasks : tasks.slice(0, previewLimit)) as task (task.id)}
            <li class="flex items-start gap-2 px-1 py-0.5 text-sm leading-snug text-slate-700">
              <input type="checkbox" class="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-brand-700 disabled:cursor-wait" checked={task.done} disabled={saving}
                aria-label={(task.done ? "Marcar como pendiente: " : "Completar tarea: ") + task.title}
                onchange={(event) => ontoggle(entry.note.id, task.id, event.currentTarget.checked)}/>
              <button type="button" class="min-w-0 flex-1 rounded-md text-left hover:bg-brand-50 hover:text-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700"
                aria-label={"Abrir nota " + title + ": " + task.title} onclick={() => onopen(entry)}>
                <span class="whitespace-pre-wrap break-words" class:line-through={task.done} class:text-slate-500={task.done}>{task.title}</span>
              </button>
            </li>
          {/each}
        </ul>
        {#if tasks.length > previewLimit}
          <button type="button" class="mt-1 rounded-md px-1 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50"
            aria-expanded={isExpanded} onclick={() => {
              const next = new Set(expanded);
              if (isExpanded) next.delete(entry.note.id);
              else next.add(entry.note.id);
              expanded = next;
            }}>{isExpanded ? "Ver menos" : `+ ${tasks.length - previewLimit} más`}</button>
        {/if}
      </article>
    {:else}
      <p class="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-600">{showCompleted ? "No hay tareas completadas en este mapa." : "No hay notas con tareas pendientes en este mapa."}</p>
    {/each}
  </div>
  {/key}
  <footer class="shrink-0 border-t border-slate-200 px-4 py-3 sm:px-5">
    <button type="button" class="inline-flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700"
      aria-controls="map-task-list" aria-pressed={showCompleted}
      onclick={() => { showCompleted = !showCompleted; expanded = new Set(); }}>
      {#if showCompleted}<ClipboardList size={16}/>{:else}<ClipboardCheck size={16}/>{/if}
      {showCompleted ? "Ver tareas pendientes" : "Ver tareas completadas"}
      {#if !showCompleted}<span class="text-xs text-slate-500">({completedCount})</span>{/if}
    </button>
  </footer>
</aside>
