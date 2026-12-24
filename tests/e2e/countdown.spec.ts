import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { createManagedServer } from "./support/server.ts";

// These change the demo show's signals and state, so they run on their own server. With SHOWCASE=countdown they
// also write the screenshots in docs/showcase/countdown.
const capturing = process.env["SHOWCASE"] === "countdown";
const shoot = async (page: Page, name: string) => {
  if (!capturing) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join("docs", "showcase", "countdown", `${name}.png`) });
};

test.describe("countdowns and the change log", () => {
  const server = createManagedServer(3019);
  test.use({ viewport: { width: 1440, height: 900 }, actionTimeout: 10_000 });
  test.beforeAll(server.start);
  test.afterAll(server.stop);

  const post = async (route: string, body: unknown) => {
    const response = await fetch(`${server.url}${route}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-client": "editor" },
      body: JSON.stringify(body),
    });
    expect(response.ok).toBe(true);
  };

  test("arms the auto-destruct on a panel, and zero runs the hull breach", async ({ page, browser }) => {
    test.setTimeout(60_000);
    await page.goto(`${server.url}/builder`);
    await page.getByRole("button", { name: "Signals" }).click();
    const dialog = page.getByRole("dialog", { name: "Signals" });
    await dialog.getByRole("button", { name: "Add signal" }).click();
    await dialog.getByLabel("Name").fill("Auto-destruct");
    await dialog.getByLabel("Id", { exact: true }).fill("destruct");
    await dialog.getByLabel(/^Value/).selectOption({ label: "Counts down" });
    await dialog.getByLabel("Seconds").fill("14");
    await dialog.getByLabel("Seconds").press("Enter");
    await dialog.getByLabel("At zero").selectOption({ label: "Run cue: Hull breach" });
    await shoot(page, "1-signal");
    await dialog.getByRole("button", { name: "Save signals" }).click();
    await expect(dialog).toHaveCount(0);

    const { screen } = (await (await fetch(`${server.url}/api/screens/engineering`)).json()) as { screen: { revision: number } };
    const timer = { type: "widget", id: "destruct-timer", kind: "countdown", props: { label: "AUTO-DESTRUCT" }, bind: { seconds: { signal: "destruct" } } };
    await post("/api/screens/engineering/ops", {
      baseRevision: screen.revision,
      ops: [
        { op: "replace", id: "core-trace", node: timer },
        { op: "update", id: "sys-life", props: { label: "Arm destruct", tone: "danger" } },
        { op: "set", id: "sys-life", actions: [{ do: "countdown", signal: "destruct", command: "start" }] },
      ],
    });
    await post("/api/screens/engineering/publish", {});

    const display = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await display.goto(`${server.url}/d/engineering-1`);
    const countdown = display.locator('[data-node-id="destruct-timer"]');
    await expect(countdown).toContainText("00:14");
    await page.goto(`${server.url}/operator`);
    const control = page.getByRole("listitem", { name: "Auto-destruct" });
    await expect(control).toContainText("00:14");

    await display.getByRole("button", { name: "Arm destruct" }).click();
    await expect(countdown).toContainText("00:12");
    await control.getByRole("button", { name: "Hold" }).click();
    await expect(control.getByRole("button", { name: "Start" })).toBeVisible();
    const held = await countdown.innerText();
    await display.waitForTimeout(1500);
    expect(await countdown.innerText()).toBe(held);
    await control.scrollIntoViewIfNeeded();
    await control.getByRole("button", { name: "Start" }).click();
    await expect(countdown).toContainText("00:09");
    await shoot(display, "2-display");
    await shoot(page, "3-operator");

    await expect(display.locator(".screen")).toHaveAttribute("data-effect", "damaged", { timeout: 15_000 });
    await expect(countdown).toContainText("00:00");
    await expect(control.getByRole("button", { name: "Start" })).toBeVisible();

    await page.getByRole("button", { name: "What changed" }).click();
    const changes = page.getByRole("list", { name: "Changes, newest first" }).getByRole("listitem");
    await expect(changes.first()).toContainText(/By itself.*Ran cue “Hull breach”/);
    await expect(changes.filter({ hasText: "Used “Arm destruct”: ran a countdown" })).toContainText("Engineering");
    await expect(changes.filter({ hasText: "Countdown Auto-destruct: hold" })).toContainText("Operator");
    await expect(changes.filter({ hasText: "Changed the signals" })).toContainText("Editor");
    await changes.first().scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: "Hide what changed" }).evaluate((button) => button.scrollIntoView({ block: "start" }));
    await shoot(page, "4-changes");
    await display.close();
  });
});
