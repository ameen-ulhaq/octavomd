import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { isTauri } from "./env";
import "katex/dist/katex.min.css";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Browser build: make it installable and usable offline (not in the Tauri shell).
if (!isTauri && import.meta.env.PROD && "serviceWorker" in navigator) {
  addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
