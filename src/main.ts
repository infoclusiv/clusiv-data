import { mount } from "svelte";
import { isTauri } from "@tauri-apps/api/core";

import "./app.css";
import App from "./App.svelte";
import { getLogErrorContext, logClientEvent } from "$lib/store/appState.svelte";

// Wry couples WebView2 pinch input to page zoom. Let the canvas handle
// pinch first, then suppress the default zoom of the entire desktop UI.
if (isTauri()) {
  window.addEventListener("wheel", (event) => {
    if (event.ctrlKey && !event.defaultPrevented) event.preventDefault();
  }, { passive: false });
  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey && !event.altKey && ["+", "=", "-", "0"].includes(event.key)) {
      event.preventDefault();
    }
  });
}

window.addEventListener("error", (event) => {
  logClientEvent({
    level: "error",
    source: "window",
    action: "error",
    message: event.message || "Unhandled window error.",
    context: {
      filename: event.filename || null,
      lineno: event.lineno,
      colno: event.colno,
      error: getLogErrorContext(event.error),
    },
  });
});

window.addEventListener("unhandledrejection", (event) => {
  logClientEvent({
    level: "error",
    source: "window",
    action: "unhandled_rejection",
    message: "Unhandled promise rejection.",
    context: {
      reason: getLogErrorContext(event.reason),
    },
  });
});

const app = mount(App, {
  target: document.getElementById("app")!,
});

export default app;
