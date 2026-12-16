import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, copyFileSync, statSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const pkg = JSON.parse(
  readFileSync(path.resolve(__dirname, "package.json"), "utf-8")
) as { version?: string };
const appVersion = pkg.version ?? "1.7.0";

const host = process.env.TAURI_DEV_HOST;

const PDFJS_ROOT = path.resolve(__dirname, "node_modules/pdfjs-dist");
const PDFJS_WASM_FILES = ["jbig2.wasm", "openjpeg.wasm", "qcms_bg.wasm"];

/**
 * Serves & emits the lean PDF.js v6 runtime assets (JBIG2/CCITT + OpenJPEG + QCMS WASM,
 * ICC profiles, and standard 14 PDF fonts) without committing binaries to git.
 */
function pdfjsRuntimeAssetsPlugin(): Plugin {
  const mimeByExt: Record<string, string> = {
    ".wasm": "application/wasm",
    ".icc": "application/octet-stream",
    ".pfb": "application/octet-stream",
    ".ttf": "font/ttf",
    ".txt": "text/plain; charset=utf-8",
  };

  function copyDirFiltered(srcDir: string, dstDir: string, allowedFiles?: Set<string>) {
    if (!existsSync(srcDir)) return;
    mkdirSync(dstDir, { recursive: true });
    for (const entry of readdirSync(srcDir)) {
      if (allowedFiles && !allowedFiles.has(entry)) continue;
      if (entry.startsWith("LICENSE")) continue;
      const srcPath = path.join(srcDir, entry);
      if (!statSync(srcPath).isFile()) continue;
      copyFileSync(srcPath, path.join(dstDir, entry));
    }
  }

  let outDir = path.resolve(__dirname, "dist");

  return {
    name: "pdfjs-runtime-assets",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use("/pdfjs", (req, res, next) => {
        const cleanUrl = (req.url ?? "").split("?")[0].replace(/^\/+/, "");
        const resolved = path.resolve(PDFJS_ROOT, cleanUrl);
        if (!resolved.startsWith(PDFJS_ROOT + path.sep) || !existsSync(resolved)) {
          next();
          return;
        }
        if (!statSync(resolved).isFile()) {
          next();
          return;
        }
        const ext = path.extname(resolved).toLowerCase();
        res.setHeader("Content-Type", mimeByExt[ext] ?? "application/octet-stream");
        createReadStream(resolved).pipe(res);
      });
    },
    closeBundle() {
      const pdfjsOut = path.join(outDir, "pdfjs");
      copyDirFiltered(
        path.join(PDFJS_ROOT, "wasm"),
        path.join(pdfjsOut, "wasm"),
        new Set(PDFJS_WASM_FILES)
      );
      copyDirFiltered(
        path.join(PDFJS_ROOT, "iccs"),
        path.join(pdfjsOut, "iccs")
      );
      copyDirFiltered(
        path.join(PDFJS_ROOT, "standard_fonts"),
        path.join(pdfjsOut, "standard_fonts")
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), pdfjsRuntimeAssetsPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
});
