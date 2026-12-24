import { access, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ShowOverview, ShowSummary } from "@interactive-displays/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ZipFile } from "yazl";
import { createTestServer, eventMatching } from "../testing/testServer.ts";

const server = createTestServer();
const TOKEN = "set-secret-1";

beforeEach(async ({ task }) => {
  await server.setup(task.suite?.name === "with an editor token" ? { editorToken: TOKEN } : {});
  await server.start();
});
afterEach(server.teardown);

const dataFile = (...parts: string[]) => path.join(server.config().dataDir, ...parts);
const readData = async (...parts: string[]) => JSON.parse(await readFile(dataFile(...parts), "utf8"));
const list = async () => (await server.api<{ shows: ShowSummary[] }>("GET", "/api/shows")).body.shows;
const overview = async () => (await server.api<ShowOverview>("GET", "/api/show")).body;
const create = (body: object) => server.api<{ show: ShowSummary }>("POST", "/api/shows", body);
const importZip = (data: Uint8Array) =>
  server.api<{ show: ShowSummary; skipped: number; error?: string }>("POST", "/api/shows/import", undefined, {
    raw: { contentType: "application/zip", data },
  });
const exportZip = async (id: string) => new Uint8Array(await (await fetch(`${server.url()}/api/shows/${id}/export`)).arrayBuffer());

const zipOf = async (files: Record<string, unknown>): Promise<Uint8Array> => {
  const zip = new ZipFile();
  for (const [name, content] of Object.entries(files)) {
    zip.addBuffer(Buffer.from(typeof content === "string" ? content : JSON.stringify(content)), name);
  }
  zip.end();
  const chunks: Buffer[] = [];
  for await (const chunk of zip.outputStream) chunks.push(Buffer.from(chunk));
  return new Uint8Array(Buffer.concat(chunks));
};

const minimalShow = (id: string, more: object = {}) => ({ schemaVersion: 1, id, name: `Show ${id}`, theme: { id: "hud" }, ...more });
const minimalScreen = (id: string) => ({
  schemaVersion: 2,
  id,
  name: id,
  published: 0,
  revision: 0,
  root: { id: "root", type: "container", layout: { kind: "stack", direction: "column" }, children: [] },
});

describe("several shows", () => {
  it("starts with one and adds an empty one with the same look, states and displays", async () => {
    expect(await list()).toMatchObject([{ id: "demo", active: true, screens: 14 }]);
    expect(await create({ name: "Episode 2" })).toMatchObject({
      status: 201,
      body: { show: { id: "episode-2", name: "Episode 2", screens: 0, active: false } },
    });
    const demo = await readData("shows/demo/show.json");
    const added = await readData("shows/episode-2/show.json");
    expect(added).toMatchObject({ theme: demo.theme, states: demo.states, signals: demo.signals, cues: [] });
    expect(added.displays.map((display: { id: string }) => display.id)).toEqual(demo.displays.map((display: { id: string }) => display.id));
    expect(added.displays.some((display: { screen?: string }) => display.screen)).toBe(false);
    expect(added.defaultScreen).toBeUndefined();
    expect((await create({ name: "Episode 2" })).body.show.id).toBe("episode-2-2");
    expect((await create({ name: " " })).status).toBe(400);
    expect((await create({ name: "X", copyOf: "nope" })).status).toBe(404);
  });

  it("puts another show on every display, and remembers it after a restart", async () => {
    await create({ name: "Night shoot", copyOf: "demo" });
    const display = await server.display("wall-9");
    const operator = await server.tool("operator");
    await server.api("POST", "/api/state", { state: "red-alert" });
    await server.api("PUT", "/api/signals/shields/value", { value: 15 });
    await server.api("PUT", "/api/displays/wall-9/preview", { screen: "tactical" });

    const snapshot = eventMatching(display.client, "snapshot", (each) => each.show.id === "night-shoot");
    const update = eventMatching(operator.client, "overview", (each) => each.show.id === "night-shoot");
    expect(await server.api("POST", "/api/shows/night-shoot/activate")).toMatchObject({ status: 200, body: { active: "night-shoot" } });
    expect(await snapshot).toMatchObject({ show: { name: "Night shoot" }, state: "normal", preview: false, screen: { id: "bridge" } });
    const seen = (await update).displays.find((each) => each.id === "wall-9");
    expect(seen).toMatchObject({ connected: true, lastSeen: expect.any(String) });
    expect((await overview()).signals["shields"]).not.toBe(15);
    expect(await list()).toMatchObject([{ id: "demo", active: false }, { id: "night-shoot", active: true }]);

    // Edits go to the new show only, and the old one comes back as it was left.
    await server.api("DELETE", "/api/screens/weapons-control");
    await server.stop();
    await server.start();
    expect((await overview()).show.id).toBe("night-shoot");
    expect((await overview()).screens).toHaveLength(13);
    await server.api("POST", "/api/shows/demo/activate");
    expect(await overview()).toMatchObject({ state: "red-alert", signals: { shields: 15 } });
    expect((await overview()).screens).toHaveLength(14);
  });

  it("serves each show's own assets", async () => {
    await create({ name: "Empty" });
    expect((await fetch(`${server.url()}/media/schematic.svg`)).status).toBe(200);
    await server.api("POST", "/api/shows/empty/activate");
    expect((await fetch(`${server.url()}/media/schematic.svg`)).status).toBe(404);
    const data = new Uint8Array([1, 2, 3]);
    await server.api("PUT", "/api/assets/patch.png", undefined, { raw: { contentType: "image/png", data } });
    const file = await fetch(`${server.url()}/media/patch.png`, { headers: { range: "bytes=1-2" } });
    expect(file.status).toBe(206);
    expect(file.headers.get("cache-control")).toBe("no-cache");
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array([2, 3]));
  });

  it("refuses to open a show it cannot read, and keeps the running one", async () => {
    await create({ name: "Broken" });
    await writeFile(dataFile("shows/broken/show.json"), "{ nope");
    expect((await server.api("POST", "/api/shows/broken/activate")).status).toBe(422);
    expect((await server.api("POST", "/api/shows/nope/activate")).status).toBe(404);
    expect((await overview()).show.id).toBe("demo");
    expect((await list()).map((show) => show.id)).toEqual(["demo"]);
  });

  it("moves a deleted show to the trash, never the running one", async () => {
    await create({ name: "Old" });
    expect((await server.api("DELETE", "/api/shows/demo")).status).toBe(409);
    expect((await server.api("DELETE", "/api/shows/old")).status).toBe(200);
    expect((await server.api("DELETE", "/api/shows/old")).status).toBe(404);
    const [trashed] = await readdir(dataFile("shows/.trash"));
    expect(trashed).toMatch(/^old-/);
    await access(dataFile("shows/.trash", trashed ?? "", "show.json"));
  });
});

describe("show files", () => {
  it("exports a show and imports it as a new one with everything in it", async () => {
    await server.api("PUT", "/api/show/settings", { aiPublish: true, aiLiveControl: true, sounds: true });
    const { screen } = (await server.api<{ screen: { revision: number } }>("GET", "/api/screens/bridge")).body;
    await server.api("POST", "/api/screens/bridge/ops", { baseRevision: screen.revision, ops: [{ op: "meta", name: "Bridge B" }] });

    const response = await fetch(`${server.url()}/api/shows/demo/export`);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="demo-\d{4}-\d\d-\d\d\.zip"$/);
    const imported = await importZip(new Uint8Array(await response.arrayBuffer()));
    expect(imported).toMatchObject({ status: 201, body: { skipped: 0, show: { id: "demo-2", screens: 14, active: false } } });
    expect(imported.body.show.name).toMatch(/ \(imported\)$/);

    // What AI may do is not taken over from a file; everything else is.
    expect((await readData("shows/demo-2/show.json")).settings).toMatchObject({ aiPublish: false, aiLiveControl: false, sounds: true });
    expect((await readdir(dataFile("shows/demo-2"))).sort()).toEqual(["assets", "published", "screens", "show.json"]);
    for (const file of ["assets/viewscreen.webm", "published/bridge.json", `screens/.history/bridge/${screen.revision}.json`]) {
      expect(await readFile(dataFile("shows/demo-2", file))).toEqual(await readFile(dataFile("shows/demo", file)));
    }
    await server.api("POST", "/api/shows/demo-2/activate");
    expect((await overview()).screens.find((each) => each.id === "bridge")?.name).toBe("Bridge B");
    expect((await fetch(`${server.url()}/api/shows/nope/export`)).status).toBe(404);
  });

  it("accepts a show's folder zipped by hand and ignores files that are not a show's", async () => {
    const zip = await zipOf({
      "my-show/show.json": minimalShow("mine"),
      "my-show/screens/a.json": minimalScreen("a"),
      "my-show/screens/b.json": "{ broken",
      "my-show/runtime.json": { schemaVersion: 1, state: "x" },
      "my-show/assets/run.sh": "echo",
      "my-show/screens/.trash/a.json": "{}",
      "__MACOSX/show.json": "{}",
      "other/settings.json": "{}",
    });
    expect(await importZip(zip)).toMatchObject({ status: 201, body: { skipped: 1, show: { id: "mine", name: "Show mine" } } });
    expect((await readdir(dataFile("shows/mine"), { recursive: true })).sort()).toEqual(
      ["published", "published/a.json", "screens", "screens/a.json", "screens/b.json", "show.json"].map((file) => path.normalize(file)),
    );
  });

  it("refuses files that are not a show and leaves nothing behind", async () => {
    const good = await exportZip("demo");
    const bad: Array<[Uint8Array, RegExp]> = [
      [new TextEncoder().encode("not a zip"), /damaged/],
      [good.slice(0, good.length / 2), /damaged/],
      [await zipOf({ "readme.txt": "hi" }), /no show\.json/],
      [await zipOf({ "show.json": { id: "../../etc" } }), /not valid/],
      [await zipOf({ "show.json": "{" }), /not valid/],
    ];
    for (const [data, message] of bad) {
      const result = await importZip(data);
      expect(result.status).toBe(422);
      expect(result.body.error).toMatch(message);
    }
    expect((await server.api("POST", "/api/shows/import", {})).status).toBe(400);
    expect(await readdir(dataFile("shows"))).toEqual(["demo"]);
  });

  it("cannot be made to write outside the show's folder", async () => {
    const zip = Buffer.from(await zipOf({ "show.json": minimalShow("evil"), "assets/aaaaaaaa.png": "x" }));
    // Same length, so the zip stays well formed; yazl itself refuses to write such a name.
    const evil = Buffer.from(zip.toString("latin1").replaceAll("assets/aaaaaaaa.png", "../../../escape.png"), "latin1");
    expect((await importZip(new Uint8Array(evil))).status).toBe(422);
    await expect(access(dataFile("..", "escape.png"))).rejects.toThrow();
    expect(await readdir(dataFile("shows"))).toEqual(["demo"]);
  });
});

describe("with an editor token", () => {
  it("needs it to add, import, switch and delete shows", async () => {
    for (const [method, route] of [["POST", "/api/shows"], ["POST", "/api/shows/import"], ["POST", "/api/shows/demo/activate"], ["DELETE", "/api/shows/demo"]] as const) {
      expect((await server.api(method, route)).status).toBe(401);
    }
    expect((await server.api("POST", "/api/shows/demo/activate", undefined, { token: TOKEN })).status).toBe(200);
  });
});
