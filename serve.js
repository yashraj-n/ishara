// Production server: static files from dist/client, everything else (pages, server functions)
// through the TanStack Start handler in dist/server. Run after `bun run build`: `bun serve.js`.
import { extname, join, normalize, sep } from "node:path";

const { default: app } = await import("./dist/server/server.js");

const CLIENT_DIR = join(import.meta.dir, "dist", "client");
const PORT = Number(process.env.PORT ?? 6002);
const HOST = process.env.HOST ?? "0.0.0.0";
const COMPRESSIBLE = new Set([".js", ".css", ".json", ".html", ".svg", ".txt", ".map"]);

/** Files never change inside a container, so gzipped copies are cached by path. */
const gzipCache = new Map();

/** @param {Request} request */
async function serveStatic(request) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return undefined;
  }

  const { pathname } = new URL(request.url);

  if (pathname === "/") {
    return undefined;
  }

  let decoded;

  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }

  const path = normalize(join(CLIENT_DIR, decoded));

  if (!path.startsWith(CLIENT_DIR + sep)) {
    return undefined;
  }

  const file = Bun.file(path);

  if (!(await file.exists())) {
    return undefined;
  }

  const headers = {
    "Content-Type": file.type,
    // Build assets have content hashes in their names; signs and the avatar can change per deploy.
    "Cache-Control": decoded.startsWith("/assets/")
      ? "public, max-age=31536000, immutable"
      : "public, max-age=3600",
  };
  const acceptsGzip = /\bgzip\b/.test(request.headers.get("accept-encoding") ?? "");

  if (acceptsGzip && COMPRESSIBLE.has(extname(path))) {
    let body = gzipCache.get(path);

    if (body === undefined) {
      body = Bun.gzipSync(await file.bytes());
      gzipCache.set(path, body);
    }

    return new Response(body, {
      headers: { ...headers, "Content-Encoding": "gzip", Vary: "Accept-Encoding" },
    });
  }

  return new Response(file, { headers });
}

Bun.serve({
  port: PORT,
  hostname: HOST,
  async fetch(request) {
    return (await serveStatic(request)) ?? app.fetch(request);
  },
  error(error) {
    process.stderr.write(`${error.stack ?? String(error)}\n`);

    return new Response("Internal Server Error", { status: 500 });
  },
});

process.stdout.write(`Listening on http://${HOST}:${PORT}\n`);
