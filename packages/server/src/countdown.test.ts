import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { decorCatalog } from "@interactive-displays/themes/manifest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SEED_DIR } from "./paths.ts";
import { createShowService, type ShowService } from "./showService.ts";
import { ensureSeeded, loadActiveShow } from "./storage/repository.ts";

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
let dataDir: string;

const open = async () => {
  const loaded = await loadActiveShow(dataDir, decorCatalog, log);
  return createShowService({ dataDir, decor: decorCatalog, log, loaded });
};

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), "displays-countdown-"));
  await ensureSeeded(dataDir, SEED_DIR, log);
  vi.useFakeTimers({ toFake: ["Date"], now: 1_000_000 });
});

afterEach(async () => {
  vi.useRealTimers();
  await rm(dataDir, { recursive: true, force: true });
});

const destruct = { id: "destruct", label: "Auto-destruct", scope: "shared", source: { kind: "countdown", seconds: 90, atZero: "breach" } };
const withCountdown = async () => {
  const service = await open();
  const defined = await service.defineSignals([...(service.loaded()?.show.signals ?? []), destruct]);
  expect(defined.ok).toBe(true);
  return service;
};
const pass = (service: ShowService, ms: number) => {
  vi.setSystemTime(Date.now() + ms);
  service.tickSignals();
};
const left = (service: ShowService) => service.signalValues()["destruct"];

describe("countdowns", () => {
  it("waits at the top, counts whole seconds, holds and carries on", async () => {
    const service = await withCountdown();
    const values: unknown[] = [];
    service.subscribe((event) => event.type === "signals" && "destruct" in event.values && values.push(event.values["destruct"]));
    pass(service, 5000);
    expect(left(service)).toBe(90);

    expect(service.commandCountdown("destruct", "start")).toEqual({ ok: true, value: 90 });
    expect(service.countdowns()).toEqual(["destruct"]);
    for (let step = 0; step < 8; step += 1) pass(service, 250);
    // One update a second, not one per tick.
    expect(values).toEqual([90, 89, 88]);

    service.commandCountdown("destruct", "hold");
    pass(service, 60_000);
    expect(left(service)).toBe(88);
    service.commandCountdown("destruct", "start");
    pass(service, 8000);
    expect(left(service)).toBe(80);
    service.commandCountdown("destruct", "restart");
    expect(left(service)).toBe(90);
    service.commandCountdown("destruct", "reset");
    pass(service, 8000);
    expect(left(service)).toBe(90);
  });

  it("runs its cue once at zero, and starts from the top again", async () => {
    const service = await withCountdown();
    service.commandCountdown("destruct", "start");
    pass(service, 90_000);
    await vi.waitFor(() => expect(service.lastCue()).toBe("breach"));
    expect(service.state()).toBe("damaged");
    expect(left(service)).toBe(0);
    expect(service.countdowns()).toEqual([]);
    await service.runCue("top");
    pass(service, 90_000);
    await service.setPanel({});
    expect(service.lastCue()).toBe("top");
    service.commandCountdown("destruct", "start");
    expect(left(service)).toBe(90);
  });

  it("does not light the displays up again after a blackout", async () => {
    const service = await withCountdown();
    service.commandCountdown("destruct", "start");
    await service.setState("blackout");
    pass(service, 90_000);
    await service.setPanel({});
    expect(service.state()).toBe("blackout");
    expect(service.lastCue()).toBeNull();
  });

  it("follows cues, and goes back to its top with them", async () => {
    const service = await withCountdown();
    expect(await service.defineCues([{ id: "arm", label: "Arm", countdowns: { destruct: "restart" } }])).toMatchObject({ ok: true });
    await service.go();
    pass(service, 10_000);
    expect(left(service)).toBe(80);
    await service.resetCues();
    expect(service.countdowns()).toEqual([]);
    expect(left(service)).toBe(90);
    expect(await service.defineCues([{ id: "bad", label: "Bad", countdowns: { shields: "start" } }])).toMatchObject({
      ok: false,
      issues: [{ path: "0.countdowns.shields" }],
    });
  });

  it("comes back held after a restart", async () => {
    const service = await withCountdown();
    service.commandCountdown("destruct", "start");
    pass(service, 30_000);
    await service.flush();
    expect(JSON.parse(await readFile(path.join(dataDir, "shows/demo/runtime.json"), "utf8")).signals.destruct).toBe(60);
    const again = await open();
    pass(again, 30_000);
    expect(left(again)).toBe(60);
    expect(again.countdowns()).toEqual([]);
  });

  it("refuses signals that are not countdowns", async () => {
    const service = await withCountdown();
    expect(service.commandCountdown("shields", "start")).toMatchObject({ ok: false, status: 409 });
    expect(service.commandCountdown("nope", "start")).toMatchObject({ ok: false, status: 404 });
    expect(service.setSignal("destruct", { value: 3 })).toMatchObject({ ok: false, status: 409 });
  });
});
