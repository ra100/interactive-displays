import { describe, expect, it } from "vitest";
import { coreLayout, fleetProgress, type MapOptions, mapPlan, outlineOf } from "./strategy.ts";

const box = { width: 960, height: 540 };
const options: MapOptions = {
  factions: ["US", "THEM", "NORTH", "SOUTH"],
  systems: ["SOL", "ROMULUS", "QO'NOS", "VULCAN", "REMUS", "CARDASSIA", "ANDORIA", "RATOR"],
  plan: "none",
  fleets: 3,
  contested: 0,
  neutralZone: true,
};

describe("borders", () => {
  it("closes a loop around every region and finds none where there is none", () => {
    const circles = (x: number, y: number) => Math.max(80 - Math.hypot(x - 200, y - 270), 80 - Math.hypot(x - 700, y - 270));
    const path = outlineOf(circles, box, 72, 48);
    expect(path.match(/M/g)).toHaveLength(2);
    expect(path.match(/Z/g)).toHaveLength(2);
    for (const [, x, y] of path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)) expect(Math.abs(circles(Number(x), Number(y)))).toBeLessThan(3);
    expect(outlineOf(() => -1, box, 20, 20)).toBe("");
  });
});

describe("tactical map", () => {
  it("draws the same map for the same node, with space for every power", () => {
    for (const seed of ["a", "b", "map", "tac-map", "main-1"]) {
      const map = mapPlan(seed, options, box);
      expect(mapPlan(seed, options, box)).toEqual(map);
      expect(map.territories.every((territory) => territory.path !== "" && territory.share > 0)).toBe(true);
      expect(map.territories.reduce((sum, territory) => sum + territory.share, 0)).toBeCloseTo(100);
      expect(map.zone).not.toBe("");
      expect(map.fleets).toHaveLength(6);
    }
    expect(mapPlan("a", { ...options, neutralZone: false }, box).zone).toBe("");
  });

  it("keeps the name of every power inside the box", () => {
    const factions = ["FEDERATION", "ROMULAN EMPIRE", "KLINGON EMPIRE", "CARDASSIAN UNION", "FERENGI ALLIANCE", "THOLIAN ASSEMBLY"];
    for (const seed of ["a", "b", "c", "map-theatre"]) {
      const { territories, font } = mapPlan(seed, { ...options, factions, plan: "advance" }, box);
      for (const { faction, label } of territories) {
        const half = ((factions[faction] ?? "").length * font * label.scale * 0.6) / 2;
        expect(label.x - half).toBeGreaterThanOrEqual(0);
        expect(label.x + half).toBeLessThanOrEqual(box.width);
      }
    }
  });

  it("gives orders to the side whose plan it is", () => {
    const moving = (plan: MapOptions["plan"]) => mapPlan("a", { ...options, plan }, box).fleets.flatMap((fleet) => (fleet.move ? [fleet.side] : []));
    expect(moving("none")).toEqual([]);
    expect(moving("advance")).toEqual(["ours", "ours", "ours"]);
    expect(moving("incursion")).toEqual(["theirs", "theirs", "theirs"]);
    for (const { from, move } of mapPlan("a", { ...options, plan: "advance" }, box).fleets) if (move) expect(move.to.x).toBeGreaterThan(from.x);
  });

  it("contests as many systems as asked, only ours and theirs, and moves none of them", () => {
    const calm = mapPlan("a", options, box);
    const fought = mapPlan("a", { ...options, contested: 3 }, box);
    expect(fought.systems.map(({ x, y }) => [x, y])).toEqual(calm.systems.map(({ x, y }) => [x, y]));
    expect(fought.systems.filter((system) => system.contested)).toHaveLength(3);
    expect(fought.systems.every((system) => !system.contested || system.faction < 2)).toBe(true);
    const invaded = mapPlan("a", { ...options, contested: 2, plan: "incursion" }, box);
    expect(invaded.systems.filter((system) => system.contested).map((system) => system.faction)).toEqual([0, 0]);
  });

  it("leaves every name where it is when the plan changes", () => {
    const places = (plan: MapOptions["plan"]) => {
      const { systems, territories } = mapPlan("map-theatre", { ...options, plan }, box);
      return [systems.map(({ name, x, y }) => [name, x, y]), territories.map((territory) => territory.label)];
    };
    expect(places("incursion")).toEqual(places("none"));
    expect(places("advance")).toEqual(places("none"));
  });

  it("keeps names inside the box whatever its shape, and leaves out those that do not fit", () => {
    for (const shape of [box, { width: 300, height: 900 }, { width: 1600, height: 200 }, { width: 120, height: 90 }]) {
      const map = mapPlan("a", options, shape);
      expect(map.systems.length).toBeLessThanOrEqual(options.systems.length);
      for (const { x, y } of map.systems) {
        expect(x > 0 && x < shape.width && y > 0 && y < shape.height).toBe(true);
      }
    }
  });

  it("sends fleets off one after another, all there at the end", () => {
    expect([0, 1, 2].map((index) => fleetProgress(index, 3, 0))).toEqual([0, 0, 0]);
    expect([0, 1, 2].map((index) => fleetProgress(index, 3, 100))).toEqual([1, 1, 1]);
    expect(fleetProgress(0, 3, 40)).toBeGreaterThan(fleetProgress(2, 3, 40));
    expect(fleetProgress(0, 1, 40)).toBeCloseTo(0.4);
  });
});

describe("warp core", () => {
  it("stacks the coils between the injectors and the chamber on both sides", () => {
    const core = coreLayout(box, 6, true);
    expect(core.coils).toHaveLength(12);
    for (const coil of core.coils) {
      const edge = coil.upper ? coil.y : box.height - coil.y;
      expect(edge - coil.height / 2).toBeGreaterThanOrEqual(core.injector.height);
      expect(edge + coil.height / 2).toBeLessThanOrEqual(box.height / 2 - core.chamber.height);
    }
  });

  it("calls out its parts only where there is room beside it", () => {
    expect(coreLayout(box, 6, true).callouts).toHaveLength(8);
    expect(coreLayout(box, 6, false).callouts).toHaveLength(0);
    expect(coreLayout({ width: 200, height: 600 }, 6, true).callouts).toHaveLength(0);
  });
});
