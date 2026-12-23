import { join, resolve } from "node:path";
import type { Plugin } from "vite-plus";
import { defineConfig } from "vite-plus";
import { BLOOD_DIR, buildLogic } from "./scripts/blood.ts";

// The model in blood/ is the source of truth; src/model/lajur.wasm is its
// output, so every dev start and build compiles it rather than trusting a stale
// copy.
function lajurLogic(): Plugin {
  let mode: "dev" | "release" = "release";
  return {
    name: "lajur-logic",
    configResolved(config) {
      if (config.command === "serve") mode = "dev";
    },
    buildStart() {
      const built = buildLogic(mode);
      if (!built.ok) this.error(built.output);
    },

    // Editing the model compiles it again and reloads the page.
    configureServer(server) {
      server.watcher.add(join(BLOOD_DIR, "**/*.blood"));
      server.watcher.on("change", (file) => {
        if (!file.endsWith(".blood")) return;
        const built = buildLogic(mode);
        // Keep the last good module: a broken law should not take the page down.
        if (built.ok) server.ws.send({ type: "full-reload" });
        else console.error(built.output);
      });
    },
  };
}

const port = Number(process.env.PORT ?? 5173);

export default defineConfig({
  plugins: [lajurLogic()],
  server: { host: true, port, strictPort: true, allowedHosts: [".onamp.dev"] },
  preview: { host: true, port, strictPort: true, allowedHosts: [".onamp.dev"] },
  // The game, and the lab that shows every model, the town, and the
  // stage the WebGPU renderer is tried on.
  build: {
    rollupOptions: {
      input: ["index.html", "lab.html", "town.html", "stage.html"].map((page) => resolve(page)),
    },
  },
  // A worker waits for the model to load, which a classic script cannot do.
  worker: { format: "es" },
  fmt: {},
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
});
