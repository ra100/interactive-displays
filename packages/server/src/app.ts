import { existsSync } from "node:fs";
import path from "node:path";
import fastifyStatic from "@fastify/static";
import { type Actor, AssetNameSchema, PROTOCOL_VERSION } from "@interactive-displays/core";
import { decorCatalog } from "@interactive-displays/themes/manifest";
import Fastify, { type FastifyInstance } from "fastify";
import { Server } from "socket.io";
import { z } from "zod";
import type { Config } from "./config.ts";
import { asActor, withActivity } from "./activity.ts";
import { createAssistant } from "./assistant.ts";
import { createGeneration } from "./generation.ts";
import { registerApi } from "./http/api.ts";
import { registerMcp } from "./mcp/route.ts";
import { createPictures } from "./pictures.ts";
import { SEED_DIR } from "./paths.ts";
import { createReadyMade } from "./readyMade.ts";
import { attachRealtime, connectedDisplayIds, countDisplays, type RealtimeServer } from "./realtime.ts";
import { createShowService } from "./showService.ts";
import { assetsDir, ensureSeeded, loadActiveShow } from "./storage/repository.ts";

const SIGNAL_TICK_MS = 250;

const MediaParams = z.object({ name: AssetNameSchema });

// The tools name themselves in a header; it only labels the change log, so nothing depends on it being true.
const actorOf = (url: string, client: unknown): Actor => {
  if (url.startsWith("/mcp")) return { kind: "ai" };
  return { kind: client === "operator" || client === "editor" ? client : "api" };
};

const hasFileExtension = (url: string): boolean => path.extname(url.split("?")[0] ?? "") !== "";

// One process, one port: health check, REST API, Socket.io and the built app.
export const buildServer = async (config: Config): Promise<FastifyInstance> => {
  const app = Fastify({ logger: { level: config.logLevel } });

  await ensureSeeded(config.dataDir, SEED_DIR, app.log);
  const loaded = await loadActiveShow(config.dataDir, decorCatalog, app.log);
  const service = withActivity(createShowService({ dataDir: config.dataDir, decor: decorCatalog, log: app.log, loaded }), {
    dataDir: config.dataDir,
    log: app.log,
  });

  // Whoever sent a request is who its changes are logged as. After parsing: reading a body can lose the context.
  app.addHook("preHandler", (request, _reply, done) => asActor(actorOf(request.url, request.headers["x-client"]), done));

  const io: RealtimeServer = new Server(app.server, { serveClient: false });
  attachRealtime(io, service, { editorToken: config.editorToken });

  // Shared walk and wave signals move on the server, so every display shows the same value.
  const signalClock = setInterval(() => service.tickSignals(), SIGNAL_TICK_MS);
  signalClock.unref();

  const pictures = createPictures({ service, address: () => app.server.address(), executable: config.chromium, log: app.log });

  // Long-lived sockets would otherwise keep the HTTP server from closing. Closing the transports
  // (rather than disconnecting sockets) tells displays to reconnect on their own once we are back.
  app.addHook("preClose", async () => {
    clearInterval(signalClock);
    io.engine.close();
    await pictures.close();
    await service.flush();
  });

  app.get("/health", async () => ({
    status: service.loaded() ? "ok" : "degraded",
    protocol: PROTOCOL_VERSION,
    show: service.loaded()?.show.id ?? null,
    state: service.loaded() ? service.state() : null,
    displays: countDisplays(io),
  }));

  const generation = createGeneration({ service, dataDir: config.dataDir, log: app.log });
  const readyMade = createReadyMade({ service, seedDir: SEED_DIR, decor: decorCatalog, log: app.log });
  const assistant = config.ai ? createAssistant({ service, pictures, ...config.ai, log: app.log }) : undefined;
  registerApi(app, service, generation, readyMade, io, { editorToken: config.editorToken, publicUrl: config.publicUrl, assistant });
  registerMcp(app, { service, generation, readyMade, pictures, connected: () => connectedDisplayIds(io) }, { editorToken: config.editorToken });

  // Show assets. Uploads can be SVG, so the files are sandboxed: opened directly they cannot run scripts.
  // The folder is looked up per request because the active show can change.
  await app.register(fastifyStatic, { root: config.dataDir, serve: false });
  app.get("/media/:name", (request, reply) => {
    const params = MediaParams.safeParse(request.params);
    const showId = service.loaded()?.show.id;
    if (!params.success || !showId) return reply.code(404).send({ error: "Not found" });
    return reply
      .header("cache-control", "no-cache")
      .header("content-security-policy", "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'")
      .header("x-content-type-options", "nosniff")
      .sendFile(params.data.name, assetsDir(config.dataDir, showId), { cacheControl: false });
  });

  if (existsSync(path.join(config.appDist, "index.html"))) {
    await app.register(fastifyStatic, {
      root: config.appDist,
      decorateReply: false,
      setHeaders: (reply, filePath) => {
        reply.header(
          "cache-control",
          filePath.includes(`${path.sep}assets${path.sep}`) ? "public, max-age=31536000, immutable" : "no-cache",
        );
      },
    });
  } else {
    app.log.warn({ appDist: config.appDist }, "App build not found; run `pnpm build`. Serving the API only.");
  }

  // Client-side routes (/d/bridge-1, /gallery) get the app shell; missing files and API paths stay 404.
  app.setNotFoundHandler((request, reply) => {
    const wantsAppShell =
      request.method === "GET" &&
      !request.url.startsWith("/api/") &&
      !hasFileExtension(request.url) &&
      existsSync(path.join(config.appDist, "index.html"));

    if (wantsAppShell) return reply.header("cache-control", "no-cache").sendFile("index.html", config.appDist, { cacheControl: false });
    return reply.code(404).send({ error: "Not found" });
  });

  return app;
};
