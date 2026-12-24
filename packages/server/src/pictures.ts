import { existsSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { type DisplaySnapshot, findNode, PREVIEW_KEY, type Profile, type Screen } from "@interactive-displays/core";
import { themeManifests } from "@interactive-displays/themes/manifest";
import type { FastifyBaseLogger } from "fastify";
import type { Browser } from "playwright-core";
import { buildSnapshot } from "./realtime.ts";
import type { CommandResult, ShowService } from "./showService.ts";

// The longer side in CSS pixels: about the most a vision model looks at before it scales a picture down.
const LONG_SIDE = 1536;
// One part of a screen is drawn at this pixel ratio, so its small print can be read.
const CLOSE_UP_RATIO = 2;
const CLOSE_UP_MARGIN = 8;
const TIMEOUT_MS = 20_000;
// A browser costs memory a set server may need, so it goes away when nobody has asked for a while.
const IDLE_MS = 60_000;

const INSTALLED = [
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

const NO_BROWSER =
  "This server has no browser to draw screens with. Install Chrome or Chromium on it, point CHROMIUM_PATH at one, or run the Docker image built with DISPLAYS_TARGET=full";

export interface PictureOptions {
  // The show's current state, theme and values are used for whatever is left out.
  state?: string | undefined;
  theme?: { id: string; variant?: string | undefined } | undefined;
  // The shape of the display it is drawn on; the screen's own by default.
  aspect?: Profile["aspect"] | undefined;
  // Draws it at the size this display uses, rather than the show's.
  display?: string | undefined;
  // A close-up of one node.
  node?: string | undefined;
}

export interface Picture {
  png: Buffer;
  state: string;
}

export const viewportOf = (aspect: Profile["aspect"]): { width: number; height: number } => {
  const [across = 16, down = 9] = aspect.split(":").map(Number);
  const unit = LONG_SIDE / Math.max(across, down);
  return { width: Math.round(across * unit), height: Math.round(down * unit) };
};

// Draws a screen exactly as a display would, in a headless browser that opens the app's /preview page. The screen
// is handed over as a document, so it can be a draft or a change nobody has saved. Time stands still in it.
export const createPictures = ({
  service,
  address,
  executable,
  log,
}: {
  service: ShowService;
  // Where this server listens, once it does.
  address: () => AddressInfo | string | null;
  // CHROMIUM_PATH; otherwise an installed browser is looked for.
  executable?: string | undefined;
  log: Pick<FastifyBaseLogger, "info" | "warn" | "error">;
}) => {
  // Loaded on first use: most servers never draw a picture.
  const find = async (): Promise<string | undefined> => {
    if (executable) return existsSync(executable) ? executable : undefined;
    const installed = INSTALLED.find((each) => existsSync(each));
    if (installed) return installed;
    const { chromium } = await import("playwright-core");
    return existsSync(chromium.executablePath()) ? chromium.executablePath() : undefined;
  };

  let browser: Browser | undefined;
  let idle: NodeJS.Timeout | undefined;

  const closeBrowser = async (): Promise<void> => {
    clearTimeout(idle);
    const open = browser;
    browser = undefined;
    await open?.close().catch(() => undefined);
  };

  const openBrowser = async (executablePath: string): Promise<Browser> => {
    if (browser?.isConnected()) return browser;
    const { chromium } = await import("playwright-core");
    const launch = (chromiumSandbox: boolean) => chromium.launch({ executablePath, chromiumSandbox, timeout: TIMEOUT_MS });
    // Containers rarely allow the browser's sandbox. It only ever opens this server's own page.
    browser = await launch(true).catch(() => launch(false));
    log.info({ executablePath }, "Started a browser to draw screens");
    return browser;
  };

  const draw = async (executablePath: string, snapshot: DisplaySnapshot, aspect: Profile["aspect"], node?: string): Promise<Buffer | undefined> => {
    const listening = address();
    if (!listening || typeof listening === "string") throw new Error("The server is not listening yet");
    const host = ["0.0.0.0", "::"].includes(listening.address) ? "127.0.0.1" : listening.family === "IPv6" ? `[${listening.address}]` : listening.address;
    const origin = `http://${host}:${listening.port}`;
    const context = await (await openBrowser(executablePath)).newContext({
      viewport: viewportOf(aspect),
      deviceScaleFactor: node ? CLOSE_UP_RATIO : 1,
    });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(TIMEOUT_MS);
      // A screen's content must not make the server call anyone else.
      await page.route((url) => url.origin !== origin, (route) => route.abort());
      await page.addInitScript({ content: `globalThis[${JSON.stringify(PREVIEW_KEY)}] = ${JSON.stringify(snapshot)};` });
      await page.goto(`${origin}/preview`);
      await page.waitForSelector("[data-preview-ready]");
      if (!node) return await page.screenshot();
      const box = await page.locator(`[data-node-id="${node}"]`).first().boundingBox({ timeout: 1000 }).catch(() => null);
      if (!box || box.width < 1 || box.height < 1) return undefined;
      const { width, height } = viewportOf(aspect);
      const x = Math.max(0, box.x - CLOSE_UP_MARGIN);
      const y = Math.max(0, box.y - CLOSE_UP_MARGIN);
      const clip = {
        x,
        y,
        width: Math.min(width, box.x + box.width + CLOSE_UP_MARGIN) - x,
        height: Math.min(height, box.y + box.height + CLOSE_UP_MARGIN) - y,
      };
      return clip.width > 0 && clip.height > 0 ? await page.screenshot({ clip }) : undefined;
    } finally {
      await context.close().catch(() => undefined);
    }
  };

  const take = async (screen: Screen, options: PictureOptions = {}): Promise<CommandResult<Picture>> => {
    const show = service.loaded()?.show;
    const snapshot = buildSnapshot(service, options.display ?? "");
    if (!show || !snapshot) return { ok: false, status: 503, message: "The server has no active show" };
    const { state = snapshot.state, theme = show.theme, display, node, aspect = screen.profile.aspect } = options;
    if (!show.states.some((each) => each.id === state)) return { ok: false, status: 404, message: `The show has no state "${state}"` };
    const manifest = themeManifests.get(theme.id);
    if (!manifest) return { ok: false, status: 404, message: `There is no theme "${theme.id}"` };
    if (theme.variant !== undefined && !Object.hasOwn(manifest.variants, theme.variant)) {
      return { ok: false, status: 404, message: `Theme "${theme.id}" has no variant "${theme.variant}"` };
    }
    if (display !== undefined && !show.displays.some((each) => each.id === display)) {
      return { ok: false, status: 404, message: `There is no display "${display}"` };
    }
    if (node !== undefined && !findNode(screen.root, node)) return { ok: false, status: 404, message: `There is no node "${node}" on this screen` };

    const executablePath = await find();
    if (!executablePath) return { ok: false, status: 503, message: NO_BROWSER };
    try {
      const png = await draw(executablePath, { ...snapshot, show: { ...snapshot.show, theme }, state, screen }, aspect, node);
      if (!png) return { ok: false, status: 409, message: `Node "${node}" cannot be seen in the ${state} state` };
      return { ok: true, value: { png, state } };
    } catch (error) {
      log.error({ err: error, screen: screen.id }, "Could not draw a screen");
      return { ok: false, status: 503, message: "The screen could not be drawn; see the server log" };
    }
  };

  // One at a time: each is a whole page, and the displays come first.
  let queue: Promise<unknown> = Promise.resolve();

  return {
    available: async (): Promise<boolean> => (await find()) !== undefined,

    take: (screen: Screen, options?: PictureOptions): Promise<CommandResult<Picture>> => {
      const taken = queue.then(async () => {
        clearTimeout(idle);
        const result = await take(screen, options);
        idle = setTimeout(() => void closeBrowser(), IDLE_MS).unref();
        return result;
      });
      queue = taken.catch(() => undefined);
      return taken;
    },

    close: async (): Promise<void> => {
      await queue;
      await closeBrowser();
    },
  };
};

export type Pictures = ReturnType<typeof createPictures>;
