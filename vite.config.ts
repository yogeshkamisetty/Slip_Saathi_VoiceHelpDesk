import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { handleBuddyRequest } from "./shared/buddyHandler.ts";
import { handleTranscribeRequest } from "./shared/transcribeHandler.ts";
import { handleTtsRequest } from "./shared/ttsHandler.ts";

const MAX_DEV_BODY_BYTES = 24 * 1024;
const MAX_TRANSCRIBE_BODY_BYTES = 2_500 * 1024;

function readNodeRequestBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.byteLength;
      if (total > maxBytes) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function mountWebHandler(
  middlewares: {
    use: (
      path: string,
      handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void,
    ) => void;
  },
  routePath: string,
  handler: (request: Request) => Promise<Response>,
  maxBytes: number = MAX_DEV_BODY_BYTES,
) {
  middlewares.use(routePath, (req, res, next) => {
    if (req.url && req.url !== "/" && req.url !== "") {
      next();
      return;
    }
    void (async () => {
      try {
        const bodyBuf =
          req.method === "POST" || req.method === "PUT"
            ? await readNodeRequestBody(req, maxBytes)
            : undefined;
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          if (Array.isArray(v)) headers.set(k, v.join(", "));
          else if (typeof v === "string") headers.set(k, v);
        }
        const webReq = new Request(
          `http://${req.headers.host || "127.0.0.1:8443"}${routePath}`,
          {
            method: req.method || "GET",
            headers,
            body: bodyBuf ? new Uint8Array(bodyBuf) : undefined,
          },
        );
        const webRes = await handler(webReq);
        res.statusCode = webRes.status;
        webRes.headers.forEach((value, key) => {
          res.setHeader(key, value);
        });
        const arrayBuf = await webRes.arrayBuffer();
        res.end(Buffer.from(arrayBuf));
      } catch (err) {
        const tooLarge = err instanceof Error && err.message === "BODY_TOO_LARGE";
        res.statusCode = tooLarge ? 413 : 500;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.end(
          JSON.stringify({
            fallback: true,
            reason: tooLarge ? "PAYLOAD_TOO_LARGE" : "DEV_MIDDLEWARE_ERROR",
          }),
        );
      }
    })();
  });
}

function createLocalApiPlugin(env: Record<string, string>): Plugin {
  const register = (middlewares: {
    use: (
      path: string,
      handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void,
    ) => void;
  }) => {
    mountWebHandler(middlewares, "/api/buddy", (webReq) =>
      handleBuddyRequest(webReq, {
        GEMINI_API_KEY: env.GEMINI_API_KEY || process.env.GEMINI_API_KEY,
        GEMINI_MODEL: env.GEMINI_MODEL || process.env.GEMINI_MODEL,
      }),
    );
    mountWebHandler(middlewares, "/api/speak", (webReq) =>
      handleTtsRequest(webReq, {
        ELEVENLABS_API_KEY: env.ELEVENLABS_API_KEY || process.env.ELEVENLABS_API_KEY,
        ELEVENLABS_VOICE_ID: env.ELEVENLABS_VOICE_ID || process.env.ELEVENLABS_VOICE_ID,
        ELEVENLABS_MODEL_ID: env.ELEVENLABS_MODEL_ID || process.env.ELEVENLABS_MODEL_ID,
      }),
    );
    mountWebHandler(
      middlewares,
      "/api/transcribe",
      (webReq) =>
        handleTranscribeRequest(webReq, {
          GEMINI_API_KEY: env.GEMINI_API_KEY || process.env.GEMINI_API_KEY,
          GEMINI_MODEL: env.GEMINI_MODEL || process.env.GEMINI_MODEL,
        }),
      MAX_TRANSCRIBE_BODY_BYTES,
    );
  };

  return {
    name: "slip-saathi-local-api",
    configureServer(server) {
      register(server.middlewares);
    },
    configurePreviewServer(server) {
      register(server.middlewares);
    },
  };
}

// Vite config — https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Node-side only env load: secrets are NEVER prefixed with VITE_ or leaked to browser JS.
  const allEnv = loadEnv(mode, process.cwd(), "");
  const emitSourcemaps = mode === "development";
  const isRemoteMode = (allEnv.VITE_DATA_MODE ?? "local").trim().toLowerCase() === "remote";

  return {
    base: process.env.FIGMA_PUBLIC_URL ? `${process.env.FIGMA_PUBLIC_URL}/` : "/",
    build: {
      outDir: "dist",
      sourcemap: emitSourcemaps ? "inline" : false,
      minify: !emitSourcemaps,
      rolldownOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("node_modules/react") || id.includes("node_modules/react-dom")) {
              return "vendor-react";
            }
            if (id.includes("seed/lexicon.json") || id.includes("seed/strings.json")) {
              return "seed-i18n";
            }
            return undefined;
          },
        },
      },
    },
    plugins: [react(), tailwindcss(), createLocalApiPlugin(allEnv)],
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "./src"),
      },
    },
    server: {
      host: process.env.FIGMA_DEV_SERVER_HOST || "0.0.0.0",
      port: parseInt(process.env.PORT || "8443", 10),
      strictPort: true,
      proxy: isRemoteMode
        ? {
            "/api": process.env.VITE_API_PROXY || "http://localhost:8081",
          }
        : undefined,
      watch: {
        ignored: ["**/.figma/**"],
      },
    },
    preview: {
      host: process.env.FIGMA_DEV_SERVER_HOST || "0.0.0.0",
      port: parseInt(process.env.PORT || "8443", 10),
    },
  };
});
