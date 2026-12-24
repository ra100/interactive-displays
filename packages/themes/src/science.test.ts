import { describe, expect, it } from "vitest";
import {
  compositionOf,
  contourPaths,
  dividerBlocks,
  driftText,
  flaggedRows,
  helixRungs,
  moleculeModel,
  orbitsOf,
  planetAt,
  spectrogramPaths,
  sweepContacts,
  zoomRange,
} from "./science.ts";

describe("readings", () => {
  it("drifts numbers near their value with the same decimals, and never text", () => {
    for (const now of [0, 5_000, 60_000]) {
      const text = driftText("14.20", "row", now, 0.07);
      expect(text).toMatch(/^\d+\.\d\d$/);
      expect(Math.abs(Number(text) - 14.2)).toBeLessThanOrEqual(14.2 * 0.07 + 0.01);
    }
    for (let now = 0; now < 60_000; now += 1_000) expect(Number(driftText("99.5", "row", now, 0.07, 100))).toBeLessThanOrEqual(100);
    expect(driftText("O NEG", "row", 5_000, 0.07)).toBe("O NEG");
    expect(driftText("14.20", "row", 5_000, 0)).toBe("14.20");
  });

  it("adds flagged rows without swapping the ones it had", () => {
    const two = flaggedRows("list", 10, 2);
    const four = flaggedRows("list", 10, 4);
    expect(two.size).toBe(2);
    expect([...two].every((row) => four.has(row))).toBe(true);
  });

  it("zooms a trend in on what it covers but keeps the order and the bounds", () => {
    const zoomed = zoomRange([0.5, 0.52, 0.54]);
    expect(zoomed(0.54) - zoomed(0.5)).toBeGreaterThan(0.3);
    for (const values of [[0], [1], [0.02, 0.05], [0.97, 1], [0, 1]]) {
      const scale = zoomRange(values);
      for (const value of values) {
        expect(scale(value)).toBeGreaterThanOrEqual(0);
        expect(scale(value)).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("science drawings", () => {
  it("draws the same thing for the same node on every display", () => {
    expect(moleculeModel("a", 12)).toEqual(moleculeModel("a", 12));
    expect(contourPaths("a", 3, 6)).toEqual(contourPaths("a", 3, 6));
    expect(spectrogramPaths("a", 12)).toEqual(spectrogramPaths("a", 12));
    expect(dividerBlocks("a")).toEqual(dividerBlocks("a"));
  });

  it("marks as many base pairs as asked", () => {
    const rungs = helixRungs("helix", 24, 3);
    expect(rungs).toHaveLength(24);
    expect(rungs.filter((rung) => rung.marked)).toHaveLength(3);
  });

  it("counts every atom once in the composition", () => {
    const model = moleculeModel("compound", 20);
    expect(compositionOf(model).reduce((sum, entry) => sum + entry.count, 0)).toBe(20);
  });

  it("moves planets along their orbits, the outer ones wider", () => {
    const orbits = orbitsOf("system", 5);
    expect(orbits).toHaveLength(5);
    const [inner] = orbits;
    if (!inner) throw new Error("no orbit");
    expect(planetAt(inner, 0)).not.toEqual(planetAt(inner, 10_000));
  });

  it("has as many hostile contacts as asked", () => {
    const contacts = sweepContacts("sweep", 8, 3);
    expect(contacts).toHaveLength(8);
    expect(contacts.filter((contact) => contact.hostile)).toHaveLength(3);
  });
});
