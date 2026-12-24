import { describe, expect, it } from "vitest";
import { beamSpecks, deckContacts, drawOf, feedsOf, integrityOf, logLines, padsOf, patternsOf, roomsOf } from "./stations.ts";

describe("transporter", () => {
  it("keeps every pad on the platform, back ones first, with one in the middle of a big one", () => {
    for (let count = 1; count <= 9; count += 1) {
      const pads = padsOf(count);
      expect(pads).toHaveLength(count);
      expect(new Set(pads.map((pad) => `${pad.x.toFixed(1)} ${pad.y.toFixed(1)}`)).size).toBe(count);
      expect(pads.every((pad, index) => index === 0 || pad.y >= (pads[index - 1]?.y ?? 0) - 1e-6)).toBe(true);
      expect(pads.some((pad) => pad.x === 100 && pad.y === 98)).toBe(count >= 7 || count === 1);
    }
  });

  it("puts each person on a pad of their own, never more than there are pads", () => {
    expect(patternsOf("t", 6, 3, 1).map(({ pad, failing }) => [pad, failing])).toEqual([[1, true], [3, false], [5, false]]);
    const full = patternsOf("t", 4, 9, 0);
    expect(new Set(full.map((pattern) => pattern.pad))).toEqual(new Set([0, 1, 2, 3]));
  });

  it("reads a sound pattern as near perfect and a failing one as far from it", () => {
    for (const now of [0, 3_000, 90_000]) {
      expect(integrityOf("t", 0, false, now)).toBeGreaterThan(97);
      expect(integrityOf("t", 0, false, now)).toBeLessThanOrEqual(100);
      expect(integrityOf("t", 0, true, now)).toBeLessThan(60);
    }
    expect(beamSpecks("t", 2)).toEqual(beamSpecks("t", 2));
  });
});

describe("power flow", () => {
  it("feeds every load from one source and draws nothing where the power failed", () => {
    const feeds = feedsOf("grid", 2, 6, 2, 70);
    expect(feeds.map((feed) => feed.source)).toEqual([0, 1, 0, 1, 0, 1]);
    expect(feeds.filter((feed) => feed.failed)).toHaveLength(2);
    for (const feed of feeds) {
      expect(feed.path).toMatch(/^M0 [\d.]+H[\d.]+V[\d.]+H100$/);
      expect(drawOf("grid", feed, 70, 4_000) === 0).toBe(feed.failed);
    }
  });

  it("draws more when the grid is driven harder", () => {
    const [feed] = feedsOf("grid", 1, 2, 0, 50);
    if (!feed) throw new Error("no feed");
    expect(drawOf("grid", feed, 100, 0)).toBeGreaterThan(drawOf("grid", feed, 10, 0));
  });
});

describe("deck plan", () => {
  it("seals as many rooms as asked and keeps them as more are sealed", () => {
    const shut = (count: number) => roomsOf("deck", count).filter((room) => room.sealed).map((room) => room.id);
    expect(shut(0)).toEqual([]);
    expect(shut(3)).toHaveLength(3);
    expect(shut(5)).toEqual(expect.arrayContaining(shut(3)));
    expect(new Set(roomsOf("deck", 0).map((room) => room.id)).size).toBe(44);
  });

  it("walks people along the corridors, inside the hull", () => {
    const before = deckContacts("deck", 8, 2, 0);
    const after = deckContacts("deck", 8, 2, 60_000);
    expect(before.filter((contact) => contact.intruder)).toHaveLength(2);
    expect(after.map((contact) => contact.id)).toEqual(before.map((contact) => contact.id));
    expect(after.some((contact, index) => contact.x !== before[index]?.x)).toBe(true);
    for (const { x, y, section } of after) {
      expect(((x - 100) / 96) ** 2 + ((y - 60) / 56) ** 2).toBeLessThan(1);
      expect(section).toMatch(/^(0[1-9]|1\d|2[0-4])-[AB]$/);
    }
  });
});

describe("message log", () => {
  const messages = ["OPS: Shuttle docked", "All hands to stations", "ENG: Core stable"];

  it("brings one new message on top every few seconds and starts over at the end", () => {
    const now = logLines(messages, 3, 5, 5_000);
    const next = logLines(messages, 3, 5, 10_000);
    expect(next.slice(1)).toEqual(now.slice(0, 2));
    expect(next[0]?.key).toBe((now[0]?.key ?? 0) + 1);
    expect(logLines(messages, 6, 5, 0).map((line) => line.text)).toEqual(["Shuttle docked", "Core stable", "All hands to stations", "Shuttle docked", "Core stable", "All hands to stations"]);
  });

  it("splits off the sender where there is one", () => {
    expect(logLines(messages, 3, 5, 0).map((line) => line.from)).toEqual(["OPS", "ENG", ""]);
  });
});
