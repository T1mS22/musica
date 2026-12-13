import { defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "songquiz",
    compatibilityDate: "2026-12-01",
    entrypoint,
    // The Svelte app is served as static assets; only the API and the game rooms hit the Worker.
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*", "/parties/*"],
    },
    exports: {
      // One instance per game room (see src/worker/room.ts).
      Room: exports.durableObject({ storage: "sqlite" }),
    },
    observability: { enabled: true },
  },
});
