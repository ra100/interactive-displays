import { createHash } from "node:crypto";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const server = process.env["SERVER_URL"] ?? "http://localhost:3010";

// Tells the service worker (src/offline/worker.ts) which files a display needs to start without the server: the
// page, the script and styles it loads and the fonts. The tools load on demand and are left out.
const offlineFiles = (): Plugin => ({
  name: "offline-files",
  apply: "build",
  enforce: "post",
  generateBundle: (_options, bundle) => {
    const page = bundle["index.html"];
    const worker = bundle["sw.js"];
    if (page?.type !== "asset" || worker?.type !== "chunk") throw new Error("The build has no index.html or sw.js");
    const html = String(page.source);
    const linked = Object.keys(bundle).filter((name) => html.includes(`/${name}`));
    const styles = linked.map((name) => bundle[name]).map((file) => (file?.type === "asset" ? String(file.source) : ""));
    // Every browser that runs a service worker reads woff2, so the older format stays out.
    const fonts = Object.keys(bundle).filter((name) => name.endsWith(".woff2") && styles.some((css) => css.includes(name)));
    if (linked.length < 2 || fonts.length === 0) throw new Error("Could not find the files a display needs");
    const files = ["/index.html", ...[...linked, ...fonts].map((name) => `/${name}`)];
    const version = createHash("sha256").update(html).update(files.join()).digest("hex").slice(0, 12);
    worker.code = worker.code
      .replaceAll("__OFFLINE_FILES__", JSON.stringify(files))
      .replaceAll("__OFFLINE_VERSION__", JSON.stringify(version));
  },
});

export default defineConfig({
  plugins: [react(), offlineFiles()],
  build: {
    rolldownOptions: {
      input: { index: "index.html", sw: "src/offline/worker.ts" },
      // A service worker needs a fixed address, at the top to cover every page.
      output: { entryFileNames: ({ name }) => (name === "sw" ? "sw.js" : "assets/[name]-[hash].js") },
    },
  },
  server: {
    port: 5176,
    proxy: {
      "/socket.io": { target: server, ws: true },
      "/api": server,
      "/health": server,
      "/media": server,
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    // The gallery and the Generate dialog render every widget; a CI runner takes several times longer than a laptop.
    testTimeout: 20_000,
  },
});
