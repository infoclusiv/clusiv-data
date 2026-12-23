/** Ctrl + wheel belongs to the map only when Alt/Meta are not held. */
export function isMapZoomShortcut(modifiers: {
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}): boolean {
  return modifiers.ctrlKey && !modifiers.altKey && !modifiers.metaKey;
}

/** Allow Space immediately after Ctrl zoom, even if Ctrl has not been released yet. */
export function isMapPanShortcut(event: {
  code: string;
  altKey: boolean;
  metaKey: boolean;
}): boolean {
  return event.code === "Space" && !event.altKey && !event.metaKey;
}

export interface MapPoint { x: number; y: number; }
export const DEFAULT_MAP_ROOT_POSITION: Readonly<MapPoint> = { x: 650, y: 440 };
export interface MapCamera { x: number; y: number; scale: number; }

export function wheelConceptCamera(
  camera: MapCamera,
  event: Pick<WheelEvent, "deltaMode" | "deltaX" | "deltaY" | "ctrlKey" | "altKey" | "metaKey" | "clientX" | "clientY">,
  viewport: Pick<DOMRect, "left" | "top" | "width" | "height">,
): MapCamera | null {
  if (event.altKey || event.metaKey) return null;
  const { deltaMode, deltaX, deltaY } = event;
  const unit = (page: number) => deltaMode === 2 ? page : deltaMode === 1 ? 16 : 1;
  const dy = deltaY * unit(viewport.height);
  if (isMapZoomShortcut(event)) {
    if (!dy) return null;
    // Chromium encodes pinch scale as -100 * log(scale). Keep large wheel steps gentle.
    const exponent = -Math.sign(dy) * Math.min(.384, Math.abs(dy) * .01, .08 + Math.abs(dy) * .001);
    return zoomConceptCamera(camera, {
      x: event.clientX - viewport.left, y: event.clientY - viewport.top,
    }, Math.exp(exponent));
  }
  const dx = deltaX * unit(viewport.width);
  if (!dx && !dy) return null;
  return { ...camera, x: camera.x - dx, y: camera.y - dy };
}

/** Fit measured content once it is stable, optionally waiting for resizing to stop. */
export function scheduleConceptCameraFit(
  readCamera: () => MapCamera | null,
  applyCamera: (camera: MapCamera) => void,
  requestFrame: (callback: FrameRequestCallback) => number = requestAnimationFrame,
  cancelFrame: (id: number) => void = cancelAnimationFrame,
  settleTime = 0,
  shouldFit: () => boolean = () => true,
): () => void {
  let previous: MapCamera | null = null;
  let stableSince = 0;
  let frame: number;
  const measure = (time: number): void => {
    // Manual zoom can supersede a fit that was queued by a window resize.
    if (!shouldFit()) return;
    const next = readCamera();
    if (next && previous && next.x === previous.x && next.y === previous.y && next.scale === previous.scale) {
      if (time - stableSince >= settleTime) {
        applyCamera(next);
        return;
      }
    } else {
      stableSince = time;
    }
    previous = next;
    frame = requestFrame(measure);
  };
  frame = requestFrame(measure);
  return () => cancelFrame(frame);
}

export interface MapBounds {
  left: number; top: number; right: number; bottom: number;
  width: number; height: number;
}

/** Coordinates are in unscaled map units and are not limited to the viewport. */
export function conceptBounds(
  positions: readonly (MapPoint & { width?: number; height?: number })[],
  { centerX = DEFAULT_MAP_ROOT_POSITION.x, centerY = DEFAULT_MAP_ROOT_POSITION.y, centerWidth = 380, centerHeight = 145, margin = 65 } = {},
): MapBounds {
  let left = centerX - centerWidth / 2;
  let right = centerX + centerWidth / 2;
  let top = centerY - centerHeight / 2;
  let bottom = centerY + centerHeight / 2;
  for (const point of positions) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const halfWidth = (point.width ?? 290) / 2;
    const halfHeight = (point.height ?? 120) / 2;
    left = Math.min(left, point.x - halfWidth);
    right = Math.max(right, point.x + halfWidth);
    top = Math.min(top, point.y - halfHeight);
    bottom = Math.max(bottom, point.y + halfHeight);
  }
  left -= margin;
  right += margin;
  top -= margin;
  bottom += margin;
  return { left, right, top, bottom, width: right - left, height: bottom - top };
}

/** Returns a fit-to-content camera that shows the complete node bounding box. */
export function fitConceptCamera(
  bounds: MapBounds,
  viewportWidth: number,
  viewportHeight: number,
  padding = 24,
  alignTop = false,
): MapCamera {
  const availableWidth = Math.max(1, viewportWidth - padding * 2);
  const availableHeight = Math.max(1, viewportHeight - padding * 2);
  const scale = Math.min(1.5, availableWidth / Math.max(1, bounds.width), availableHeight / Math.max(1, bounds.height));
  return {
    scale,
    x: viewportWidth / 2 - (bounds.left + bounds.right) / 2 * scale,
    y: alignTop ? padding - bounds.top * scale : viewportHeight / 2 - (bounds.top + bounds.bottom) / 2 * scale,
  };
}

/** Keeps the world point underneath the mouse stable while zooming. */
export function zoomConceptCamera(
  camera: MapCamera,
  anchor: MapPoint,
  factor: number,
  minScale = 0.02,
  maxScale = 3.5,
): MapCamera {
  const scale = Math.max(minScale, Math.min(maxScale, camera.scale * factor));
  const ratio = scale / camera.scale;
  return {
    scale,
    x: anchor.x - (anchor.x - camera.x) * ratio,
    y: anchor.y - (anchor.y - camera.y) * ratio,
  };
}

/** Preserve focus during layout resizing; window changes can then request a full fit. */
export function preserveConceptCameraOnResize(
  camera: MapCamera, oldWidth: number, oldHeight: number,
  newWidth: number, newHeight: number,
): MapCamera {
  if (![oldWidth, oldHeight, newWidth, newHeight].every((value) => Number.isFinite(value) && value > 0)) {
    return camera;
  }
  return {
    ...camera,
    x: camera.x + (newWidth - oldWidth) / 2,
    y: camera.y + (newHeight - oldHeight) / 2,
  };
}
