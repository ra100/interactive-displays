import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { ActivityEntry } from "@interactive-displays/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestServer } from "../testing/testServer.ts";

const server = createTestServer();

beforeEach(async () => {
  await server.setup();
  await server.start();
});
afterEach(server.teardown);

const entries = async () => (await server.api<{ entries: ActivityEntry[] }>("GET", "/api/activity")).body.entries;
const lines = async () => (await entries()).map((entry) => `${entry.by.display ?? entry.by.kind}: ${entry.text}${entry.count > 1 ? ` ×${entry.count}` : ""}`);
const as = (client: string, method: string, route: string, body: unknown) =>
  fetch(`${server.url()}${route}`, { method, headers: { "x-client": client, "content-type": "application/json" }, body: JSON.stringify(body) });

describe("change log", () => {
  it("says what changed, newest first, and which tool or display did it", async () => {
    await as("operator", "POST", "/api/state", { state: "red-alert" });
    const screen = (await server.api<{ screen: { revision: number } }>("GET", "/api/screens/bridge")).body.screen;
    await as("editor", "POST", "/api/screens/bridge/ops", { baseRevision: screen.revision, ops: [{ op: "meta", name: "Bridge B" }] });
    await as("editor", "POST", "/api/screens/bridge/ops", { baseRevision: screen.revision + 1, ops: [{ op: "meta", tags: ["x"] }] });
    await as("someone else", "PUT", "/api/displays/test", { screen: "tactical" });
    expect(await lines()).toEqual([
      "api: Display Test display shows “Tactical”",
      "editor: Edited screen “Bridge B” ×2",
      "operator: Set the state to Red alert",
    ]);
  });

  it("counts a dragged slider once and leaves out what was refused", async () => {
    for (const value of [90, 80, 70]) await as("operator", "PUT", "/api/signals/shields/value", { value });
    await as("operator", "POST", "/api/state", { state: "nope" });
    await as("operator", "PUT", "/api/signals/hull/value", { value: 50 });
    const [hull, shields, ...rest] = await entries();
    expect(rest).toEqual([]);
    expect(hull?.count).toBe(1);
    expect(shields).toMatchObject({ count: 3, text: expect.stringContaining("70") });
  });

  it("names the display whose control was used", async () => {
    const { client } = await server.display("tactical-1");
    const { snapshot } = await server.display("tactical-1");
    const find = (node: unknown): string | undefined => {
      const { id, props, children } = node as { id: string; props?: { label?: string }; children?: Array<{ node: unknown }> };
      if (/photon torpedoes/i.test(props?.label ?? "")) return id;
      return children?.map((child) => find(child.node)).find(Boolean);
    };
    client.emit("press", { nodeId: find(snapshot.screen?.root) ?? "" });
    await expect.poll(lines).toEqual([expect.stringMatching(/^tactical-1: Used “photon torpedoes”: /i)]);
  });

  it("survives a restart, stays with its show and out of its file", async () => {
    await as("operator", "POST", "/api/state", { state: "red-alert" });
    await server.stop();
    await server.start();
    expect(await lines()).toEqual(["operator: Set the state to Red alert"]);

    await as("editor", "POST", "/api/shows", { name: "Second", copyOf: "demo" });
    await expect(access(path.join(server.config().dataDir, "shows/second/activity.json"))).rejects.toThrow();
    await as("operator", "POST", "/api/shows/second/activate", {});
    expect(await lines()).toEqual([expect.stringMatching(/^operator: Switched to this show from /)]);
    await as("operator", "POST", "/api/shows/demo/activate", {});
    expect((await lines()).slice(1)).toEqual(["editor: Created show “Second”", "operator: Set the state to Red alert"]);

    // A log still waiting to be saved must not bring a deleted show's folder back.
    await as("editor", "DELETE", "/api/shows/second", {});
    await server.stop();
    expect((await readdir(path.join(server.config().dataDir, "shows"))).sort()).toEqual([".trash", "demo"]);
    const saved = JSON.parse(await readFile(path.join(server.config().dataDir, "shows/demo/activity.json"), "utf8"));
    expect(saved.entries.at(-1).text).toBe("Deleted show second");
  });
});
