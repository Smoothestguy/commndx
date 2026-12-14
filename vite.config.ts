import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/supabase/vite";

// These callbacks are serialized into the generated worker, not executed by Node.
declare const self: { location: { origin: string } };
declare const caches: {
  keys(): Promise<string[]>;
  open(name: string): Promise<{ match(url: string, options: { ignoreSearch: boolean }): Promise<Response | undefined> }>;
};

// Build version: v3 - Force cache invalidation
// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    allowedHosts: ['.manus.computer'],
  },
  plugins: [react(), mcpPlugin(), mode === "development" && componentTagger(), VitePWA({
    strategies: "generateSW", filename: "sw.js", scope: "/punch/", manifest: false,
    injectRegister: null, registerType: "autoUpdate", devOptions: { enabled: false },
    workbox: {
      clientsClaim: true, skipWaiting: true, navigateFallback: null,
      globPatterns: ["**/*.{js,css,html,woff2}"], maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
      runtimeCaching: [{
        urlPattern: ({ url, request }) => url.origin === self.location.origin && url.pathname.startsWith("/punch/") && !url.pathname.startsWith("/~oauth") && request.mode === "navigate",
        handler: "NetworkFirst",
        options: {
          cacheName: "site-punch-shell", networkTimeoutSeconds: 4,
          plugins: [{
            cacheKeyWillBeUsed: async () => new URL("/punch/", self.location.origin).href,
            handlerDidError: async () => {
              for (const name of await caches.keys()) {
                if (!name.includes("precache")) continue;
                const response = await (await caches.open(name)).match(new URL("/index.html", self.location.origin).href, { ignoreSearch: true });
                if (response) return response;
              }
              return Response.error();
            },
          }],
        },
      }],
    },
  })].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  optimizeDeps: {
    include: ["pdf-lib", "exceljs", "jspdf"],
    esbuildOptions: {
      target: "esnext",
    },
  },
  build: {
    target: "esnext",
    rollupOptions: {
      output: {
        // Function form so the shared loader helpers get their own tiny chunk. In the object form they were hoisted
        // into "pdf-libs", which made every page (including the public apply page) download the PDF tools first.
        manualChunks(id: string) {
          if (id.includes("commonjsHelpers") || id.includes("vite/preload-helper") || id.includes("vite/modulepreload-polyfill")) return "runtime-helpers";
          const groups: Record<string, string[]> = {
            "pdf-libs": ["pdf-lib", "jspdf"],
            "excel-libs": ["exceljs", "xlsx"],
            "map-libs": ["mapbox-gl"],
            "vendor": ["react", "react-dom", "react-router-dom"],
            "ui": ["@radix-ui/react-dialog", "@radix-ui/react-select", "@radix-ui/react-tabs"],
            // Every icon shared by two pages used to become a request of its own (about 50 per staff page).
            "icons": ["lucide-react"],
          };
          // Do not group src/ folders here: a shared app chunk drags the data client into the public apply page.
          for (const [name, pkgs] of Object.entries(groups)) {
            if (pkgs.some((pkg) => id.includes(`/node_modules/${pkg}/`))) return name;
          }
        },
      },
    },
    commonjsOptions: {
      include: [/node_modules/],
      transformMixedEsModules: true,
    },
  },
}));
