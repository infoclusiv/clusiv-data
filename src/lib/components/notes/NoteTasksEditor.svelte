<script lang="ts">
  import { Check, Pencil, Plus, SquareCheck, Trash2, X } from "lucide-svelte";
  import NoteTaskProgress from "$lib/components/notes/NoteTaskProgress.svelte";
  import type { NoteTask } from "$lib/store/types";

  interface Props {
    tasks: NoteTask[];
    disabled?: boolean;
  }
  let { tasks = $bindable(), disabled = false }: Props = $props();
  const helpId = $props.id();
  let newTitle = $state("");
  let editingId = $state<string | null>(null);
  let editedTitle = $state("");
  let editInput = $state<HTMLTextAreaElement>();
  const completed = $derived(tasks.filter(task => task.done).length);

  $effect(() => editInput?.focus());

  function addTask(): void {
    const title = newTitle.trim();
    if (!title || disabled) return;
    tasks = [...tasks, { id: crypto.randomUUID(), title, done: false }];
    newTitle = "";
  }

  function editTask(task: NoteTask): void {
    editedTitle = task.title;
    editingId = task.id;
  }

  function confirmEdit(): void {
    const title = editedTitle.trim();
    if (!title || disabled) return;
    tasks = tasks.map(task => task.id === editingId ? { ...task, title } : task);
    editingId = null;
  }
</script>

<section aria-label="Tareas de la nota" class="flex min-w-0 flex-1 flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
  <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
    <h3 class="flex items-center gap-2 font-semibold text-slate-800">
      <SquareCheck size={18} class="text-brand-700"/> Tareas <span class="text-xs font-normal text-slate-500">({tasks.length})</span>
    </h3>
    {#if tasks.length}
      <div class="flex items-center gap-2 text-xs text-slate-500" aria-live="polite">
        <span>{completed} de {tasks.length} completadas</span>
        <div class="flex w-20 items-center"><NoteTaskProgress {completed} total={tasks.length}/></div>
        <span>{Math.round(completed / tasks.length * 100)}%</span>
      </div>
    {/if}
  </div>

  {#if tasks.length}
    <ul class="divide-y divide-slate-200/80 overflow-hidden rounded-xl border border-slate-200/70 bg-white">
      {#each tasks as task (task.id)}
        <li class="flex items-start gap-2 px-3 py-3" class:bg-brand-50={task.done}>
          {#if editingId === task.id}
            <textarea bind:this={editInput} bind:value={editedTitle} {disabled} aria-label="Editar texto de la tarea"
              aria-describedby={helpId + "-edit"} rows="4"
              class="task-textarea input-base min-h-[112px] min-w-0 flex-1 resize-y !px-3 !py-2 text-sm leading-6"
              onkeydown={(event) => {
                if (event.isComposing) return;
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); confirmEdit(); }
                if (event.key === "Escape") { event.stopPropagation(); editingId = null; }
              }}></textarea>
            <button type="button" class="shrink-0 rounded-md p-1 text-brand-700 hover:bg-brand-100 disabled:opacity-40"
              aria-label="Guardar tarea" disabled={disabled || !editedTitle.trim()} onclick={confirmEdit}><Check size={16}/></button>
            <button type="button" class="shrink-0 rounded-md p-1 text-slate-500 hover:bg-slate-100" aria-label="Cancelar edición de tarea"
              onclick={() => editingId = null}><X size={16}/></button>
          {:else}
            <label class="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-sm leading-6 text-slate-800">
              <input type="checkbox" class="mt-1 h-4 w-4 shrink-0 accent-brand-700" checked={task.done} {disabled}
                onchange={(event) => {
                  const { checked } = event.currentTarget;
                  tasks = tasks.map(entry => entry.id === task.id ? { ...entry, done: checked } : entry);
                }}/>
              <span class="min-w-0 whitespace-pre-wrap break-words" class:line-through={task.done} class:text-slate-500={task.done}>{task.title}</span>
            </label>
            <button type="button" class="shrink-0 rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-brand-700"
              aria-label={"Editar tarea " + task.title} {disabled} onclick={() => editTask(task)}><Pencil size={15}/></button>
            <button type="button" class="shrink-0 rounded-md p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
              aria-label={"Eliminar tarea " + task.title} {disabled}
              onclick={() => tasks = tasks.filter(entry => entry.id !== task.id)}><Trash2 size={15}/></button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if editingId}
    <p id={helpId + "-edit"} class="text-xs text-slate-500">Enter: salto de línea · Ctrl+Enter (⌘+Enter en Mac): guardar tarea · Esc: cancelar edición</p>
  {/if}

  <div class="mt-auto flex flex-wrap items-end gap-2">
    <label class="relative min-w-0 flex-1">
      <Plus size={16} class="pointer-events-none absolute left-3 top-3.5 text-brand-700"/>
      <textarea aria-label="Añadir tarea" aria-describedby={helpId + "-add"} placeholder="Describe la tarea..." bind:value={newTitle} {disabled} rows="4"
        class="task-textarea input-base min-h-[112px] w-full resize-y !border-brand-200 !pl-9 text-sm leading-6"
        onkeydown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) { event.preventDefault(); addTask(); }
        }}></textarea>
    </label>
    <button type="button" class="btn-ghost !bg-brand-100 !text-brand-800" disabled={disabled || !newTitle.trim()}
      onclick={addTask}>Añadir</button>
  </div>
  <p id={helpId + "-add"} class="text-xs text-slate-500">Enter: salto de línea · Ctrl+Enter (⌘+Enter en Mac): añadir tarea</p>
</section>

<style>
  .task-textarea {
    field-sizing: content;
    max-height: 24rem;
    overflow-wrap: anywhere;
  }
</style>
