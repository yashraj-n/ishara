import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";

import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig, loadEnv } from "vite";
import { WebSocketServer } from "ws";

import type { Env } from "./server/session-token.ts";
import { cookieGrantsUser } from "./server/session-token.ts";
import { STT_PATH, startSarvamRelay } from "./server/stt-relay.ts";

/** Proxies the browser's speech-to-text WebSocket to Sarvam during `vite dev` (serve.js does it in prod). */
function sttDevProxy(): Plugin {
  let env: Env = {};

  return {
    name: "stt-ws-proxy",
    apply: "serve",
    config(_config, { mode }) {
      env = loadEnv(mode, process.cwd(), "");
    },
    configureServer(server) {
      const wss = new WebSocketServer({ noServer: true });

      server.httpServer?.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
        if (request.url === undefined) {
          return;
        }

        // Only our path; Vite keeps handling its own HMR upgrade.
        if (new URL(request.url, "http://localhost").pathname !== STT_PATH) {
          return;
        }

        // Same password gate as every page: the relay spends our speech-to-text credits.
        if (!cookieGrantsUser(request.headers.cookie, env)) {
          socket.end("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");

          return;
        }

        wss.handleUpgrade(request, socket, head, (ws) => {
          const relay = startSarvamRelay(
            {
              sendText: (text) => {
                try {
                  ws.send(text);
                } catch {
                  // Client gone.
                }
              },
              close: (code, reason) => {
                try {
                  ws.close(code, reason);
                } catch {
                  // Already closed.
                }
              },
            },
            env.SARVAM_API_KEY,
          );

          ws.on("message", (data) => {
            relay.onText(data.toString());
          });
          ws.on("close", () => {
            relay.onClose();
          });
        });
      });
    },
  };
}

const config = defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [
    sttDevProxy(),
    // The devtools stamp a data-tsd-source prop on every JSX element; React Three Fiber tries to
    // set it on three.js objects and throws, so leave the 3D avatar's files alone.
    devtools({
      injectSource: { enabled: true, ignore: { files: [/\/src\/features\/avatar\//u] } },
    }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
});

export default config;
