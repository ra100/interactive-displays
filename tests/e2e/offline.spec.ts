import { expect, type Page, test } from "@playwright/test";
import { createManagedServer } from "./support/server.ts";

// A display that is switched off and on while the server is away. Browsers allow this over HTTPS and, as here, on
// this machine itself.
const server = createManagedServer(3017);

test.afterEach(async () => {
  await server.stop();
});

const savedFiles = (page: Page) =>
  page.evaluate(async () => {
    const names = await caches.keys();
    const requests = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
    return requests.flat().map((request) => new URL(request.url).pathname);
  });

test("a display starts without the server, with its last screen, state and video, and comes back by itself", async ({ page, context }) => {
  await server.start();
  const put = await page.request.put(`${server.url}/api/displays/viewer-1`, { data: { screen: "viewscreen" } });
  expect(put.ok()).toBe(true);
  await page.goto(`${server.url}/d/viewer-1`);
  await expect(page.locator("video")).toBeVisible();
  await page.request.post(`${server.url}/api/state`, { data: { state: "red-alert" } });
  await expect(page.locator(".screen")).toHaveAttribute("data-state", "red-alert");
  const media = await page.locator("video").first().getAttribute("src");
  await expect.poll(() => savedFiles(page)).toEqual(expect.arrayContaining(["/index.html", media]));
  await server.stop();
  await page.close();

  const restarted = await context.newPage();
  await restarted.goto(`${server.url}/d/viewer-1`);
  await expect(restarted.locator(".screen")).toHaveAttribute("data-state", "red-alert");
  await expect(restarted.getByText("RECONNECTING")).toBeVisible();
  // The video plays from the saved copy, and can be wound, which asks for a range.
  const video = restarted.locator("video").first();
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThanOrEqual(2);
  const wound = await video.evaluate(async (element: HTMLVideoElement) => {
    const middle = element.duration / 2;
    const done = new Promise((resolve) => element.addEventListener("seeked", resolve, { once: true }));
    element.currentTime = middle;
    await done;
    return element.error === null && element.currentTime >= middle;
  });
  expect(wound).toBe(true);
  // Every look's fonts were saved; loading one that was not fails.
  const fonts = await restarted.evaluate(async () => (await Promise.all([...document.fonts].map((font) => font.load()))).length);
  expect(fonts).toBeGreaterThan(0);

  await server.start();
  await expect(restarted.getByText("RECONNECTING")).toHaveCount(0, { timeout: 15_000 });
});

test("the tools are not served from the saved app", async ({ page }) => {
  await server.start();
  await page.goto(`${server.url}/d/viewer-1`);
  await expect.poll(() => savedFiles(page)).toContain("/index.html");
  await server.stop();
  await expect(page.goto(`${server.url}/operator`)).rejects.toThrow();
});
