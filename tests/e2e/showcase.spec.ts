import path from "node:path";
import { type APIRequestContext, type Browser, expect, type Page, test } from "@playwright/test";
import { createScreen, identify, setState } from "./support/api.ts";
import { startFakeClaude } from "./support/fakeClaude.ts";
import { mcpTool } from "./support/mcp.ts";
import { createManagedServer } from "./support/server.ts";

// Screenshots for the PR and docs/showcase. Run with: SHOWCASE=phase-1 pnpm test:e2e showcase
// Each phase captures what it added; earlier phases' images stay in their own folders.
const phase = process.env["SHOWCASE"];
const out = (name: string) => path.join("docs", "showcase", phase ?? "", `${name}.png`);

const shoot = async (page: Page, name: string, url: string, ready: RegExp | string) => {
  await page.goto(url);
  await expect(page.getByText(ready).first()).toBeVisible();
  // Let the self-hosted font settle before capturing.
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out(name) });
};

test.describe("showcase phase 1", () => {
  test.skip(phase !== "phase-1", "set SHOWCASE=phase-1 to capture screenshots");

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
  });

  test.afterEach(async ({ request }) => {
    await setState(request, "normal");
  });

  test("screens", async ({ page }) => {
    await shoot(page, "bridge-sidebar", "/d/test", /bridge operations/i);
    await shoot(page, "engineering-header-main", "/d/engineering-1", /main engineering/i);
    await shoot(page, "tactical-dashboard", "/d/tactical-1", /long range sensors/i);
    await shoot(page, "standby-canvas", "/d/corridor-1", /please stand by/i);
  });

  test("states", async ({ page, request }) => {
    for (const [state, text] of [
      ["yellow-alert", /shields up/i],
      ["red-alert", /battle stations/i],
      ["damaged", /hull breach/i],
    ] as const) {
      await setState(request, state);
      await shoot(page, `bridge-${state}`, "/d/test", text);
    }
    await setState(request, "red-alert");
    await shoot(page, "tactical-red-alert", "/d/tactical-1", /firing solution/i);
  });

  test("themes and variants", async ({ page }) => {
    await shoot(page, "bridge-base-theme", "/d/test?theme=base", /bridge operations/i);
    await shoot(page, "engineering-nemesis", "/d/engineering-1?variant=nemesis", /main engineering/i);
    await shoot(page, "tactical-picard", "/d/tactical-1?variant=picard", /long range sensors/i);
  });

  test("identify", async ({ page, request }) => {
    await page.goto("/d/engineering-1");
    await expect(page.getByText(/main engineering/i)).toBeVisible();
    await identify(request, "engineering-1");
    await expect(page.getByRole("alert")).toBeVisible();
    await page.screenshot({ path: out("identify") });
  });

  test("portrait", async ({ page }) => {
    await page.setViewportSize({ width: 540, height: 960 });
    await shoot(page, "bridge-9x16", "/d/test", /bridge operations/i);
  });

  test("gallery", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/gallery");
    await expect(page.locator(".frame").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // The gallery scrolls inside its own box; grow the viewport to fit it all in one image.
    const height = await page.locator(".gallery").evaluate((element) => element.scrollHeight);
    await page.setViewportSize({ width: 1280, height });
    await page.screenshot({ path: out("gallery") });
  });
});

// Displays that are on, so the operator console has live cards.
const openDisplays = async (browser: Browser, ids: string[]) =>
  Promise.all(
    ids.map(async (id) => {
      const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
      await page.goto(`/d/${id}`);
      await expect(page.locator(".screen")).toBeVisible();
      return page;
    }),
  );

// Tool pages scroll inside their own box; grow the viewport so one image shows all of it.
const shootTall = async (page: Page, name: string) => {
  await page.evaluate(() => document.fonts.ready);
  const height = await page.locator(".tool").evaluate((element) => element.scrollHeight);
  const width = page.viewportSize()?.width ?? 1280;
  await page.setViewportSize({ width, height });
  await page.screenshot({ path: out(name) });
};

const settle = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
};

test.describe("showcase phase 2", () => {
  test.skip(phase !== "phase-2", "set SHOWCASE=phase-2 to capture screenshots");

  test.afterEach(async ({ request }) => {
    await setState(request, "normal");
    await request.delete("/api/displays/test/preview");
    await request.delete("/api/screens/showcase-bridge");
  });

  test("operator console", async ({ browser, page }) => {
    const displays = await openDisplays(browser, ["test", "engineering-1", "tactical-1"]);
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto("/operator");
    await expect(page.getByRole("heading", { name: "Demo Show" })).toBeVisible();
    await page.getByRole("button", { name: /Yellow alert/ }).click();
    await expect(page.getByRole("button", { name: /Yellow alert/ })).toHaveAttribute("aria-pressed", "true");
    await shootTall(page, "operator-phone");

    await page.setViewportSize({ width: 1180, height: 820 });
    await page.getByRole("button", { name: /Red alert/ }).click();
    await settle(page);
    await page.screenshot({ path: out("operator-tablet") });
    await Promise.all(displays.map((display) => display.close()));
  });

  test("screen library", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/builder");
    await expect(page.getByRole("heading", { name: "Demo Show" })).toBeVisible();
    await expect(page.locator(".screen-card .thumbnail")).toHaveCount(5);
    await settle(page);
    await page.screenshot({ path: out("library") });

    await page.getByRole("button", { name: "New screen" }).click();
    await page.getByRole("dialog").getByLabel("Name").fill("Warp core");
    await page.getByRole("dialog").getByText("Header and main").click();
    await settle(page);
    await page.screenshot({ path: out("new-screen") });
  });

  test("editor", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/builder/bridge");
    await page.locator(".preview-stage").getByText("SENSOR SWEEP").click();
    await expect(page.locator(".selection-box")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: out("editor") });

    await page.getByLabel("State").selectOption("red-alert");
    await page.locator(".preview-stage").getByText("STAND DOWN").click();
    await page.getByRole("radio", { name: "Only in Red alert" }).click();
    await settle(page);
    await page.screenshot({ path: out("editor-per-state") });

    await page.getByLabel("State").selectOption("normal");
    await page.getByRole("radio", { name: "9:16" }).click();
    await page.getByLabel("Theme").selectOption("base");
    await page.getByRole("tab", { name: "Screen" }).click();
    await settle(page);
    await page.screenshot({ path: out("editor-portrait-base") });
  });

  test("canvas editing and assets", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/builder/standby");
    await page.locator(".preview-stage").getByText(/please stand by/i).click();
    await expect(page.locator(".selection-box__handle")).toHaveCount(4);
    await settle(page);
    await page.screenshot({ path: out("editor-canvas") });

    await page.goto("/builder/schematic");
    await page.getByRole("tree", { name: "Outline" }).getByRole("treeitem", { name: /Image/ }).click();
    await page.getByRole("tab", { name: "Assets" }).click();
    await settle(page);
    await page.screenshot({ path: out("editor-assets") });
  });

  test("history and send to display", async ({ page, request, browser }) => {
    const copy = await request.post("/api/screens/bridge/duplicate", { data: { id: "showcase-bridge", name: "Bridge (rehearsal)" } });
    expect(copy.ok()).toBe(true);
    for (const [revision, text] of [
      [0, "Bridge rehearsal"],
      [1, "Battle bridge"],
    ] as const) {
      const edit = await request.post("/api/screens/showcase-bridge/ops", {
        data: { baseRevision: revision, ops: [{ op: "update", id: "title", props: { text } }] },
      });
      expect(edit.ok()).toBe(true);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/builder/showcase-bridge");
    await page.getByRole("tab", { name: "History" }).click();
    const history = page.getByRole("tabpanel", { name: "History" });
    await history.getByRole("listitem").filter({ hasText: "Revision 1" }).getByRole("button", { name: "View" }).click();
    await expect(page.getByText("Viewing revision 1")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: out("editor-history") });
    await page.getByRole("button", { name: "Back to the draft" }).click();

    const [display] = await openDisplays(browser, ["test"]);
    await page.getByRole("button", { name: "Send to display" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Preview on Test display" }).click();
    await settle(page);
    await page.screenshot({ path: out("send-to-display") });
    await display?.setViewportSize({ width: 1280, height: 720 });
    await expect(display?.getByText("DRAFT PREVIEW") ?? page).toBeVisible();
    await display?.evaluate(() => document.fonts.ready);
    await display?.screenshot({ path: out("display-draft-preview") });
    await display?.close();
  });
});

test.describe("showcase phase 3", () => {
  test.skip(phase !== "phase-3", "set SHOWCASE=phase-3 to capture screenshots");

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
  });

  test.afterEach(async ({ request }) => {
    await setState(request, "normal");
    for (const [id, value] of [
      ["shields", 0],
      ["hull", 100],
    ] as const) {
      await request.put(`/api/signals/${id}/value`, { data: { value } });
    }
    await request.put("/api/displays/test", { data: { screen: null } });
  });

  test("live screens", async ({ page }) => {
    await shoot(page, "bridge-live", "/d/test", /bridge operations/i);
    await shoot(page, "engineering-live", "/d/engineering-1", /main engineering/i);
    await shoot(page, "tactical-live", "/d/tactical-1", /long range sensors/i);
    await shoot(page, "engineering-base-theme", "/d/engineering-1?theme=base", /main engineering/i);

    await page.goto("/d/viewscreen-1");
    await expect.poll(() => page.locator("video").evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(2);
    await page.screenshot({ path: out("viewscreen-video") });
  });

  test("controls on the displays", async ({ page }) => {
    await page.goto("/d/test");
    await page.getByRole("button", { name: /red alert/i }).click();
    await expect(page.getByRole("button", { name: /stand down/i })).toBeVisible();
    await settle(page);
    await page.screenshot({ path: out("bridge-red-alert-from-button") });
    await page.getByRole("button", { name: /stand down/i }).click();

    await page.getByRole("button", { name: /engineering/i }).click();
    await expect(page.getByRole("heading", { name: /main engineering/i })).toBeVisible();
    await page.getByRole("button", { name: /core eject/i }).click();
    await expect(page.locator(".screen")).toHaveAttribute("data-state", "damaged");
    await settle(page);
    await page.screenshot({ path: out("engineering-core-eject") });

    await page.getByRole("button", { name: /damage control/i }).click();
    await expect(page.getByRole("button", { name: /back/i })).toBeVisible();
    await settle(page);
    await page.screenshot({ path: out("schematic-with-back") });
  });

  test("operator live values", async ({ browser, page, request }) => {
    const displays = await openDisplays(browser, ["test", "engineering-1", "tactical-1", "viewscreen-1"]);
    await request.put("/api/signals/shields/value", { data: { value: 65 } });
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto("/operator");
    await expect(page.getByRole("slider", { name: "Shield strength" })).toHaveValue("65");
    await shootTall(page, "operator-phone-live");

    await page.setViewportSize({ width: 1280, height: 900 });
    await settle(page);
    await page.screenshot({ path: out("operator-tablet-live") });
    await Promise.all(displays.map((display) => display.close()));
  });

  test("editor live values and actions", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/builder/tactical");
    await page.getByRole("tree", { name: "Outline" }).getByRole("treeitem", { name: /Gauge · Strength/ }).click();
    await expect(page.getByRole("region", { name: "Live value" })).toBeVisible();
    await page.getByRole("region", { name: "Live value" }).scrollIntoViewIfNeeded();
    await settle(page);
    await page.screenshot({ path: out("editor-live-value") });

    await page.getByRole("tree", { name: "Outline" }).getByRole("treeitem", { name: /Button · Raise shields/ }).click();
    await page.getByRole("region", { name: "When used" }).scrollIntoViewIfNeeded();
    await settle(page);
    await page.screenshot({ path: out("editor-actions") });

    await page.goto("/builder");
    await page.getByRole("button", { name: "Signals" }).click();
    await page.getByRole("dialog").getByRole("option", { name: /Warp core output/ }).click();
    await settle(page);
    await page.screenshot({ path: out("signals-dialog") });
  });

  test("gallery", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/gallery");
    await expect(page.locator(".frame").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const height = await page.locator(".gallery").evaluate((element) => element.scrollHeight);
    await page.setViewportSize({ width: 1280, height });
    await page.screenshot({ path: out("gallery") });
  });
});

test.describe("showcase phase 4", () => {
  test.skip(phase !== "phase-4", "set SHOWCASE=phase-4 to capture screenshots");
  const DISPLAY = "showcase-generated";

  test.afterEach(async ({ request }) => {
    await setState(request, "normal");
    await request.put(`/api/displays/${DISPLAY}`, { data: { screen: null } });
    const response = await request.get("/api/screens");
    const { screens } = (await response.json()) as { screens: { id: string; tags: string[] }[] };
    for (const screen of screens.filter((each) => each.tags.includes("generated"))) await request.delete(`/api/screens/${screen.id}`);
  });

  const openDialog = async (page: Page, section: string, seed: number) => {
    await page.goto("/builder");
    await page.getByRole("button", { name: "Generate" }).click();
    const dialog = page.getByRole("dialog", { name: "Generate a screen" });
    await dialog.getByLabel("Section").selectOption({ label: section });
    await dialog.getByRole("textbox", { name: "Seed" }).fill(String(seed));
    await expect(dialog.locator(".thumbnail")).toHaveCount(3);
    return dialog;
  };

  // Generates take 1 of a section through the dialog and publishes it.
  const create = async (page: Page, section: string, seed: number, options: { aspect?: string; density?: string } = {}) => {
    const dialog = await openDialog(page, section, seed);
    if (options.aspect) await dialog.getByLabel("Aspect").selectOption(options.aspect);
    if (options.density) await dialog.getByLabel("Density").selectOption({ label: options.density });
    await dialog.getByRole("button", { name: "Create and edit" }).click();
    await expect(page.getByRole("button", { name: "Publish" })).toBeEnabled();
    const id = page.url().split("/").pop() ?? "";
    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    return id;
  };

  const onDisplay = async (page: Page, request: APIRequestContext, id: string, name: string, size = { width: 1280, height: 720 }) => {
    await request.put(`/api/displays/${DISPLAY}`, { data: { screen: id } });
    await page.setViewportSize(size);
    await page.goto(`/d/${DISPLAY}`);
    await expect(page.locator(".screen")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: out(name) });
  };

  test("generate dialog", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const dialog = await openDialog(page, "Engineering", 2024);
    await settle(page);
    await page.screenshot({ path: out("generate-dialog") });
    await dialog.getByLabel("Preview state").selectOption("red-alert");
    await dialog.getByRole("checkbox", { name: /screen for each system/ }).check();
    await settle(page);
    await page.screenshot({ path: out("generate-dialog-red-alert-suite") });
  });

  test("generated sections on a display", async ({ page, request }) => {
    for (const [section, seed] of [
      ["Engineering", 2024],
      ["Tactical", 7],
      ["Science", 31],
      ["Medical", 4242],
      ["Helm", 12],
      ["Operations", 5],
    ] as const) {
      await page.setViewportSize({ width: 1440, height: 900 });
      const id = await create(page, section, seed);
      await onDisplay(page, request, id, `display-${id}`);
    }
    await setState(request, "red-alert");
    await onDisplay(page, request, "engineering-2", "display-engineering-red-alert");
    await onDisplay(page, request, "medical", "display-medical-red-alert");
  });

  test("densities, portrait and another theme", async ({ page, request }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const sparse = await create(page, "Security", 3, { density: "Sparse" });
    await onDisplay(page, request, sparse, "display-security-sparse");
    const dense = await create(page, "Communications", 3, { density: "Dense" });
    await onDisplay(page, request, dense, "display-communications-dense");
    await page.setViewportSize({ width: 1440, height: 900 });
    const portrait = await create(page, "Environmental", 8, { aspect: "9:16" });
    await onDisplay(page, request, portrait, "display-environmental-9x16", { width: 540, height: 960 });
    await request.put(`/api/displays/${DISPLAY}`, { data: { screen: dense } });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`/d/${DISPLAY}?theme=base`);
    await settle(page);
    await page.screenshot({ path: out("display-communications-base-theme") });
  });

  test("editor: regenerate, reroll and placeholders", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const dialog = await openDialog(page, "Science", 31);
    await dialog.getByRole("button", { name: "Create and edit" }).click();
    await expect(page.getByRole("button", { name: "Regenerate", exact: true })).toBeVisible();
    const outline = page.getByRole("tree", { name: "Outline" });
    await outline.getByRole("treeitem", { name: /^Title · / }).first().click();
    await page.getByRole("tabpanel", { name: "Selection" }).getByRole("checkbox", { name: /Locked/ }).check();
    await page.getByRole("button", { name: "Regenerate", exact: true }).click();
    await expect(page.getByText(/Regenerated everything that is not locked/)).toBeVisible();
    await settle(page);
    await page.screenshot({ path: out("editor-regenerated") });

    // A panel heading, then Esc to select the panel that holds it.
    await page.locator(".preview-stage h2").first().click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Reroll" })).toBeVisible();
    await settle(page);
    await page.screenshot({ path: out("editor-reroll") });

    await page.getByRole("button", { name: /Placeholder/ }).click();
    await settle(page);
    await page.screenshot({ path: out("editor-placeholder") });
  });
});

test.describe("showcase phase 5", () => {
  test.skip(phase !== "phase-5", "set SHOWCASE=phase-5 to capture screenshots");
  const DISPLAY = "showcase-ai";

  test.afterEach(async ({ request }) => {
    await request.put("/api/show/settings", { data: { aiPublish: false, aiLiveControl: false } });
    await request.put(`/api/displays/${DISPLAY}`, { data: { screen: null } });
    for (const id of ["mcp-tactical", "shuttle-bay"]) await request.delete(`/api/screens/${id}`);
  });

  const onDisplay = async (page: Page, url: string, name: string) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(url);
    await expect(page.locator(".screen")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: out(name) });
  };

  test("an MCP client designs a screen while the editor watches", async ({ page, request }) => {
    await mcpTool(request, "generate_screen", { section: "trek/tactical", id: "mcp-tactical", seed: 7 });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/builder/mcp-tactical");
    await expect(page.getByRole("heading", { name: "Tactical", level: 1, exact: true })).toBeVisible();
    const { revision } = (await mcpTool(request, "get_screen", { id: "mcp-tactical", format: "json" })).data as { revision: number };
    await mcpTool(request, "apply_ops", {
      id: "mcp-tactical",
      baseRevision: revision,
      ops: [
        { op: "update", id: "title", props: { text: "PHASER CONTROL" } },
        { op: "meta", name: "Phaser control" },
      ],
    });
    await expect(page.locator(".preview-stage").getByText("PHASER CONTROL")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: out("editor-mcp-live") });

    await page.goto("/operator");
    await page.getByRole("switch", { name: /AI may publish/ }).click();
    await expect(page.getByRole("switch", { name: /AI may publish/ })).toBeChecked();
    const switches = page.locator(".show-switches");
    await switches.scrollIntoViewIfNeeded();
    await settle(page);
    await switches.screenshot({ path: out("operator-ai-switches") });

    await mcpTool(request, "publish_screen", { id: "mcp-tactical" });
    await request.put(`/api/displays/${DISPLAY}`, { data: { screen: "mcp-tactical" } });
    await onDisplay(page, `/d/${DISPLAY}`, "display-mcp-tactical");
  });

  test("an MCP client writes a new section recipe and generates from it", async ({ page, request }) => {
    const helm = ((await mcpTool(request, "list_recipes", { section: "trek/helm" })).data as { recipe: Record<string, unknown> }).recipe;
    const shuttleBay = {
      ...helm,
      id: "shuttle-bay",
      label: "Shuttle bay",
      description: "Launch control for the shuttle bay: doors, tractor beam and craft status.",
      code: "SHB",
      titles: ["SHUTTLE BAY 2", "FLIGHT DECK OPERATIONS"],
      nav: ["BAY DOORS", "TRACTOR", "CRAFT", "ATMOSPHERE", "LOGS"],
      status: ["BAY DOORS SEALED · ATMOSPHERE NOMINAL", "SHUTTLE GALILEO CLEARED FOR LAUNCH"],
      systems: [
        {
          id: "doors",
          label: "BAY DOORS",
          metrics: [
            { id: "aperture", label: "APERTURE", unit: "%", range: [0, 5], alertRange: [60, 100] },
            { id: "field", label: "FORCE FIELD", unit: "%", range: [96, 100], alertRange: [40, 70] },
          ],
          actions: [{ label: "OPEN DOORS" }, { label: "SEAL BAY", danger: true }],
          notes: ["Annular force field holding atmosphere"],
        },
        {
          id: "tractor",
          label: "TRACTOR BEAM",
          metrics: [
            { id: "lock", label: "BEAM LOCK", unit: "%", range: [80, 100], prefer: ["gauge"] },
            { id: "range", label: "RANGE", unit: "km", range: [0, 4], precision: 1, prefer: ["readout"] },
          ],
          actions: [{ label: "ENGAGE BEAM" }, { label: "RELEASE" }],
        },
        {
          id: "craft",
          label: "CRAFT STATUS",
          metrics: [
            { id: "fuel", label: "DEUTERIUM", unit: "%", range: [70, 95], prefer: ["gauge"] },
            { id: "hull", label: "HULL", unit: "%", range: [92, 100] },
            { id: "crew", label: "CREW ABOARD", range: [2, 6], precision: 0, prefer: ["readout"] },
          ],
          actions: [{ label: "PREFLIGHT" }],
        },
      ],
      blocks: { prefer: [], avoid: [] },
      alert: { banner: true, emphasise: ["aperture", "field"], status: ["BAY DOORS OPEN · FORCE FIELD FAILING"] },
      tags: ["shuttle", "launch", "flight deck"],
    };
    expect((await mcpTool(request, "save_recipe", { recipe: shuttleBay })).data).toEqual({ section: "trek/shuttle-bay" });
    await mcpTool(request, "generate_screen", { section: "trek/shuttle-bay", seed: 2, archetype: "sidebar" });
    await request.post("/api/screens/shuttle-bay/publish", { data: {} });
    await request.put(`/api/displays/${DISPLAY}`, { data: { screen: "shuttle-bay" } });
    await onDisplay(page, `/d/${DISPLAY}`, "display-mcp-shuttle-bay");
    await setState(request, "red-alert");
    await onDisplay(page, `/d/${DISPLAY}`, "display-mcp-shuttle-bay-red-alert");
    await setState(request, "normal");
  });

  test.describe("Fill with AI", () => {
    const fake = { close: async () => {} };
    const server = createManagedServer(3016, { ANTHROPIC_API_KEY: "showcase", ANTHROPIC_BASE_URL: "http://127.0.0.1:3017" });

    test.beforeAll(async () => {
      fake.close = (await startFakeClaude(3017)).close;
      await server.start();
    });

    test.afterAll(async () => {
      await server.stop();
      await fake.close();
    });

    test("fill a screen from a brief", async ({ page, request }) => {
      await createScreen(request, "torpedo", "Torpedo", server.url);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${server.url}/builder/torpedo`);
      await page.getByRole("button", { name: "Fill with AI" }).click();
      const dialog = page.getByRole("dialog", { name: "Fill with AI" });
      await dialog.getByLabel("What should change?").fill("Make this the torpedo bay: each tube's status and the firing spread");
      await settle(page);
      await page.screenshot({ path: out("fill-brief") });
      await dialog.getByRole("button", { name: "Ask" }).click();
      await expect(dialog.getByRole("button", { name: "Apply" })).toBeVisible();
      await settle(page);
      await page.screenshot({ path: out("fill-proposal") });
      await dialog.getByRole("button", { name: "Apply" }).click();
      await expect(page.getByText("Saved", { exact: true })).toBeVisible();
      await settle(page);
      await page.screenshot({ path: out("fill-applied") });
    });
  });
});

test.describe("showcase phase 6", () => {
  test.skip(phase !== "phase-6", "set SHOWCASE=phase-6 to capture screenshots");

  const DISPLAY = "showcase-looks";
  // The set's panels: 4K, seen from a few metres.
  const K4 = { width: 3840, height: 2160 };

  const look = async (request: APIRequestContext, theme: { id: string; variant?: string }, scale = 0.7) => {
    expect((await request.put("/api/show/theme", { data: theme })).ok()).toBe(true);
    expect((await request.put("/api/show/scale", { data: { scale } })).ok()).toBe(true);
  };

  test.afterEach(async ({ request }) => {
    await look(request, { id: "lcars" });
    await setState(request, "normal");
    await request.post("/api/cues/reset");
    await request.put("/api/displays/corridor-1", { data: { screen: "standby" } });
    await request.put(`/api/displays/${DISPLAY}`, { data: { screen: null } });
    const response = await request.get("/api/screens");
    const { screens } = (await response.json()) as { screens: { id: string; tags: string[] }[] };
    for (const screen of screens.filter((each) => each.tags.includes("generated"))) await request.delete(`/api/screens/${screen.id}`);
  });

  const onDisplay = async (page: Page, name: string, screen: string | null = null, size = K4) => {
    await page.request.put(`/api/displays/${DISPLAY}`, { data: { screen } });
    await page.setViewportSize(size);
    await page.goto(`/d/${DISPLAY}`);
    await expect(page.locator(".screen")).toBeVisible();
    await settle(page);
    await page.waitForTimeout(400);
    await page.screenshot({ path: out(name) });
  };

  const generate = async (page: Page, section: string, seed: number) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/builder");
    await page.getByRole("button", { name: "Generate" }).click();
    const dialog = page.getByRole("dialog", { name: "Generate a screen" });
    await dialog.getByLabel("Section").selectOption({ label: section });
    await dialog.getByRole("textbox", { name: "Seed" }).fill(String(seed));
    await expect(dialog.locator(".thumbnail")).toHaveCount(3);
    await dialog.getByRole("button", { name: "Create and edit" }).click();
    await expect(page.getByRole("button", { name: "Publish" })).toBeEnabled();
    const id = page.url().split("/").pop() ?? "";
    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    return id;
  };

  test("one show in three looks on a 4K panel", async ({ page, request }) => {
    await look(request, { id: "lcars" });
    await onDisplay(page, "4k-bridge-lcars");
    await look(request, { id: "hud" });
    await onDisplay(page, "4k-bridge-hud");
    await look(request, { id: "crt", variant: "amber" });
    await onDisplay(page, "4k-bridge-crt-amber");
    await look(request, { id: "hud" }, 0.5);
    await onDisplay(page, "4k-bridge-hud-scale-50");
    await look(request, { id: "hud" }, 1);
    await onDisplay(page, "4k-bridge-hud-scale-100");
  });

  test("states in the new looks", async ({ page, request }) => {
    await look(request, { id: "hud" });
    await setState(request, "red-alert");
    await onDisplay(page, "4k-bridge-hud-red-alert");
    await look(request, { id: "crt" });
    await setState(request, "damaged");
    await onDisplay(page, "4k-bridge-crt-damaged");
  });

  test("screens generated from the packs written for each look", async ({ page, request }) => {
    await look(request, { id: "hud" });
    for (const [section, seed] of [
      ["Cockpit", 11],
      ["Weapons", 4],
      ["Sensors", 9],
    ] as const) {
      const id = await generate(page, section, seed);
      await onDisplay(page, `4k-corvette-${id}`, id);
    }
    await look(request, { id: "crt" });
    for (const [section, seed] of [
      ["Reactor room", 3],
      ["Airlock", 8],
    ] as const) {
      const id = await generate(page, section, seed);
      await onDisplay(page, `4k-freighter-${id}`, id);
    }
  });

  test("operator console: cues, look and sizes", async ({ page, request }) => {
    await request.post("/api/cues/go");
    await request.post("/api/cues/go");
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.goto("/operator");
    await expect(page.getByRole("region", { name: "Cues" })).toBeVisible();
    await settle(page);
    await page.screenshot({ path: out("operator-cues-and-look") });
    await page.setViewportSize({ width: 412, height: 915 });
    await settle(page);
    await page.screenshot({ path: out("operator-cues-phone") });
  });

  test("editor: one part at its own size, and the HUD gallery", async ({ page, request }) => {
    await look(request, { id: "hud" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/builder/bridge");
    const outline = page.getByRole("tree", { name: "Outline" });
    await outline.getByRole("treeitem", { name: /Grid · 2×3/ }).click();
    const size = page.getByRole("tabpanel", { name: "Selection" }).getByRole("combobox", { name: /^Size/ });
    await size.selectOption({ label: "60%" });
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await size.scrollIntoViewIfNeeded();
    await settle(page);
    await page.screenshot({ path: out("editor-part-size") });
    // Put the seeded draft back as it was.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    await page.goto("/gallery?theme=hud");
    await expect(page.locator('.screen[data-theme="hud"]').first()).toBeVisible();
    await settle(page);
    await page.screenshot({ path: out("gallery-hud"), fullPage: false });
    await page.goto("/gallery?theme=crt");
    await expect(page.locator('.screen[data-theme="crt"]').first()).toBeVisible();
    await settle(page);
    await page.screenshot({ path: out("gallery-crt"), fullPage: false });
  });
});

test.describe("showcase drag-and-drop layout", () => {
  test.skip(phase !== "layout-dnd", "set SHOWCASE=layout-dnd to capture screenshots");
  // The editor at 1920×1080 on a 2× screen: 3840×2160 images in which the editor is still readable.
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });

  const SCREEN = "cargo-bay";
  const DISPLAY = "showcase-layout";

  test.afterEach(async ({ request }) => {
    await request.put(`/api/displays/${DISPLAY}`, { data: { screen: null } });
    await request.delete(`/api/screens/${SCREEN}`);
  });

  const centre = async (page: Page, selector: string, index = 0) => {
    const box = await page.locator(selector).nth(index).boundingBox();
    if (!box) throw new Error(`nothing at ${selector}`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  const paletteItem = async (page: Page, tab: string, name: RegExp) => {
    await page.getByRole("tab", { name: tab }).click();
    const item = page.getByRole("tabpanel", { name: tab }).getByRole("button", { name });
    await item.scrollIntoViewIfNeeded();
    const box = await item.boundingBox();
    if (!box) throw new Error("no palette item");
    return { x: box.x + 40, y: box.y + box.height / 2 };
  };

  // Drags with real pointer moves; `shot` captures the moment before the drop.
  const drag = async (page: Page, from: { x: number; y: number }, to: { x: number; y: number }, shot?: string) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y + 20, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 14 });
    if (shot) {
      await settle(page);
      await page.screenshot({ path: out(shot) });
    }
    await page.mouse.up();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  };

  test("building a screen from an empty frame by dragging", async ({ page, request, browser }) => {
    const created = await request.post("/api/screens", {
      data: {
        schemaVersion: 2,
        id: SCREEN,
        name: "Cargo bay",
        root: {
          id: "root",
          type: "container",
          layout: { kind: "frame", archetype: "sidebar" },
          children: [{ slot: "title", node: { id: "title", type: "widget", kind: "title", props: { text: "CARGO BAY", code: "07-2214" } } }],
        },
      },
    });
    expect(created.status()).toBe(201);
    await page.goto(`/builder/${SCREEN}`);
    await expect(page.locator(".editor__name h1")).toHaveText("Cargo bay");
    const slot = (name: string) => `.preview-stage [data-slot="${name}"]`;

    // Buttons into the empty nav column.
    const button = /^Button A touch/;
    await drag(page, await paletteItem(page, "Widgets", button), await centre(page, slot("nav")), "drop-into-empty-slot");
    for (const label of ["MANIFEST", "LOCKS"]) {
      const nav = await page.locator(slot("nav")).boundingBox();
      if (!nav) throw new Error("no nav");
      await drag(page, await paletteItem(page, "Widgets", button), { x: nav.x + nav.width / 2, y: nav.y + nav.height + 4 });
      const field = page.getByRole("tabpanel", { name: "Selection" }).getByLabel("Label");
      await field.fill(label);
      await field.blur();
    }

    // A grid into main, then parts into its cells.
    await drag(page, await paletteItem(page, "Layouts", /^Grid 2×2/), await centre(page, slot("main")));
    const grid = '.preview-stage [data-node-id="grid"]';
    const cell = async (col: number, row: number) => {
      const box = await page.locator(grid).boundingBox();
      if (!box) throw new Error("no grid");
      return { x: box.x + (box.width * (col - 0.5)) / 2, y: box.y + (box.height * (row - 0.5)) / 2 };
    };
    await drag(page, await paletteItem(page, "Widgets", /^Gauge/), await cell(1, 1));
    await drag(page, await paletteItem(page, "Widgets", /^Readout/), await cell(2, 1));
    await drag(page, await paletteItem(page, "Widgets", /^Bar graph/), await cell(1, 2), "drop-into-grid-cell");
    await drag(page, await paletteItem(page, "Widgets", /^Status matrix/), await cell(2, 2));
    await drag(page, await paletteItem(page, "Widgets", /^Text/), await centre(page, slot("status")));

    // The grid's own handles and quick buttons; dragging the line between its columns.
    await page.getByRole("tree", { name: "Outline" }).getByRole("treeitem", { name: /Grid · 2×2/ }).last().click();
    await settle(page);
    await page.screenshot({ path: out("grid-handles-and-tools") });
    // Away from where it crosses the line between the rows.
    const column = await page.locator('.resize-handle[data-kind="track"][data-axis="x"]').boundingBox();
    if (!column) throw new Error("no column line");
    const line = { x: column.x + column.width / 2, y: column.y + column.height / 4 };
    await page.mouse.move(line.x, line.y);
    await page.mouse.down();
    await page.mouse.move(line.x + 160, line.y, { steps: 10 });
    await settle(page);
    await page.screenshot({ path: out("grid-column-drag") });
    await page.mouse.up();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    // The gauge spans both rows by dragging its bottom edge.
    // A click on the selected grid's box selects the part under the pointer.
    const gauge = await centre(page, '.preview-stage [data-kind="gauge"]');
    await page.mouse.click(gauge.x, gauge.y);
    const bottom = await centre(page, '.resize-handle[data-kind="span"][data-axis="y"]');
    const gridBox = await page.locator(grid).boundingBox();
    if (!gridBox) throw new Error("no grid");
    await page.mouse.move(bottom.x, bottom.y);
    await page.mouse.down();
    await page.mouse.move(bottom.x, gridBox.y + gridBox.height - 10, { steps: 10 });
    await settle(page);
    await page.screenshot({ path: out("grid-span-drag") });
    await page.mouse.up();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    // The first nav button gets more of the column's room than the next one.
    const first = await centre(page, '.preview-stage [data-slot="nav"] [data-kind="button"]');
    await page.mouse.click(first.x, first.y);
    const edge = await centre(page, '.resize-handle[data-kind="share"]');
    await page.mouse.move(edge.x, edge.y);
    await page.mouse.down();
    await page.mouse.move(edge.x, edge.y + 14, { steps: 8 });
    await settle(page);
    await page.screenshot({ path: out("share-drag") });
    await page.mouse.up();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await settle(page);
    await page.screenshot({ path: out("editor-built") });

    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await request.put(`/api/displays/${DISPLAY}`, { data: { screen: SCREEN } });
    const context = await browser.newContext({ viewport: { width: 3840, height: 2160 }, deviceScaleFactor: 1 });
    const display = await context.newPage();
    await display.goto(`/d/${DISPLAY}`);
    await expect(display.locator(".screen")).toBeVisible();
    await settle(display);
    await display.waitForTimeout(400);
    await display.screenshot({ path: out("4k-cargo-bay") });
    await context.close();
  });

  test("moving a part by dragging it in the preview", async ({ page }) => {
    await page.goto("/builder/engineering");
    await expect(page.locator(".editor__name h1")).toHaveText("Main engineering");
    await page.locator('.preview-stage [data-node-id="tool-damage"]').click();
    await settle(page);
    await page.screenshot({ path: out("selection-tools") });
    const from = await centre(page, ".selection-box");
    const to = await centre(page, '.preview-stage [data-node-id="tool-core"]');
    await drag(page, from, { x: to.x - 40, y: to.y }, "move-in-preview");
    // Put the seeded draft back as it was.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  });
});

test.describe("showcase lcars references", () => {
  test.skip(phase !== "lcars-references", "set SHOWCASE=lcars-references to capture screenshots");

  const K4 = { width: 3840, height: 2160 };

  const look = async (request: APIRequestContext, theme: { id: string; variant?: string }, scale = 0.7) => {
    expect((await request.put("/api/show/theme", { data: theme })).ok()).toBe(true);
    expect((await request.put("/api/show/scale", { data: { scale } })).ok()).toBe(true);
  };

  test.afterEach(async ({ request }) => {
    await look(request, { id: "lcars" });
    await setState(request, "normal");
  });

  const onDisplay = async (page: Page, name: string, display: string, query = "") => {
    await page.setViewportSize(K4);
    await page.goto(`/d/${display}${query}`);
    await expect(page.locator(".screen")).toBeVisible();
    await settle(page);
    await page.waitForTimeout(400);
    await page.screenshot({ path: out(name) });
  };

  test("new LCARS layouts with buttons at 1.5 cm", async ({ page }) => {
    await onDisplay(page, "4k-operations-console", "ops-1");
    await onDisplay(page, "4k-sensors-split", "science-1");
    await onDisplay(page, "4k-bridge", "test");
    await onDisplay(page, "4k-engineering", "engineering-1");
  });

  test("era palettes, states and sizes", async ({ page, request }) => {
    await onDisplay(page, "4k-operations-ds9", "ops-1", "?variant=ds9");
    await onDisplay(page, "4k-sensors-voyager", "science-1", "?variant=voyager");
    await onDisplay(page, "4k-operations-lower-decks", "ops-1", "?variant=lower-decks");
    await setState(request, "red-alert");
    await onDisplay(page, "4k-operations-red-alert", "ops-1");
    await setState(request, "normal");
    await look(request, { id: "lcars" }, 0.5);
    await onDisplay(page, "4k-operations-scale-50", "ops-1");
  });

  test("the new layouts in the other looks", async ({ page, request }) => {
    await look(request, { id: "hud" });
    await onDisplay(page, "4k-operations-hud", "ops-1");
    await look(request, { id: "crt" });
    await onDisplay(page, "4k-sensors-crt", "science-1");
  });

  test("gallery and the operator's panel controls", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto("/gallery?theme=lcars");
    await expect(page.locator(".frame").first()).toBeVisible();
    await settle(page);
    await page.locator(".gallery section").first().screenshot({ path: out("gallery-frames") });
    await page.locator(".gallery section").last().screenshot({ path: out("gallery-decor") });

    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.goto("/operator");
    const lookRegion = page.getByRole("region", { name: "Look" });
    await expect(lookRegion.getByLabel("Panel")).toBeVisible();
    await lookRegion.scrollIntoViewIfNeeded();
    await settle(page);
    await lookRegion.screenshot({ path: out("operator-panel-size") });
  });
});

test.describe("showcase portrait", () => {
  test.skip(phase !== "portrait", "set SHOWCASE=portrait to capture screenshots");

  const LANDSCAPE = { width: 3840, height: 2160 };
  const PORTRAIT = { width: 2160, height: 3840 };

  test.afterEach(async ({ request }) => {
    expect((await request.put("/api/show/theme", { data: { id: "lcars" } })).ok()).toBe(true);
  });

  const both = async (page: Page, name: string, display: string, query = "") => {
    for (const [shape, size] of [["landscape", LANDSCAPE], ["portrait", PORTRAIT]] as const) {
      await page.setViewportSize(size);
      await page.goto(`/d/${display}${query}`);
      await expect(page.locator(".screen")).toBeVisible();
      await expect(page.locator(".screen")).toHaveAttribute("data-orientation", shape);
      await settle(page);
      await page.waitForTimeout(400);
      await page.screenshot({ path: out(`${name}-${shape}`) });
    }
  };

  test("every LCARS layout, landscape and turned to portrait", async ({ page }) => {
    await both(page, "bridge-sidebar", "test");
    await both(page, "tactical-dashboard", "tactical-1");
    await both(page, "sensors-split", "science-1");
    await both(page, "operations-console", "ops-1");
    await both(page, "engineering-header-main", "engineering-1");
  });

  test("the other looks turn too", async ({ page }) => {
    await both(page, "operations-hud", "ops-1", "?theme=hud");
    await both(page, "sensors-crt", "science-1", "?theme=crt");
    await both(page, "bridge-base", "test", "?theme=base");
  });

  test("the editor previews the turned screen and sets how parts turn", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto("/builder/operations");
    await expect(page.getByRole("region", { name: "Preview" })).toBeVisible();
    await page.getByRole("radiogroup", { name: "Preview aspect" }).getByRole("radio", { name: "9:16" }).click();
    await expect(page.getByRole("note")).toContainText("Rearranged for a portrait display");
    await page.getByRole("tree", { name: "Outline" }).getByRole("treeitem", { name: /Frame · console/ }).first().click({ force: true });
    await expect(page.getByRole("combobox", { name: /Arrangement/ })).toBeVisible();
    await settle(page);
    await page.screenshot({ path: out("editor-turned-preview") });
  });
});

test.describe("showcase instruments", () => {
  test.skip(phase !== "instruments", "set SHOWCASE=instruments to capture screenshots");

  const K4 = { width: 3840, height: 2160 };

  test.afterEach(async ({ request }) => {
    expect((await request.put("/api/show/theme", { data: { id: "lcars" } })).ok()).toBe(true);
    await setState(request, "normal");
  });

  const onScreen = async (page: Page, request: APIRequestContext, name: string, screen: string) => {
    expect((await request.put("/api/displays/test", { data: { screen } })).ok()).toBe(true);
    await page.setViewportSize(K4);
    await page.goto("/d/test");
    await expect(page.locator(".screen")).toBeVisible();
    await settle(page);
    await page.waitForTimeout(400);
    await page.screenshot({ path: out(name) });
  };

  test("weapons, helm and astrometrics in LCARS", async ({ page, request }) => {
    await onScreen(page, request, "4k-weapons", "weapons-control");
    await onScreen(page, request, "4k-conn", "conn");
    await onScreen(page, request, "4k-astrometrics", "astrometrics");
    await setState(request, "red-alert");
    await onScreen(page, request, "4k-weapons-red-alert", "weapons-control");
  });

  test("the same screens in the other looks", async ({ page, request }) => {
    expect((await request.put("/api/show/theme", { data: { id: "hud" } })).ok()).toBe(true);
    await onScreen(page, request, "4k-weapons-hud", "weapons-control");
    await onScreen(page, request, "4k-astrometrics-hud", "astrometrics");
    expect((await request.put("/api/show/theme", { data: { id: "crt" } })).ok()).toBe(true);
    await onScreen(page, request, "4k-conn-crt", "conn");
    await onScreen(page, request, "4k-weapons-crt", "weapons-control");
  });

  test("the new widgets in the gallery", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1600, height: 900 });
    for (const theme of ["lcars", "hud", "crt"]) {
      await page.goto(`/gallery?theme=${theme}`);
      await expect(page.locator(".gallery__row").first()).toBeVisible({ timeout: 30_000 });
      await settle(page);
      for (const label of ["Shield status", "Weapon banks", "Star chart", "Waveform"]) {
        const row = page.locator(".gallery__row").filter({ has: page.getByRole("heading", { name: label, exact: true }) });
        await row.scrollIntoViewIfNeeded();
        await row.screenshot({ path: out(`gallery-${theme}-${label.toLowerCase().replaceAll(" ", "-")}`) });
      }
    }
  });
});

test.describe("showcase ship", () => {
  test.skip(phase !== "ship", "set SHOWCASE=ship to capture screenshots");

  const K4 = { width: 3840, height: 2160 };
  // Long enough for the line art to sweep in.
  const DRAWN = 3000;

  test.afterEach(async ({ request }) => {
    expect((await request.put("/api/show/theme", { data: { id: "lcars" } })).ok()).toBe(true);
    await setState(request, "normal");
    await request.put("/api/displays/test", { data: { screen: "bridge" } });
    await request.delete("/api/screens/showcase-ship");
  });

  const onScreen = async (page: Page, request: APIRequestContext, name: string, screen: string, size = K4) => {
    expect((await request.put("/api/displays/test", { data: { screen } })).ok()).toBe(true);
    await page.setViewportSize(size);
    await page.goto("/d/test");
    await expect(page.locator(".base-ship").first()).toBeVisible();
    await settle(page);
    await page.waitForTimeout(DRAWN);
    await page.screenshot({ path: out(name) });
  };

  test("the master systems display and the tactical plot", async ({ page, request }) => {
    expect((await request.put("/api/signals/shields/value", { data: { value: 85 } })).ok()).toBe(true);
    await onScreen(page, request, "4k-msd", "schematic");
    await onScreen(page, request, "4k-tactical", "tactical");
    await setState(request, "red-alert");
    await onScreen(page, request, "4k-tactical-red-alert", "tactical");
    await onScreen(page, request, "4k-msd-red-alert", "schematic");
    expect((await request.put("/api/signals/shields/value", { data: { value: 0 } })).ok()).toBe(true);
  });

  test("the master systems display in the other looks", async ({ page, request }) => {
    expect((await request.put("/api/show/theme", { data: { id: "hud" } })).ok()).toBe(true);
    await onScreen(page, request, "4k-msd-hud", "schematic");
    expect((await request.put("/api/show/theme", { data: { id: "crt" } })).ok()).toBe(true);
    await onScreen(page, request, "4k-msd-crt", "schematic");
  });

  // A screen of ship schematics side by side in a grid.
  const shipScreen = async (request: APIRequestContext, columns: number, cells: Record<string, unknown>[]) => {
    const response = await request.post("/api/screens", {
      data: {
        schemaVersion: 2,
        id: "showcase-ship",
        name: "Ship views",
        root: {
          id: "root",
          type: "container",
          layout: { kind: "grid", columns: Array.from({ length: columns }, () => "1fr"), rows: Array.from({ length: Math.ceil(cells.length / columns) }, () => "1fr"), gap: "medium" },
          children: cells.map((props, index) => ({ node: { id: `ship-${index}`, type: "widget", kind: "ship-schematic", props } })),
        },
      },
    });
    expect(response.status()).toBe(201);
    expect((await request.post("/api/screens/showcase-ship/publish", { data: {} })).ok()).toBe(true);
  };

  test("every view and mode", async ({ page, request }) => {
    await shipScreen(request, 2, [
      { view: "top", mode: "tactical", shields: 62, armed: true, label: "Tactical" },
      { view: "side", mode: "engineering", power: 90, label: "Engineering" },
      { view: "front", mode: "damage", damaged: ["nacelles", "torpedoes"], offline: ["deflector"], label: "Damage control" },
      { view: "turn", mode: "schematic", highlight: ["bridge"], label: "Norway class" },
    ]);
    await onScreen(page, request, "views", "showcase-ship", { width: 1920, height: 1080 });
    for (const theme of ["hud", "crt"]) {
      expect((await request.put("/api/show/theme", { data: { id: theme } })).ok()).toBe(true);
      await onScreen(page, request, `views-${theme}`, "showcase-ship", { width: 1920, height: 1080 });
    }
  });

  test("bow up in tall boxes", async ({ page, request }) => {
    await shipScreen(request, 3, [
      { view: "top", mode: "tactical", shields: 40, armed: true, label: "Tactical" },
      { view: "top", mode: "engineering", label: "Engineering" },
      { view: "top", mode: "damage", damaged: ["phasers"], offline: ["impulse"], label: "Damage control" },
    ]);
    await onScreen(page, request, "bow-up", "showcase-ship", { width: 1920, height: 1080 });
  });

  test("the turning view as it turns", async ({ page, request }) => {
    expect((await request.put("/api/displays/test", { data: { screen: "schematic" } })).ok()).toBe(true);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/d/test");
    const turn = page.locator(".base-ship[data-view='turn']");
    await expect(turn).toBeVisible();
    await settle(page);
    for (const frame of [0, 1, 2, 3]) {
      await turn.screenshot({ path: out(`turn-${frame}`) });
      await page.waitForTimeout(2500);
    }
  });
});

test.describe("showcase interactions", () => {
  test.skip(phase !== "interactions", "set SHOWCASE=interactions to capture screenshots");

  const SIZE = { width: 1600, height: 900 };

  test.afterEach(async ({ request }) => {
    await request.put("/api/displays/engineering-1", { data: { screen: "engineering" } });
  });

  const display = async (browser: Browser, id: string) => {
    const page = await browser.newPage({ viewport: SIZE });
    await page.goto(`/d/${id}`);
    await expect(page.locator(".screen")).toBeVisible();
    await settle(page);
    return page;
  };

  test("one button on tactical plays out across three displays", async ({ browser }) => {
    const tactical = await display(browser, "tactical-1");
    const viewscreen = await display(browser, "viewscreen-1");
    const engineering = await display(browser, "engineering-1");
    await tactical.screenshot({ path: out("1-tactical-before") });
    await engineering.screenshot({ path: out("2-engineering-before") });

    await tactical.getByRole("button", { name: /photon torpedoes/i }).click();
    // The viewscreen's Replay button is used there: it flashes, and the feed starts again.
    await viewscreen.screenshot({ path: out("3-viewscreen-replayed") });
    await expect(engineering.getByRole("button", { name: /back/i })).toBeVisible({ timeout: 4000 });
    await settle(engineering);
    await engineering.screenshot({ path: out("4-engineering-damage-view") });
    await Promise.all([tactical, viewscreen, engineering].map((page) => page.close()));
  });

  test("the editor says where each action runs and when", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto("/builder/tactical");
    await page.getByRole("tree", { name: "Outline" }).getByRole("treeitem", { name: /Button · Photon torpedoes/ }).click();
    const actions = page.getByRole("region", { name: "When used" });
    await actions.getByRole("combobox", { name: "Control" }).scrollIntoViewIfNeeded();
    await settle(page);
    await page.screenshot({ path: out("editor-torpedoes") });
    // The delayed actions further down the list.
    await actions.getByRole("combobox", { name: "Screen" }).scrollIntoViewIfNeeded();
    await settle(page);
    await page.screenshot({ path: out("editor-delayed") });
  });
});

// Dense readouts, science and medical widgets, dividers and the S-curve layout.
test.describe("showcase dense", () => {
  test.skip(phase !== "dense", "set SHOWCASE=dense to capture screenshots");

  const K4 = { width: 3840, height: 2160 };

  test.afterEach(async ({ request }) => {
    expect((await request.put("/api/show/theme", { data: { id: "lcars" } })).ok()).toBe(true);
    await setState(request, "normal");
  });

  const onScreen = async (page: Page, request: APIRequestContext, name: string, screen: string, look = "lcars", size = K4) => {
    expect((await request.put("/api/show/theme", { data: { id: look } })).ok()).toBe(true);
    expect((await request.put("/api/displays/test", { data: { screen } })).ok()).toBe(true);
    await page.setViewportSize(size);
    await page.goto("/d/test");
    await expect(page.locator(".screen")).toBeVisible();
    await settle(page);
    await page.waitForTimeout(600);
    await page.screenshot({ path: out(name) });
  };

  test("the new demo screens in every look", async ({ page, request }) => {
    test.setTimeout(120_000);
    for (const screen of ["sickbay", "stellar-cartography", "laboratory"]) await onScreen(page, request, screen, screen);
    await onScreen(page, request, "sickbay-hud", "sickbay", "hud");
    await onScreen(page, request, "stellar-cartography-hud", "stellar-cartography", "hud");
    await onScreen(page, request, "laboratory-crt", "laboratory", "crt");
    await onScreen(page, request, "sickbay-crt", "sickbay", "crt");
    await onScreen(page, request, "sickbay-portrait", "sickbay", "lcars", { width: 1080, height: 1920 });
    await setState(request, "red-alert");
    await onScreen(page, request, "sickbay-red-alert", "sickbay");
  });

  test("generated screens", async ({ page, request }) => {
    test.setTimeout(120_000);
    for (const [id, section, archetype, look] of [
      ["gen-astrometrics", "trek/astrometrics", "header-main", "lcars"],
      ["gen-science", "trek/science", "dashboard", "lcars"],
      ["gen-medbay", "corvette/medbay", "s-curve", "hud"],
      ["gen-cryo", "freighter/cryo", "s-curve", "crt"],
    ] as const) {
      const made = await request.post("/api/generate", { data: { id, section, archetype, seed: 5, density: "dense" } });
      expect(made.ok()).toBe(true);
      expect((await request.post(`/api/screens/${id}/publish`, { data: {} })).ok()).toBe(true);
      await onScreen(page, request, id, id, look);
    }
  });

  test("the new widgets in the gallery", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1600, height: 900 });
    for (const theme of ["lcars", "hud", "crt"]) {
      await page.goto(`/gallery?theme=${theme}`);
      await expect(page.locator(".gallery__row").first()).toBeVisible({ timeout: 30_000 });
      await settle(page);
      const row = page.locator(".gallery__row").filter({ has: page.getByRole("heading", { name: "Divider", exact: true }) });
      await row.scrollIntoViewIfNeeded();
      await row.screenshot({ path: out(`gallery-${theme}-divider`) });
    }
  });
});

test.describe("showcase stations", () => {
  test.skip(phase !== "stations", "set SHOWCASE=stations to capture screenshots");

  const K4 = { width: 3840, height: 2160 };

  test.afterEach(async ({ request }) => {
    expect((await request.put("/api/show/theme", { data: { id: "lcars" } })).ok()).toBe(true);
    await setState(request, "normal");
  });

  const onScreen = async (page: Page, request: APIRequestContext, name: string, screen: string, look = "lcars", size = K4) => {
    expect((await request.put("/api/show/theme", { data: { id: look } })).ok()).toBe(true);
    expect((await request.put("/api/displays/test", { data: { screen } })).ok()).toBe(true);
    await page.setViewportSize(size);
    await page.goto("/d/test");
    await expect(page.locator(".screen")).toBeVisible();
    await settle(page);
    await page.waitForTimeout(600);
    await page.screenshot({ path: out(name) });
  };

  test("new and refilled demo screens", async ({ page, request }) => {
    test.setTimeout(180_000);
    for (const screen of ["transporter-room", "security-office", "comms", "bridge", "engineering", "operations", "tactical", "sensors"]) {
      await onScreen(page, request, screen, screen);
    }
    await onScreen(page, request, "transporter-room-hud", "transporter-room", "hud");
    await onScreen(page, request, "transporter-room-crt", "transporter-room", "crt");
    await onScreen(page, request, "bridge-portrait", "bridge", "lcars", { width: 1080, height: 1920 });
    await setState(request, "red-alert");
    await onScreen(page, request, "security-office-red-alert", "security-office");
  });

  test("the new widgets in the gallery", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto("/gallery?theme=lcars");
    await expect(page.locator(".gallery__row").first()).toBeVisible({ timeout: 30_000 });
    await settle(page);
    for (const name of ["Transporter pad", "Power flow", "Deck plan", "Message log"]) {
      const row = page.locator(".gallery__row").filter({ has: page.getByRole("heading", { name, exact: true }) });
      await row.scrollIntoViewIfNeeded();
      await row.screenshot({ path: out(`gallery-${name.toLowerCase().replaceAll(" ", "-")}`) });
    }
  });

  test("finished screens in the New screen dialog", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1500 });
    await page.goto("/builder");
    await page.getByRole("button", { name: "New screen" }).click();
    const dialog = page.getByRole("dialog", { name: "New screen" });
    await dialog.getByRole("radio", { name: /Transporter room/ }).check({ force: true });
    await expect(dialog.getByLabel("Name")).toHaveValue("Transporter room");
    await dialog.getByText("Or add a finished screen").scrollIntoViewIfNeeded();
    await settle(page);
    await page.screenshot({ path: out("new-screen") });
  });
});

test.describe("showcase command", () => {
  test.skip(phase !== "command", "set SHOWCASE=command to capture screenshots");

  test.afterEach(async ({ request }) => {
    expect((await request.put("/api/show/theme", { data: { id: "lcars" } })).ok()).toBe(true);
    await setState(request, "normal");
  });

  const onScreen = async (page: Page, request: APIRequestContext, name: string, screen: string, look = "lcars", size = { width: 3840, height: 2160 }) => {
    expect((await request.put("/api/show/theme", { data: { id: look } })).ok()).toBe(true);
    expect((await request.put("/api/displays/test", { data: { screen } })).ok()).toBe(true);
    await page.setViewportSize(size);
    await page.goto("/d/test");
    await expect(page.locator(".screen")).toBeVisible();
    await settle(page);
    await page.waitForTimeout(600);
    await page.screenshot({ path: out(name) });
  };

  const SCREENS = ["tactical-map", "warp-core", "ready-room"];

  test("tactical map, warp core and ready room", async ({ page, request }) => {
    test.setTimeout(180_000);
    for (const screen of SCREENS) await onScreen(page, request, screen, screen);
    for (const screen of SCREENS) await onScreen(page, request, `${screen}-hud`, screen, "hud");
    for (const screen of SCREENS) await onScreen(page, request, `${screen}-crt`, screen, "crt");
    await onScreen(page, request, "tactical-map-portrait", "tactical-map", "lcars", { width: 1080, height: 1920 });
    await setState(request, "red-alert");
    await onScreen(page, request, "tactical-map-red-alert", "tactical-map");
    await onScreen(page, request, "warp-core-red-alert", "warp-core");
  });

  test("the new widgets in the gallery", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto("/gallery?theme=lcars");
    await expect(page.locator(".gallery__row").first()).toBeVisible({ timeout: 30_000 });
    await settle(page);
    for (const name of ["Tactical map", "Warp core"]) {
      const row = page.locator(".gallery__row").filter({ has: page.getByRole("heading", { name, exact: true }) });
      await row.scrollIntoViewIfNeeded();
      await row.screenshot({ path: out(`gallery-${name.toLowerCase().replaceAll(" ", "-")}`) });
    }
  });
});
