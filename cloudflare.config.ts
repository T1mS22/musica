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
      // One instance per group of friends, with its saved games (see src/worker/group.ts).
      Group: exports.durableObject({ storage: "sqlite" }),
    },
    // Only this one hostname is added to the t-s.dev zone; all other records stay untouched.
    domains: ["songquiz.t-s.dev"],
    // No public *.workers.dev URL: it would expose the account's subdomain.
    workersDev: false,
    previewUrls: false,
    observability: { enabled: true },
  },
});
