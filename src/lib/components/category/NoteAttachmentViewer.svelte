<script lang="ts">
  import { isTauri } from "@tauri-apps/api/core";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { Download, Maximize, Minimize, X } from "lucide-svelte";
  import { previewNoteAttachment, type AttachmentPreview, type NoteAttachment } from "$lib/utils/noteAttachmentPreview";

  interface Props {
    file: NoteAttachment;
    onclose: () => void;
    ondownload: () => Promise<void>;
  }

  let { file, onclose, ondownload }: Props = $props();
  let dialog = $state<HTMLDialogElement>();
  let preview = $state<AttachmentPreview | null>(null);
  let error = $state("");
  let fullscreen = $state(false);
  let changingScreen = $state(false);
  let screenError = $state("");
  let downloading = $state(false);
  let closed = false;
  const nativeWindow = isTauri() ? getCurrentWindow() : null;
  let ownsFullscreen = false;

  $effect(() => {
    const panel = dialog;
    if (!panel) return;
    panel.showModal();
    return () => {
      closed = true;
      if (nativeWindow && ownsFullscreen) void nativeWindow.setFullscreen(false).catch(() => {});
      panel.close();
    };
  });

  $effect(() => {
    const attachment = file;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    preview = null;
    error = "";
    void previewNoteAttachment(attachment, controller.signal).then(result => {
      if ("url" in result) objectUrl = result.url;
      if (controller.signal.aborted) {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      } else {
        preview = result;
      }
    }).catch(cause => {
      if (!controller.signal.aborted) {
        error = cause instanceof Error ? cause.message : "No se pudo abrir el adjunto.";
      }
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  });

  $effect(() => {
    if (!nativeWindow) return;
    void nativeWindow.isFullscreen().then(value => { if (!closed && !changingScreen) fullscreen = value; }).catch(() => {});
  });

  async function toggleFullscreen(): Promise<void> {
    if (changingScreen || !dialog) return;
    changingScreen = true;
    screenError = "";
    try {
      if (nativeWindow) {
        const next = !await nativeWindow.isFullscreen();
        if (closed) return;
        await nativeWindow.setFullscreen(next);
        if (closed && next) {
          await nativeWindow.setFullscreen(false);
          return;
        }
        ownsFullscreen = next;
        fullscreen = next;
      } else if (document.fullscreenElement === dialog) {
        await document.exitFullscreen();
      } else {
        await dialog.requestFullscreen();
      }
    } catch {
      screenError = "No se pudo cambiar a pantalla completa.";
    } finally {
      changingScreen = false;
    }
  }

  async function download(): Promise<void> {
    downloading = true;
    try {
      await ondownload();
    } finally {
      downloading = false;
    }
  }

  function cancel(event: Event): void {
    event.preventDefault();
    if (fullscreen && ownsFullscreen) void toggleFullscreen();
    else onclose();
  }
</script>

<svelte:document onfullscreenchange={() => { if (!nativeWindow) fullscreen = document.fullscreenElement === dialog; }}/>

<dialog
  bind:this={dialog}
  aria-label={"Vista previa de " + file.name}
  class="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-slate-100 p-0 text-slate-900"
  oncancel={cancel}
>
  <div class="flex h-full min-h-0 flex-col">
    <header class="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2">
      <h2 title={file.name} class="min-w-0 flex-1 truncate text-sm font-semibold">{file.name}</h2>
      <button class="btn-ghost !px-3 !py-2" onclick={() => void download()} disabled={downloading}>
        <Download size={17}/> Guardar copia
      </button>
      <button class="btn-ghost !px-3 !py-2" onclick={() => void toggleFullscreen()} disabled={changingScreen}>
        {#if fullscreen}<Minimize size={17}/> Salir de pantalla completa
        {:else}<Maximize size={17}/> Pantalla completa{/if}
      </button>
      <button class="btn-ghost !px-3 !py-2" aria-label="Cerrar vista previa" title="Cerrar vista previa" onclick={onclose}>
        <X size={20}/>
      </button>
    </header>
    {#if screenError}<p class="bg-white px-4 py-2 text-sm text-rose-700" role="status">{screenError}</p>{/if}
    <div class="min-h-0 flex-1 overflow-auto">
      {#if error}
        <p class="p-8 text-center text-sm text-slate-600" role="status">{error}</p>
      {:else if !preview}
        <p class="p-8 text-center text-sm text-slate-600" role="status">Abriendo adjunto…</p>
      {:else if preview.kind === "pdf"}
        <object data={preview.url} type="application/pdf" aria-label={file.name} class="block h-full w-full">
          <p class="p-8 text-center text-sm text-slate-600">El lector PDF no está disponible. Puedes guardar una copia del archivo.</p>
        </object>
      {:else if preview.kind === "image"}
        <img src={preview.url} alt={file.name} class="block h-full w-full object-contain p-3"
          onerror={() => { error = "No se pudo mostrar la imagen."; }}/>
      {:else if preview.kind === "page"}
        <iframe sandbox="" src={preview.url} title={file.name} class="block h-full w-full border-0 bg-white"></iframe>
      {:else if preview.kind === "text"}
        <pre class="min-h-full whitespace-pre-wrap break-words bg-white p-6 text-sm leading-relaxed">{preview.text || "El archivo está vacío."}</pre>
      {:else if preview.kind === "sections"}
        <div class="space-y-6 p-6">
          {#each preview.sections as section}
            <section class="overflow-auto rounded-xl border border-slate-200 bg-white p-5">
              {#if section.title}<h3 class="mb-2 text-sm font-semibold">{section.title}</h3>{/if}
              <pre class="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed">{section.lines.join("\n") || "Sin texto para mostrar."}</pre>
            </section>
          {:else}
            <p class="text-sm text-slate-600">No se encontró contenido para mostrar.</p>
          {/each}
        </div>
      {:else}
        <p class="p-8 text-center text-sm text-slate-600">Este formato no tiene vista previa. Puedes guardar una copia del archivo.</p>
      {/if}
    </div>
  </div>
</dialog>
