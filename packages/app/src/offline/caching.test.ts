// Requests and responses come from Node here; jsdom would mix in its own Blob, which they do not know.
// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { isDisplayPath, keepMedia, MEDIA_KEPT, networkFirst, rangeOf } from "./caching.ts";

const saved = async () => new Response("saved");
const accept = (response: Response) => response.ok;
const textOf = async (response: Promise<Response>) => (await response).text();

describe("networkFirst", () => {
  it("prefers the server", async () => {
    expect(await textOf(networkFirst(Promise.resolve(new Response("live")), { accept, saved, waitMs: 50 }))).toBe("live");
  });

  it("uses the saved copy when the server is gone, answers with an error, or hangs", async () => {
    const hanging = new Promise<Response>(() => undefined);
    for (const network of [Promise.reject(new TypeError("offline")), Promise.resolve(new Response("bad gateway", { status: 502 })), hanging]) {
      expect(await textOf(networkFirst(network, { accept, saved, waitMs: 5 }))).toBe("saved");
    }
  });

  it("gives the network's answer, however late, when nothing is saved", async () => {
    const slow = new Promise<Response>((resolve) => setTimeout(() => resolve(new Response("slow")), 20));
    const none = async () => undefined;
    expect(await textOf(networkFirst(slow, { accept, saved: none, waitMs: 1 }))).toBe("slow");
    await expect(networkFirst(Promise.reject(new TypeError("offline")), { accept, saved: none, waitMs: 1 })).rejects.toThrow("offline");
  });
});

describe("rangeOf", () => {
  const file = () => new Response("0123456789", { headers: { "content-type": "video/webm", etag: "x" } });

  it.each([
    ["bytes=0-", "0123456789", "bytes 0-9/10"],
    ["bytes=2-4", "234", "bytes 2-4/10"],
    ["bytes=8-99", "89", "bytes 8-9/10"],
    ["bytes=-3", "789", "bytes 7-9/10"],
  ])("cuts %s", async (range, text, contentRange) => {
    const part = await rangeOf(file(), range);
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe(contentRange);
    expect(part.headers.get("content-length")).toBe(String(text.length));
    expect(part.headers.get("content-type")).toBe("video/webm");
    expect(await part.text()).toBe(text);
  });

  it("gives the whole file without a range, and refuses one past the end", async () => {
    expect((await rangeOf(file(), null)).status).toBe(200);
    expect((await rangeOf(file(), "bytes=10-")).status).toBe(416);
  });
});

describe("keepMedia", () => {
  const fakeCache = () => {
    const files = new Map<string, Response>();
    return {
      files,
      match: async (url: RequestInfo | URL) => files.get(String(url))?.clone(),
      put: vi.fn(async (url: RequestInfo | URL, response: Response) => {
        files.set(String(url), response);
      }),
      delete: async (key: RequestInfo | URL) => files.delete(key instanceof Request ? new URL(key.url).pathname : String(key)),
      keys: async () => [...files.keys()].map((url) => new Request(`http://set${url}`)),
    };
  };
  const server = (etag: string) =>
    vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
      new Headers(init?.headers).get("if-none-match") === etag ? new Response(null, { status: 304 }) : new Response("file", { headers: { etag } }),
    );

  it("saves a file once, and again when it was replaced", async () => {
    const cache = fakeCache();
    await keepMedia(cache, ["/media/a.png"], server("1"));
    await keepMedia(cache, ["/media/a.png"], server("1"));
    expect(cache.put).toHaveBeenCalledTimes(1);
    await keepMedia(cache, ["/media/a.png"], server("2"));
    expect(cache.put).toHaveBeenCalledTimes(2);
  });

  it("keeps what it has when the server is gone, and drops a file that was deleted", async () => {
    const cache = fakeCache();
    await keepMedia(cache, ["/media/a.png"], server("1"));
    await keepMedia(cache, ["/media/a.png"], () => Promise.reject(new TypeError("offline")));
    expect(cache.files.size).toBe(1);
    await keepMedia(cache, ["/media/a.png"], async () => new Response(null, { status: 404 }));
    expect(cache.files.size).toBe(0);
  });

  it("makes room by dropping files of other screens when the disk is full", async () => {
    const cache = fakeCache();
    await keepMedia(cache, ["/media/old.webm"], server("1"));
    cache.put.mockRejectedValueOnce(new DOMException("full", "QuotaExceededError"));
    await keepMedia(cache, ["/media/new.webm"], server("1"));
    expect([...cache.files.keys()]).toEqual(["/media/new.webm"]);
  });

  it("keeps a limited number of files, the oldest going first", async () => {
    const cache = fakeCache();
    for (let index = 0; index < MEDIA_KEPT + 2; index += 1) await keepMedia(cache, [`/media/${index}.png`], server("1"));
    expect(cache.files.size).toBe(MEDIA_KEPT);
    expect(cache.files.has("/media/1.png")).toBe(false);
    expect(cache.files.has("/media/2.png")).toBe(true);
  });
});

it("knows the pages a display opens from the tools", () => {
  expect(["/", "/d", "/d/bridge-1"].every(isDisplayPath)).toBe(true);
  expect(["/operator", "/builder", "/docs"].some(isDisplayPath)).toBe(false);
});
