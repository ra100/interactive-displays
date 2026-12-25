// What the service worker does with a request, kept apart from its events so it can be tested.

// Displays start from the saved app; the tools (/operator, /builder) are no use without the server.
export const isDisplayPath = (pathname: string): boolean => pathname === "/" || pathname === "/d" || pathname.startsWith("/d/");

interface Fallback {
  // Whether the answer is worth showing. A proxy in front of a stopped server answers too, with a 502.
  accept: (response: Response) => boolean;
  saved: () => Promise<Response | undefined>;
  // A server that vanished without closing its connections leaves requests hanging; don't wait for the browser's timeout.
  waitMs: number;
}

// The server's answer, or the saved copy when it fails or takes too long. With no copy it is whatever the network says.
export const networkFirst = async (network: Promise<Response>, { accept, saved, waitMs }: Fallback): Promise<Response> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), waitMs);
  });
  const answer = await Promise.race([network.catch(() => undefined), late]);
  clearTimeout(timer);
  if (answer && accept(answer)) return answer;
  return (await saved()) ?? network;
};

// Browsers ask for video in ranges, and a cache only holds whole files: cut the range out of the saved one.
export const rangeOf = async (whole: Response, range: string | null): Promise<Response> => {
  const wanted = /^bytes=(\d*)-(\d*)$/.exec(range ?? "");
  const [, from = "", to = ""] = wanted ?? [];
  if (!wanted || (from === "" && to === "")) return whole;
  const body = await whole.blob();
  // "bytes=-500" is the last 500 bytes.
  const start = from === "" ? Math.max(0, body.size - Number(to)) : Number(from);
  const end = from === "" || to === "" ? body.size - 1 : Math.min(Number(to), body.size - 1);
  const headers = new Headers(whole.headers);
  if (start > end) {
    headers.set("content-range", `bytes */${body.size}`);
    headers.delete("content-length");
    return new Response(null, { status: 416, headers });
  }
  headers.set("content-range", `bytes ${start}-${end}/${body.size}`);
  headers.set("content-length", String(end - start + 1));
  return new Response(body.slice(start, end + 1, body.type), { status: 206, headers });
};

type MediaCache = Pick<Cache, "match" | "put" | "delete" | "keys">;

// Files of screens shown earlier stay, so going back and forth does not download them again, up to this many.
export const MEDIA_KEPT = 20;

// Saves the files of the screen a display shows. The server is asked every time, because a file can be replaced
// under the same name, but one that has not changed is not sent again.
export const keepMedia = async (cache: MediaCache, urls: string[], fetchFile: typeof fetch): Promise<void> => {
  const others = async () => (await cache.keys()).filter(({ url }) => !urls.includes(new URL(url).pathname));

  for (const url of urls) {
    const etag = (await cache.match(url))?.headers.get("etag");
    const response = await fetchFile(url, etag ? { headers: { "if-none-match": etag } } : {}).catch(() => undefined);
    if (response?.status === 404) await cache.delete(url);
    if (response?.status !== 200) continue;
    const again = response.clone();
    try {
      await cache.put(url, response);
    } catch {
      // The disk allowance is full: what is on the display now matters more than what was.
      for (const other of await others()) await cache.delete(other);
      await cache.put(url, again).catch(() => undefined);
    }
  }

  const old = await others();
  for (const other of old.slice(0, Math.max(0, old.length + urls.length - MEDIA_KEPT))) await cache.delete(other);
};
