import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";


const extensionRoot = fileURLToPath(new URL(".", import.meta.url));


export default defineConfig(({ mode }) => {
  const localPlayerBuild = mode === "local-player";

  return {
    plugins: [react()],
    build: {
      // Separate the player build so the classic content script stays self-contained.
      emptyOutDir: !localPlayerBuild,
      copyPublicDir: !localPlayerBuild,
      rollupOptions: {
        input: localPlayerBuild ? resolve(extensionRoot, "local-player.html") : {
          sidepanel: resolve(extensionRoot, "sidepanel.html"),
          "content-script": resolve(extensionRoot, "src/content/content-script.ts"),
          "youtube-page-bridge": resolve(
            extensionRoot,
            "src/adapters/subtitles/youtube/page-bridge.ts",
          ),
          "service-worker": resolve(
            extensionRoot,
            "src/background/service-worker.ts",
          ),
        },
        output: {
          entryFileNames: "assets/[name].js",
          chunkFileNames: "assets/[name]-[hash].js",
          assetFileNames: "assets/[name]-[hash][extname]",
        },
      },
    },
    test: {
      environment: "jsdom",
      globals: true,
      environmentOptions: {
        jsdom: {
          url: "https://www.youtube.com/watch?v=linguaplay-test",
        },
      },
    },
  };
});
