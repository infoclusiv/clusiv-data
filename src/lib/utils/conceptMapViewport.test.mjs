import assert from "node:assert/strict";
import { conceptBounds, fitConceptCamera, scheduleConceptCameraFit, zoomConceptCamera, wheelConceptCamera, preserveConceptCameraOnResize, isMapZoomShortcut, isMapPanShortcut } from "./conceptMapViewport.ts";

const equal = (x, y, epsilon = 1e-8) => assert.ok(Math.abs(x - y) < epsilon, `${x} !== ${y}`);

{
  const viewport = { left: 210, top: 80, width: 900, height: 600 };
  const camera = { x: -50, y: 70, scale: .4 };
  const event = { clientX: 510, clientY: 280, deltaMode: 0, deltaX: -12.5, deltaY: 7 };
  const pan = wheelConceptCamera(camera, event, viewport);
  assert.deepEqual(pan, { x: -37.5, y: 63, scale: .4 });
  assert.equal(wheelConceptCamera(camera, { ...event, altKey: true }, viewport), null);
  assert.equal(wheelConceptCamera(camera, { ...event, metaKey: true }, viewport), null);
  const pinch = { ...event, ctrlKey: true, deltaX: 0, deltaY: -5 };
  const zoom = wheelConceptCamera(pan, pinch, viewport);
  assert.ok(zoom.scale > pan.scale);
  equal((300 - zoom.x) / zoom.scale, (300 - pan.x) / pan.scale);
  equal((200 - zoom.y) / zoom.scale, (200 - pan.y) / pan.scale);
  const back = wheelConceptCamera(zoom, { ...pinch, deltaY: 5 }, viewport);
  for (const key of ["x", "y", "scale"]) equal(back[key], pan[key]);
}

function frameClock() {
  const pending = new Map();
  let id = 0;
  let time = 0;
  return {
    request(callback) { pending.set(++id, callback); return id; },
    cancel(id) { pending.delete(id); },
    step(elapsed = 16) {
      time += elapsed;
      const callbacks = [...pending.values()];
      pending.clear();
      callbacks.forEach(callback => callback(time));
    },
    get pending() { return pending.size; },
  };
}

{
  const clock = frameClock();
  const applied = [];
  // The first paint uses estimated card heights; ResizeObserver then updates
  // both card sizes and linked-note positions before the second frame.
  let bounds = conceptBounds([{ x: 650, y: 1800, height: 1200 }]);
  const measuredBounds = conceptBounds([{ x: 650, y: 700, height: 140 }]);
  scheduleConceptCameraFit(() => fitConceptCamera(bounds, 1200, 800), camera => applied.push(camera), clock.request, clock.cancel);
  clock.step();
  assert.equal(applied.length, 0, "do not fit the initial estimates");
  bounds = measuredBounds;
  clock.step();
  assert.equal(applied.length, 0, "wait for the new measurements to settle");
  clock.step();
  assert.deepEqual(applied, [fitConceptCamera(measuredBounds, 1200, 800)], "automatic fit must match the Centrar button after layout");
  bounds = conceptBounds([{ x: -4000, y: 900 }]);
  clock.step();
  assert.equal(applied.length, 1, "later edits must preserve the camera");
  assert.equal(clock.pending, 0);
  console.log("PASS opening a map fits measured content once, without resetting zoom on edits");
}

{
  const clock = frameClock();
  const applied = [];
  let ready = false;
  const readCamera = () => ready ? fitConceptCamera(conceptBounds([]), 800, 600) : null;
  const cancel = scheduleConceptCameraFit(readCamera, camera => applied.push(camera), clock.request, clock.cancel);
  clock.step();
  clock.step();
  assert.equal(applied.length, 0, "a hidden or zero-sized viewport cannot initialize the camera");
  ready = true;
  clock.step();
  cancel();
  clock.step();
  assert.equal(applied.length, 0, "leaving a map must cancel its pending fit");
  scheduleConceptCameraFit(readCamera, camera => applied.push(camera), clock.request, clock.cancel);
  clock.step();
  clock.step();
  assert.deepEqual(applied, [readCamera()], "the next category must initialize independently");
  console.log("PASS delayed viewport readiness, canceled navigation, and entering another map");
}

{
  const bounds = conceptBounds([{ x: -500, y: 200 }, { x: 1600, y: 1000 }]);
  const clock = frameClock();
  const applied = [];
  let width = 900;
  let height = 600;
  const readCamera = () => fitConceptCamera(bounds, width, height);
  const initial = readCamera();
  scheduleConceptCameraFit(readCamera, camera => applied.push(camera), clock.request, clock.cancel, 150);
  clock.step();
  // Maximize on the first monitor, then move to the larger monitor.
  for (const [nextWidth, nextHeight] of [[1100, 700], [1400, 900], [2400, 1400]]) {
    width = nextWidth;
    height = nextHeight;
    clock.step(50);
    assert.equal(applied.length, 0, "do not recenter during continuous window resizing");
  }
  clock.step(149);
  assert.equal(applied.length, 0);
  clock.step(1);
  assert.deepEqual(applied, [readCamera()], "fit the final monitor dimensions");
  assert.ok(applied[0].scale > initial.scale, "a larger monitor must increase the fitted zoom");
  assert.equal(clock.pending, 0, "stop measuring after fitting");

  width = 800;
  height = 500;
  scheduleConceptCameraFit(readCamera, camera => applied.push(camera), clock.request, clock.cancel, 150);
  clock.step();
  clock.step(150);
  assert.deepEqual(applied[1], readCamera(), "restoring the window must fit the smaller space too");
  console.log("PASS maximize, switch monitors, and restore fit once the final size settles");
}

{
  const clock = frameClock();
  const applied = [];
  let dragging = true;
  const target = fitConceptCamera(conceptBounds([]), 1200, 800);
  scheduleConceptCameraFit(() => dragging ? null : target, camera => applied.push(camera), clock.request, clock.cancel, 150);
  clock.step();
  clock.step(200);
  assert.equal(applied.length, 0, "do not move a captured gesture's target");
  dragging = false;
  clock.step();
  clock.step(150);
  assert.deepEqual(applied, [target]);
  console.log("PASS resize fitting waits until an active map gesture ends");
}

{
  const clock = frameClock();
  const applied = [];
  const fitted = fitConceptCamera(conceptBounds([{ x: 1600, y: 1000 }]), 1200, 800);
  let autoFit = true;
  const schedule = (delay) => scheduleConceptCameraFit(() => fitted, camera => applied.push(camera),
    clock.request, clock.cancel, delay, () => autoFit);

  schedule(150);
  clock.step();
  // Zooming after resize but before its delayed fit must take precedence.
  autoFit = false;
  const zoomed = zoomConceptCamera(fitted, { x: 900, y: 300 }, 2);
  clock.step(200);
  assert.deepEqual(applied, [], "a queued resize fit cannot overwrite manual zoom");
  assert.equal(clock.pending, 0, "manual zoom must stop pending fit measurements");
  const resized = preserveConceptCameraOnResize(zoomed, 1200, 800, 2400, 1400);
  assert.equal(resized.scale, zoomed.scale);
  equal((2400 / 2 - resized.x) / resized.scale, (1200 / 2 - zoomed.x) / zoomed.scale);
  equal((1400 / 2 - resized.y) / resized.scale, (800 / 2 - zoomed.y) / zoomed.scale);

  schedule(0);
  clock.step();
  assert.deepEqual(applied, [], "manual zoom must also supersede a pending initial fit");
  assert.equal(clock.pending, 0);
  // Centrar and entering another map restore automatic fitting.
  autoFit = true;
  schedule(150);
  clock.step();
  clock.step(150);
  assert.deepEqual(applied, [fitted], "automatic fitting can be re-enabled after manual zoom");
  console.log("PASS manual zoom preserves focus on resize, cancels queued fits, and allows automatic fitting to resume");
}

{
  const bounds = conceptBounds([{ x: 140, y: 260 }], { centerX: 140, centerY: -420 });
  const camera = fitConceptCamera(bounds, 700, 1600, 24, true);
  equal(bounds.top * camera.scale + camera.y, 24);
  assert.ok(bounds.bottom * camera.scale + camera.y <= 1576);
  assert.ok(-420 * camera.scale + camera.y < 400);
  console.log("PASS moved root stays at the top when fitting the map");
}

{
  const bounds = conceptBounds([{x: -1500,y: 1200},{x: 2600,y: -1750}]);
  assert.ok(bounds.left < -1500 && bounds.right > 2600);
  assert.ok(bounds.top < -1750 && bounds.bottom > 1200);
  const camera = fitConceptCamera(bounds, 1024, 720);
  const left = bounds.left * camera.scale + camera.x;
  const top = bounds.top * camera.scale + camera.y;
  const right = bounds.right * camera.scale + camera.x;
  const bottom = bounds.bottom * camera.scale + camera.y;
  assert.ok(left >= 23.9 && top >= 23.9);
  assert.ok(right <= 1000.1 && bottom <= 696.1);
  console.log("PASS fit entire map after freely moving nodes, including negative coordinates");
}
{
  const camera = {x: -550,y: 120,scale: 0.8};
  const anchor = {x: 400,y: 230};
  const world = {x: (anchor.x - camera.x) / camera.scale,y: (anchor.y - camera.y) / camera.scale};
  const zoomed = zoomConceptCamera(camera,anchor,1.45);
  equal(world.x * zoomed.scale + zoomed.x, anchor.x);
  equal(world.y * zoomed.scale + zoomed.y, anchor.y);
  console.log("PASS zoom stays under mouse pointer");
}
{
  const camera = fitConceptCamera(conceptBounds([]), 800, 600);
  assert.ok(camera.scale > 0);
  const newCamera = fitConceptCamera(conceptBounds([{x:850,y:440}]), 500, 320);
  assert.ok(newCamera.scale < camera.scale);
  console.log("PASS initial and resized viewport fit");
}

{
  assert.equal(isMapZoomShortcut({ctrlKey:true,altKey:false,metaKey:false}),true);
  assert.equal(isMapZoomShortcut({ctrlKey:false,altKey:true,metaKey:false}),false);
  assert.equal(isMapZoomShortcut({ctrlKey:true,altKey:true,metaKey:false}),false);
  assert.equal(isMapZoomShortcut({ctrlKey:false,altKey:false,metaKey:false}),false);
  assert.equal(isMapPanShortcut({code:"Space",altKey:false,metaKey:false}),true);
  assert.equal(isMapPanShortcut({code:"Space",altKey:true,metaKey:false}),false);
  assert.equal(isMapPanShortcut({code:"ControlLeft",altKey:false,metaKey:false}),false);
  console.log("PASS Ctrl+wheel zoom and immediate Space pan without Windows Alt+Space");
}

{
  const bounds = conceptBounds([{ x: 1050, y: 440, width: 520, height: 160 }]);
  assert.ok(bounds.right > 1050 + 260, "fit must include manually enlarged nodes");
  const camera = fitConceptCamera(bounds, 600, 300);
  assert.ok(bounds.right * camera.scale + camera.x <= 577);
  console.log("PASS fit-to-map honors resized node width");
}

{
  const before = {x: -1230, y: 289, scale: 2.4};
  const previousCenter = {
    x: (1200 / 2 - before.x) / before.scale,
    y: (700 / 2 - before.y) / before.scale,
  };
  const after = preserveConceptCameraOnResize(before,1200,700,800,950);
  assert.equal(after.scale,2.4,"panel and sidebar resizing must preserve zoom");
  equal((800 / 2 - after.x) / after.scale, previousCenter.x);
  equal((950 / 2 - after.y) / after.scale, previousCenter.y);
  assert.deepEqual(preserveConceptCameraOnResize(before,0,700,800,950),before);
  console.log("PASS panel and sidebar resizing preserve exact zoom and world-space focal point");
}
