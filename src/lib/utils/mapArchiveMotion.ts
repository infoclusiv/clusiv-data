import { cubicOut } from "svelte/easing";

/** Keep each card's existing centering transform while it folds toward its parent. */
export function mapArchiveMotion(element: Element, offset = { x: 0, y: 24 }) {
  const transform = getComputedStyle(element).transform;
  const opacity = Number(getComputedStyle(element).opacity);
  return {
    duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 340,
    easing: cubicOut,
    css: (t: number, u: number) => `opacity: ${t * opacity}; transform: ${transform === "none" ? "" : transform} translate(${offset.x * u}px, ${offset.y * u}px) scale(${.92 + .08 * t}); pointer-events: ${t < 1 ? "none" : "auto"};`,
  };
}
