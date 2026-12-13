<script lang="ts">
  interface Props {
    completed: number;
    total: number;
  }
  let { completed, total }: Props = $props();
</script>

<progress class="h-2 w-full overflow-hidden rounded-full bg-slate-200" value={completed} max={total}
  aria-label="Tareas completadas">{completed} de {total}</progress>

<style>
  progress::-webkit-progress-bar { background: #e2e8f0; }
  progress::-webkit-progress-value { background: #17695b; border-radius: 9999px; }
  progress::-moz-progress-bar { background: #17695b; border-radius: 9999px; }
</style>
