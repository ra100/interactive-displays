import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { createManagedServer } from "./support/server.ts";

// Switching shows changes every display, so these run on their own server. With SHOWCASE=shows they also write the
// screenshots in docs/showcase/shows.
const capturing = process.env["SHOWCASE"] === "shows";
const shoot = async (page: Page, name: string) => {
  if (!capturing) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join("docs", "showcase", "shows", `${name}.png`) });
};

test.describe("several shows and timed cues", () => {
  const server = createManagedServer(3018);
  test.use({ viewport: { width: 1440, height: 900 } });
  test.beforeAll(server.start);
  test.afterAll(server.stop);

  test("moves a show between machines as a file and switches every display to it", async ({ page, browser }, testInfo) => {
    const display = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await display.goto(`${server.url}/d/test`);
    await expect(display.getByRole("heading", { name: /bridge operations/i })).toBeVisible();

    await page.goto(`${server.url}/builder`);
    const name = await page.getByRole("heading", { level: 1 }).innerText();
    await page.getByRole("button", { name: "Shows" }).click();
    const dialog = page.getByRole("dialog", { name: "Shows" });
    const download = page.waitForEvent("download");
    await dialog.getByRole("listitem", { name }).getByRole("link", { name: "Download" }).click();
    const file = testInfo.outputPath((await download).suggestedFilename());
    await (await download).saveAs(file);

    await dialog.getByLabel("Import a show file").setInputFiles(file);
    await expect(dialog.getByRole("status")).toContainText("Imported");
    await dialog.getByLabel("New show name").fill("Night shoot");
    await dialog.getByRole("button", { name: "Create empty show" }).click();
    await expect(dialog.getByRole("listitem")).toHaveCount(3);
    await shoot(page, "1-shows");

    await dialog.getByRole("listitem", { name: "Night shoot" }).getByRole("button", { name: "Switch to" }).click();
    await shoot(page, "2-switch");
    await page.getByRole("button", { name: "Switch", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Night shoot");
    await expect(display.getByText("NO SCREEN ASSIGNED")).toBeVisible();
    await expect(page.getByText("This show has no screens yet")).toBeVisible();

    await page.getByRole("button", { name: "Shows" }).click();
    await dialog.getByRole("listitem", { name: /\(imported\)$/ }).getByRole("button", { name: "Switch to" }).click();
    await page.getByRole("button", { name: "Switch", exact: true }).click();
    await expect(display.getByRole("heading", { name: /bridge operations/i })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/\(imported\)$/);
    await display.close();
  });

  test("plays timed cues from one GO, and holds them", async ({ page, browser }) => {
    const display = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await display.goto(`${server.url}/d/test`);
    const screen = display.locator(".screen");
    await expect(screen).toBeVisible();

    await page.goto(`${server.url}/operator`);
    const cues = page.getByRole("region", { name: "Cues" });
    const follow = async (cue: string, seconds: string) => {
      const field = cues.getByLabel(`Seconds after ${cue} until the next cue`);
      const saved = page.waitForResponse((response) => response.url().endsWith("/api/show/cues") && response.ok());
      await field.fill(seconds);
      await field.press("Enter");
      await saved;
    };
    await follow("Top of scene", "1");
    await follow("Contact", "30");
    await cues.getByRole("button", { name: "GO", exact: true }).click();
    // The second cue comes by itself and starts the wait for the third.
    await expect(screen).toHaveAttribute("data-effect", "warning", { timeout: 5000 });
    await expect(cues.getByRole("timer")).toContainText(/in \d+ s/);
    await shoot(page, "3-timed-cues");
    await cues.getByRole("button", { name: "Hold" }).click();
    await expect(cues.getByRole("timer")).toHaveCount(0);
    await expect(cues.locator("#go-next")).toContainText("First hit");
    await cues.getByRole("button", { name: "GO", exact: true }).click();
    await expect(screen).toHaveAttribute("data-effect", "alert");
    await display.close();
  });
});
