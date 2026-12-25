import { type DisplaySnapshot, PROTOCOL_VERSION } from "@interactive-displays/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPictureKeeper, readPicture, SAVE_VALUES_MS } from "./lastPicture.ts";

const snapshot = (overrides: Partial<DisplaySnapshot> = {}): DisplaySnapshot => ({
  protocol: PROTOCOL_VERSION,
  show: { id: "demo", name: "Demo", theme: { id: "base" }, states: [{ id: "normal", label: "Normal", effect: "none" }], signals: [], sounds: false },
  state: "normal",
  signals: { shields: 40, hull: 90 },
  display: { id: "bridge-1", scale: 1, panel: { inches: 90, buttonCm: 1.5 } },
  screen: null,
  preview: false,
  navigated: false,
  ...overrides,
});

describe("last picture", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("brings back the snapshot with the latest state and values", () => {
    const keeper = createPictureKeeper("bridge-1");
    keeper.snapshot(snapshot());
    keeper.signals({ shields: 10 });
    keeper.state("red-alert");
    expect(readPicture("bridge-1")).toEqual(snapshot({ state: "red-alert", signals: { shields: 10, hull: 90 } }));
  });

  it("writes changing values only now and then", () => {
    const keeper = createPictureKeeper("bridge-1");
    keeper.snapshot(snapshot());
    keeper.signals({ shields: 30 });
    keeper.signals({ shields: 20 });
    expect(readPicture("bridge-1")?.signals["shields"]).toBe(40);
    vi.advanceTimersByTime(SAVE_VALUES_MS);
    expect(readPicture("bridge-1")?.signals["shields"]).toBe(20);
  });

  it("keeps what was on air, not a draft preview", () => {
    const keeper = createPictureKeeper("bridge-1");
    keeper.snapshot(snapshot());
    keeper.snapshot(snapshot({ preview: true, state: "draft" }));
    expect(readPicture("bridge-1")).toEqual(snapshot());
  });

  it("ignores a picture from another version, a broken one and none at all", () => {
    expect(readPicture("bridge-1")).toBeNull();
    createPictureKeeper("bridge-1").snapshot(snapshot({ protocol: PROTOCOL_VERSION - 1 }));
    expect(readPicture("bridge-1")).toBeNull();
    localStorage.setItem("interactive-displays.picture.bridge-1", "{");
    expect(readPicture("bridge-1")).toBeNull();
  });
});
