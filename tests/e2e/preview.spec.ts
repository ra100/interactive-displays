import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, expect, test } from "@playwright/test";
import { mcpTool } from "./support/mcp.ts";
import { createManagedServer } from "./support/server.ts";

// AI looks at screens the server draws in its own browser. With SHOWCASE=ai-eyes the pictures it gets are kept in
// docs/showcase/ai-eyes.
const keep = async (name: string, image: Buffer | undefined) => {
  if (process.env["SHOWCASE"] !== "ai-eyes" || !image) return;
  const folder = path.join("docs", "showcase", "ai-eyes");
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, `${name}.png`), image);
};

// Width and height from a PNG's header.
const sizeOf = (image: Buffer | undefined) => (image ? { width: image.readUInt32BE(16), height: image.readUInt32BE(20) } : undefined);

test.describe("AI sees screens", () => {
  const server = createManagedServer(3020, { CHROMIUM_PATH: process.env["PLAYWRIGHT_CHROMIUM_EXECUTABLE"] ?? chromium.executablePath() });
  test.beforeAll(server.start);
  test.afterAll(server.stop);

  test("draws a draft whole, close up, in another state, look and shape", async ({ request }) => {
    const look = async (args: Record<string, unknown>) => mcpTool(request, "render_preview", { id: "engineering", ...args }, server.url);

    const before = await look({});
    expect(before.isError).toBe(false);
    expect(sizeOf(before.image)).toEqual({ width: 1536, height: 864 });
    expect(before.data).toMatchObject({ id: "engineering", state: "normal" });
    await keep("1-draft", before.image);

    const { revision } = before.data as { revision: number };
    const edited = await mcpTool(request, "apply_ops", { id: "engineering", baseRevision: revision, ops: [{ op: "update", id: "title", props: { text: "TORPEDO BAY" } }] }, server.url);
    expect(edited.isError).toBe(false);
    const title = await look({ node: "title" });
    const aired = await look({ node: "title", published: true });
    expect(title.image?.equals(aired.image ?? Buffer.alloc(0))).toBe(false);
    expect(sizeOf(title.image)?.height).toBeLessThan(500);

    const closeUp = await look({ node: "systems" });
    expect(sizeOf(closeUp.image)?.width).toBeGreaterThan(600);
    await keep("2-close-up", closeUp.image);
    const alert = await look({ state: "red-alert" });
    expect(alert.data).toMatchObject({ state: "red-alert" });
    await keep("3-red-alert", alert.image);
    await keep("4-hud", (await look({ theme: "hud" })).image);
    const portrait = await look({ aspect: "9:16" });
    expect(sizeOf(portrait.image)).toEqual({ width: 864, height: 1536 });
    await keep("5-portrait", portrait.image);

    // Looking is not a display, and changes nothing on air.
    const health = (await (await request.get(`${server.url}/health`)).json()) as { displays: number; state: string };
    expect(health).toMatchObject({ displays: 0, state: "normal" });
  });
});
