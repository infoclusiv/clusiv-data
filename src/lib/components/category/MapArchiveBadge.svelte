<script lang="ts">
  import { onDestroy } from "svelte";
  import { Archive } from "lucide-svelte";
  import { archiveBadgeConnector } from "$lib/utils/conceptMapArchive";
  import { mapArchiveMotion } from "$lib/utils/mapArchiveMotion";
  import type { MapPoint } from "$lib/utils/conceptMapViewport";

  let { count, x, y, width, height, offset, scale, canDrag = true, onopen, onmove, ondragchange }: {
    count: number; x: number; y: number; width: number; height: number;
    offset?: MapPoint; scale: number; canDrag?: boolean;
    onopen: () => void;
    onmove: (offset: MapPoint) => Promise<void>;
    ondragchange: (dragging: boolean) => void;
  } = $props();
  let button = $state<HTMLButtonElement>();
  let draft = $state<MapPoint | null>(null);
  let drag = $state<{ pointerId: number; start: MapPoint; origin: MapPoint; scale: number; moved: boolean } | null>(null);
  let saving = $state(false);
  let suppressClick = false;
  const position = $derived(draft ?? offset ?? { x: width / 2 + 35.5, y: 0 });
  const connector = $derived(archiveBadgeConnector(width, height, position));

  function pointerDown(event: PointerEvent): void {
    if (!canDrag) return;
    event.stopPropagation();
    if (event.button !== 0 || !event.isPrimary || saving) return;
    event.preventDefault();
    suppressClick = false;
    button?.focus({ preventScroll: true });
    drag = { pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY },
      origin: { ...position }, scale: Math.max(.01, scale), moved: false };
    button?.setPointerCapture(event.pointerId);
    ondragchange(true);
  }

  function pointerMove(event: PointerEvent): void {
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.stopPropagation();
    const dx = event.clientX - drag.start.x, dy = event.clientY - drag.start.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (drag.moved) draft = { x: drag.origin.x + dx / drag.scale, y: drag.origin.y + dy / drag.scale };
  }

  async function pointerUp(event: PointerEvent): Promise<void> {
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.stopPropagation();
    pointerMove(event);
    const moved = drag.moved;
    const next = { ...position };
    drag = null;
    ondragchange(false);
    if (!moved) return;
    suppressClick = true;
    saving = true;
    try { await onmove(next); }
    catch { /* The map reports persistence errors and restores the saved position. */ }
    finally { saving = false; draft = null; }
  }

  function cancelDrag(): void {
    if (!drag) return;
    const pointerId = drag.pointerId;
    drag = null;
    draft = null;
    suppressClick = true;
    ondragchange(false);
    if (button?.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId);
  }

  onDestroy(cancelDrag);
</script>

<svelte:window onblur={cancelDrag}/>

<div class="archive-anchor" style:left={x + "px"} style:top={y + "px"} data-map-archive-badge>
  <svg class="archive-connector" width="1" height="1" aria-hidden="true">
    <path d={connector} fill="none" stroke="#c9976b" stroke-width="1.5" stroke-linecap="round"/>
  </svg>
  <button bind:this={button} type="button" class="map-archive-badge" class:dragging={drag?.moved}
    style:left={position.x + "px"} style:top={position.y + "px"}
    transition:mapArchiveMotion|global={{ x: -10, y: 0 }}
    title={`Arrastrar para mover · clic para ver notas archivadas (${count})`}
    aria-label={`Ver notas archivadas (${count}). Arrastra para mover el archivo.`}
    onpointerdown={pointerDown} onpointermove={pointerMove} onpointerup={pointerUp}
    onpointercancel={cancelDrag} onlostpointercapture={cancelDrag}
    onkeydown={(event) => { if (event.key === "Escape" && drag) { event.preventDefault(); event.stopPropagation(); cancelDrag(); } }}
    onclick={(event) => {
      event.stopPropagation();
      if (suppressClick) { suppressClick = false; return; }
      if (canDrag && !saving) onopen();
    }}>
    <Archive size={18} strokeWidth={1.8}/>
    <span class="archive-count" aria-hidden="true">{count}</span>
  </button>
</div>

<style>
  .archive-anchor { position: absolute; width: 0; height: 0; z-index: 12; pointer-events: none; }
  .archive-connector { position: absolute; overflow: visible; pointer-events: none; }
  .map-archive-badge { position: absolute; transform: translate(-50%, -50%); pointer-events: auto;
    display: flex; align-items: center; justify-content: center; width: 35px; height: 35px;
    color: #87512c; border: 1px solid #e5af7e; border-radius: 50%; cursor: grab; touch-action: none;
    background: linear-gradient(145deg, #fff8ed, #ffe5c9); box-shadow: 0 3px 8px #99602f20;
    transition: box-shadow 180ms ease, background 180ms ease;
  }
  .map-archive-badge.dragging { cursor: grabbing; box-shadow: 0 6px 20px #99602f40; }
  .map-archive-badge:hover { background: #ffdfba; box-shadow: 0 4px 14px #99602f38; }
  .map-archive-badge:focus-visible { outline: 3px solid #e5af7e; outline-offset: 3px; }
  .archive-count { position: absolute; right: -5px; top: -6px; min-width: 16px; padding: 0 3px;
    border-radius: 12px; border: 2px solid white; background: #a96535; color: white; font-size: 9px; font-weight: 700; line-height: 13px; }
</style>
