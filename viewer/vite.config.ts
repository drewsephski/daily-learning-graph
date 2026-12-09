import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"

const repo = path.resolve(import.meta.dirname, "..")

/** In dev, serve the generated graph and the Markdown notes from the repository root. */
function serveNotes(): Plugin {
  return {
    name: "serve-notes",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = decodeURIComponent((req.url ?? "").split("?")[0])
        if (!/^\/(graph|lessons|concepts|topics)\/[\w.-]+$/.test(url)) return next()
        try {
          const body = await readFile(path.join(repo, url))
          res.setHeader("Content-Type", url.endsWith(".js") ? "text/javascript" : url.endsWith(".json") ? "application/json" : "text/plain; charset=utf-8")
          res.end(body)
        } catch {
          next()
        }
      })
    },
  }
}

/**
 * Browsers refuse module scripts on file://, so load the bundle as a plain deferred script.
 * File names stay fixed, so a content hash in the URL makes browsers pick up a rebuilt viewer.
 */
function classicScript(): Plugin {
  return {
    name: "classic-script",
    apply: "build",
    enforce: "post",
    transformIndexHtml: (html, { bundle = {} }) =>
      html
        .replace(/<script type="module" crossorigin/g, "<script defer")
        .replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"')
        .replace(/"\.\/(assets\/viewer\.(?:js|css))"/g, (_, file: string) => {
          const output = bundle[file]
          const hash = createHash("sha256").update(output.type === "chunk" ? output.code : output.source).digest("hex").slice(0, 8)
          return `"./${file}?v=${hash}"`
        }),
  }
}

// The build writes ../index.html and ../assets/viewer.{js,css}. Both are committed, so the
// page opens with a double-click and adding a lesson never needs Node.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss(), serveNotes(), classicScript()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  build: {
    outDir: repo,
    emptyOutDir: false,
    assetsInlineLimit: 200_000, // fonts go inside the CSS: no file:// font requests, no flash
    chunkSizeWarningLimit: 1500,
    modulePreload: false,
    cssCodeSplit: false, // one real stylesheet, applied before the script runs
    rollupOptions: {
      output: { format: "iife", entryFileNames: "assets/viewer.js", assetFileNames: "assets/viewer[extname]" },
    },
  },
})
