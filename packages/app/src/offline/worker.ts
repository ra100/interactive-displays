import { isDisplayPath, keepMedia, networkFirst, rangeOf } from "./caching.ts";

// The service worker: lets a display start with no server, from the app and the media it saved while there was one.
// Browsers run it only over HTTPS (or on localhost). Built as /sw.js; vite.config.ts fills in the two constants.
declare const __OFFLINE_FILES__: string[];
declare const __OFFLINE_VERSION__: string;

// The DOM library does not describe the inside of a service worker; this is the part used here.
interface WorkerEvent extends Event {
  waitUntil: (work: Promise<unknown>) => void;
}
interface WorkerScope {
  addEventListener: ((type: "install" | "activate", listener: (event: WorkerEvent) => void) => void) &
    ((type: "message", listener: (event: WorkerEvent & { data: unknown }) => void) => void) &
    ((type: "fetch", listener: (event: WorkerEvent & { request: Request; respondWith: (response: Promise<Response>) => void }) => void) => void);
  skipWaiting: () => Promise<void>;
  clients: { claim: () => Promise<void> };
  location: Location;
}
const worker = globalThis as unknown as WorkerScope;

// One cache per build, filled in one go, so the saved page never points at files of another build.
const FILES = __OFFLINE_FILES__;
const APP_CACHE = `app-${__OFFLINE_VERSION__}`;
const MEDIA_CACHE = "media";
const WAIT_MS = 3000;

worker.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => worker.skipWaiting()),
  );
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== APP_CACHE && name !== MEDIA_CACHE).map((name) => caches.delete(name))))
      .then(() => worker.clients.claim()),
  );
});

const savedFile = async (path: string) => (await caches.open(APP_CACHE)).match(path, { ignoreVary: true });

const savedMedia = async (request: Request) => {
  const whole = await (await caches.open(MEDIA_CACHE)).match(new URL(request.url).pathname);
  return whole ? rangeOf(whole, request.headers.get("range")) : undefined;
};

worker.addEventListener("fetch", (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== "GET" || origin !== worker.location.origin) return;

  if (request.mode === "navigate") {
    if (!isDisplayPath(pathname)) return;
    const accept = (response: Response) => response.ok || response.type === "opaqueredirect";
    event.respondWith(networkFirst(fetch(request), { accept, saved: () => savedFile("/index.html"), waitMs: WAIT_MS }));
  } else if (pathname.startsWith("/media/")) {
    const accept = (response: Response) => response.status < 500;
    event.respondWith(networkFirst(fetch(request), { accept, saved: () => savedMedia(request), waitMs: WAIT_MS }));
  } else if (FILES.includes(pathname)) {
    // Their names carry a hash of what is in them, so a saved one is never out of date.
    event.respondWith(savedFile(pathname).then((saved) => saved ?? fetch(request)));
  }
});

// The display names the files its screen uses (see offline.ts). One list at a time, so none is fetched twice.
let keeping: Promise<unknown> = Promise.resolve();
worker.addEventListener("message", (event) => {
  const { data } = event;
  if (!Array.isArray(data)) return;
  const urls = data.filter((url): url is string => typeof url === "string" && url.startsWith("/media/"));
  keeping = keeping
    .then(async () => keepMedia(await caches.open(MEDIA_CACHE), urls, (...args) => fetch(...args)))
    .catch(() => undefined);
  event.waitUntil(keeping);
});
