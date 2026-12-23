<script lang="ts">
  import { onDestroy } from "svelte";
  import { Bug, Download, FolderArchive, Settings } from "lucide-svelte";

  import NavRail from "$lib/components/layout/NavRail.svelte";
  import Modal from "$lib/components/ui/Modal.svelte";
  import {
    DEFAULT_SIDEBAR_WIDTH,
    HOME_PAGES,
    MAX_SIDEBAR_WIDTH,
    MIN_SIDEBAR_WIDTH,
    appState,
    categoryHomeDestination,
    createBackup,
    getHomeDestination,
    setHomeDestination,
    setSidebarWidth,
    showBackups,
    showHome,
    showLogs,
  } from "$lib/store/appState.svelte";
  import { showSnackbar } from "$lib/store/snackbar.svelte";
  import { getCategoryOptions, visibleInNavigation } from "$lib/utils/categoryUtils";

  let stopResize: (() => void) | null = null;
  let settingsOpen = $state(false);
  let settingsButton = $state<HTMLButtonElement>();
  let homeDestination = $state("");
  let settingsError = $state("");
  const categoryOptions = $derived.by(() => {
    const data = appState.appData;
    return data ? getCategoryOptions(data).filter(([id]) => visibleInNavigation(data, id)) : [];
  });

  function openSettings(): void {
    homeDestination = getHomeDestination();
    settingsError = "";
    settingsOpen = true;
  }

  function closeSettings(): void {
    settingsOpen = false;
    settingsButton?.focus();
  }

  function saveSettings(event: SubmitEvent): void {
    event.preventDefault();
    try {
      setHomeDestination(homeDestination);
    } catch (error) {
      settingsError = error instanceof DOMException ? "No se pudo guardar la página de inicio en este dispositivo."
        : error instanceof Error ? error.message : "No se pudo guardar la página de inicio.";
      return;
    }
    closeSettings();
    showSnackbar("Página de inicio guardada.", "success");
  }

  function cleanupResize(): void {
    stopResize?.();
    stopResize = null;
  }

  function handleResizeStart(event: PointerEvent): void {
    event.preventDefault();

    const startX = event.clientX;
    const startWidth = appState.sidebarWidth;
    const previousCursor = document.body.style.cursor;

    document.body.style.cursor = "col-resize";

    const handlePointerMove = (moveEvent: PointerEvent): void => {
      setSidebarWidth(startWidth + (moveEvent.clientX - startX));
    };

    const handlePointerUp = (): void => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      document.body.style.cursor = previousCursor;
      stopResize = null;
    };

    cleanupResize();
    stopResize = handlePointerUp;

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
  }

  onDestroy(() => {
    cleanupResize();
  });

  async function handleBackup(): Promise<void> {
    try {
      const message = await createBackup(true);
      showSnackbar(message, "success");
    } catch (error) {
      showSnackbar(
        error instanceof Error ? error.message : "No se pudo crear el backup.",
        "error",
      );
    }
  }
</script>

<aside
  class="relative flex h-full shrink-0 flex-col overflow-hidden border-r border-white/70 bg-white/45 backdrop-blur-xl"
  style={`width: ${appState.sidebarWidth}px`}
>
  <div class="px-4 pb-2 pt-5">
    <button
      type="button"
      class="px-1 text-left text-lg font-semibold tracking-[0.18em] text-brand-700 outline-none transition hover:text-brand-800 focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-brand-300"
      onclick={() => showHome()}
      title="Ir al inicio"
      aria-label="Ir al inicio de Clusiv Data"
    >
      Clusiv Data
    </button>
  </div>

  <div class="mx-3 mb-2 h-px bg-slate-200/80"></div>

  <NavRail />

  <div class="mx-3 mt-2 h-px bg-slate-200/80"></div>

  <div class="grid shrink-0 grid-cols-4 gap-2 px-3 py-2">
    <button title="Depuración" aria-label="Depuración"
      class="btn-ghost h-10 px-0 bg-white/65"
      onclick={() => showLogs()}
    >
      <Bug size={18} />
    </button>

    <button title="Crear backup" aria-label="Crear backup"
      class="btn-ghost h-10 px-0 bg-white/65"
      onclick={() => void handleBackup()}
    >
      <Download size={18} />
    </button>

    <button title="Backups" aria-label="Backups"
      class={`btn-ghost h-10 px-0 ${appState.currentView === "backups" ? "bg-white text-brand-800 shadow-sm ring-1 ring-brand-100" : "bg-white/65"}`}
      onclick={() => showBackups()}
    >
      <FolderArchive size={18} />
    </button>

    <button title="Configuración" aria-label="Configuración" type="button" bind:this={settingsButton} class="btn-ghost h-10 px-0 bg-white/65"
      aria-haspopup="dialog" onclick={openSettings}>
      <Settings size={18} />
    </button>
  </div>

  <button
    class="group absolute inset-y-0 right-0 z-20 w-3 cursor-col-resize bg-transparent"
    ondblclick={() => setSidebarWidth(DEFAULT_SIDEBAR_WIDTH)}
    onpointerdown={handleResizeStart}
    title={`Redimensionar panel izquierdo (${MIN_SIDEBAR_WIDTH}px a ${MAX_SIDEBAR_WIDTH}px). Doble clic para restaurar ${DEFAULT_SIDEBAR_WIDTH}px.`}
    aria-label="Redimensionar panel izquierdo"
  >
    <span class="absolute inset-y-4 left-1/2 w-px -translate-x-1/2 rounded-full bg-slate-300/75 transition group-hover:bg-brand-300"></span>
  </button>
</aside>

<Modal open={settingsOpen} title="Configuración" onclose={closeSettings} widthClass="max-w-md">
  <form id="home-settings" class="space-y-2" onsubmit={saveSettings}>
    <label class="section-label" for="home-destination">Página de inicio</label>
    <p id="home-destination-help" class="text-sm text-slate-600">Elige qué página se abre al iniciar Clusiv Data.</p>
    <select id="home-destination" class="input-base w-full" bind:value={homeDestination}
      aria-describedby="home-destination-help" onchange={() => settingsError = ""}>
      <optgroup label="Páginas">
        {#each HOME_PAGES as page (page.value)}
          <option value={page.value}>{page.label}</option>
        {/each}
      </optgroup>
      {#if categoryOptions.length}
        <optgroup label="Categorías y subcategorías">
          {#each categoryOptions as [id, label] (id)}
            <option value={categoryHomeDestination(id)}>{label}</option>
          {/each}
        </optgroup>
      {/if}
    </select>
    {#if settingsError}<p role="alert" class="text-sm text-rose-700">{settingsError}</p>{/if}
  </form>
  {#snippet actions()}
    <button type="button" class="btn-ghost" onclick={closeSettings}>Cancelar</button>
    <button type="submit" class="btn-primary" form="home-settings">Guardar</button>
  {/snippet}
</Modal>
