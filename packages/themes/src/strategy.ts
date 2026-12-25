import { random, seedOf } from "@interactive-displays/core";
import type { Point } from "./instruments.ts";

// Geometry for the tactical map and the warp core close-up. Both are drawn for the box they are in, in CSS pixels, so
// they fill it whatever its shape. Everything else is seeded from the node id, like stations.ts.

export interface Box {
  width: number;
  height: number;
}

const fixed = (value: number): string => value.toFixed(1);
const clamp = (value: number, min = 0, max = 1): number => Math.min(max, Math.max(min, value));

// ── Borders ────────────────────────────────────────────────────────────────

type Sample = (x: number, y: number) => number;
// The same, told which grid point it is asked for, so several outlines can share what they work out there.
type GridSample = (x: number, y: number, index: number) => number;

// The outline of every region where a field is above zero, as closed loops. Marching squares with the segments
// joined end to start, inside always on the left.
export const outlineOf = (sample: GridSample, { width, height }: Box, columns: number, rows: number): string => {
  // A margin around the box, so a region that runs off the edge has no border along it.
  const stepX = (width * 1.12) / columns;
  const stepY = (height * 1.12) / rows;
  const atX = (column: number) => column * stepX - width * 0.06;
  const atY = (row: number) => row * stepY - height * 0.06;
  const rim = (row: number, column: number) => row === 0 || column === 0 || row === rows || column === columns;
  const grid = Array.from({ length: rows + 1 }, (_, row) =>
    Array.from({ length: columns + 1 }, (__, column) => (rim(row, column) ? -1 : sample(atX(column), atY(row), row * (columns + 1) + column))),
  );
  const value = (row: number, column: number) => grid[row]?.[column] ?? -1;
  const next = new Map<string, { to: string; point: Point }>();
  const between = (a: number, b: number) => clamp(a / (a - b));

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const [a, b, c, d] = [value(row, column), value(row, column + 1), value(row + 1, column + 1), value(row + 1, column)];
      const sides = {
        top: { key: `h${row}/${column}`, point: { x: atX(column + between(a, b)), y: atY(row) } },
        right: { key: `v${row}/${column + 1}`, point: { x: atX(column + 1), y: atY(row + between(b, c)) } },
        bottom: { key: `h${row + 1}/${column}`, point: { x: atX(column + between(d, c)), y: atY(row + 1) } },
        left: { key: `v${row}/${column}`, point: { x: atX(column), y: atY(row + between(a, d)) } },
      };
      for (const [from, to] of CROSSINGS[(a > 0 ? 8 : 0) + (b > 0 ? 4 : 0) + (c > 0 ? 2 : 0) + (d > 0 ? 1 : 0)] ?? []) {
        next.set(sides[from].key, { to: sides[to].key, point: sides[from].point });
      }
    }
  }

  const loops: string[] = [];
  while (next.size > 0) {
    const points: Point[] = [];
    let key = next.keys().next().value;
    while (key !== undefined) {
      const step = next.get(key);
      next.delete(key);
      if (step) points.push(step.point);
      key = step?.to;
    }
    if (points.length > 2) loops.push(`M${points.map((point) => `${fixed(point.x)} ${fixed(point.y)}`).join("L")}Z`);
  }
  return loops.join("");
};

type Side = "top" | "right" | "bottom" | "left";

// Which sides of a cell the border runs between, by which corners are inside (top left 8, top right 4, bottom right 2,
// bottom left 1).
const CROSSINGS: readonly (readonly [Side, Side])[][] = [
  [],
  [["bottom", "left"]],
  [["right", "bottom"]],
  [["right", "left"]],
  [["top", "right"]],
  [["top", "right"], ["bottom", "left"]],
  [["top", "bottom"]],
  [["top", "left"]],
  [["left", "top"]],
  [["bottom", "top"]],
  [["left", "top"], ["right", "bottom"]],
  [["right", "top"]],
  [["left", "right"]],
  [["bottom", "right"]],
  [["left", "bottom"]],
  [],
];

// ── Tactical map ───────────────────────────────────────────────────────────

export interface Territory {
  faction: number;
  path: string;
  // Its part of all the space anyone holds, in percent.
  share: number;
  // Where its name stands and how big, next to the other names.
  label: Point & { scale: number };
}

export interface StarSystem extends Point {
  faction: number;
  name: string;
  contested: boolean;
  // Which side of its star the name stands on.
  side: 1 | -1;
}

export interface Fleet {
  name: string;
  side: "ours" | "theirs";
  // Where it is stationed and, for a fleet with orders, the curve it takes to its objective.
  from: Point;
  move?: { via: Point; to: Point; objective: string };
}

export interface MapPlan {
  territories: Territory[];
  zone: string;
  systems: StarSystem[];
  fleets: Fleet[];
  // Size of the names, in pixels.
  font: number;
  // Whether there is room to name fleets, objectives and systems.
  named: boolean;
}

export interface MapOptions {
  factions: readonly string[];
  systems: readonly string[];
  plan: "none" | "advance" | "incursion";
  fleets: number;
  contested: number;
  neutralZone: boolean;
}

// Where each power sits: we and the one we face across the middle, the others around the rim.
const HOMES: readonly Point[] = [
  { x: 0.25, y: 0.62 },
  { x: 0.74, y: 0.4 },
  { x: 0.3, y: 0.03 },
  { x: 0.86, y: 0.98 },
  { x: 0.02, y: 0.2 },
  { x: 1, y: 0.02 },
];
const HELD = 0.34;
const PLANS = ["none", "advance", "incursion"] as const;
const OBJECTIVES = ["ALPHA", "BETA", "GAMMA", "DELTA", "EPSILON", "ZETA"] as const;

export const curveAt = (from: Point, via: Point, to: Point, t: number): Point => ({
  x: (1 - t) ** 2 * from.x + 2 * t * (1 - t) * via.x + t ** 2 * to.x,
  y: (1 - t) ** 2 * from.y + 2 * t * (1 - t) * via.y + t ** 2 * to.y,
});

// Which way a fleet faces, 1 to the right: along its orders, or as one without any that waits to our right.
export const aheadOf = ({ side, from, move }: Fleet): 1 | -1 => (move ? (move.to.x < from.x ? -1 : 1) : side === "ours" ? 1 : -1);

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const overlaps = (a: Rect, b: Rect): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const around = ({ x, y }: Point, halfWidth: number, halfHeight: number): Rect => ({
  left: x - halfWidth,
  right: x + halfWidth,
  top: y - halfHeight,
  bottom: y + halfHeight,
});

// Rough width of a name in the condensed capitals of the themes; generous, so names keep apart in any of them.
const textWidth = (text: string, font: number): number => text.length * font * 0.6;

// How strongly each power holds a point: a few overlapping spheres of influence around its home, bent a little so
// that no border is a perfect arc.
const influences = (seedKey: string, count: number, { width, height }: Box): Sample[] => {
  const seed = seedOf(`${seedKey}/space`);
  const reach = Math.sqrt(width * height);
  const phase = random(seed, 0) * Math.PI * 2;
  return HOMES.slice(0, count).map((home, faction) => {
    const size = faction < 2 ? 0.17 : 0.12;
    const spheres = Array.from({ length: 5 }, (_, index) => {
      const angle = (index / 4) * Math.PI * 2 + random(seed, faction * 20 + index) * 1.4;
      const away = index === 0 ? 0 : 0.1 + random(seed, faction * 20 + index + 8) * (faction < 2 ? 0.14 : 0.08);
      return { x: home.x * width + Math.cos(angle) * away * width, y: home.y * height + Math.sin(angle) * away * height * 1.2, size: size * reach * (index === 0 ? 1.15 : 0.8) };
    });
    return (x, y) => {
      const bentX = x + Math.sin((y / reach) * 21 + phase) * reach * 0.012 + Math.sin((y / reach) * 47 + phase * 2) * reach * 0.006;
      const bentY = y + Math.sin((x / reach) * 19 - phase) * reach * 0.014 + Math.sin((x / reach) * 41 + phase) * reach * 0.006;
      return spheres.reduce((sum, sphere) => sum + Math.exp(-((bentX - sphere.x) ** 2 + (bentY - sphere.y) ** 2) / (2 * sphere.size ** 2)), 0);
    };
  });
};

const fleetsOf = (seedKey: string, count: number, plan: MapOptions["plan"], { width, height }: Box): Fleet[] => {
  const seed = seedOf(`${seedKey}/fleets`);
  const [ours, theirs] = [HOMES[0] ?? { x: 0, y: 0 }, HOMES[1] ?? { x: 1, y: 1 }];
  const start = { x: ours.x * width, y: ours.y * height };
  const along = { x: theirs.x * width - start.x, y: theirs.y * height - start.y };
  const length = Math.hypot(along.x, along.y);
  // Lanes run side by side across the border, as far apart as the box allows.
  const across = { x: -along.y / length, y: along.x / length };
  const spread = Math.min(height * 0.62, width * 0.8);
  const at = (share: number, lane: number): Point => ({
    x: clamp(start.x + along.x * share + across.x * lane * spread, width * 0.05, width * 0.9),
    y: clamp(start.y + along.y * share + across.y * lane * spread, height * 0.08, height * 0.92),
  });
  const laneOf = (index: number) => (index + 0.5) / count - 0.5;
  return (["ours", "theirs"] as const).flatMap((side) => {
    const attacks = plan === (side === "ours" ? "advance" : "incursion");
    const post = (share: number) => (side === "ours" ? share : 1 - share);
    return Array.from({ length: count }, (_, index): Fleet => {
      // Defenders stand between the lanes of an attack.
      const lane = laneOf(index) + (plan !== "none" && !attacks ? 0.42 / count : 0);
      const number = 1 + index * 3 + Math.floor(random(seed, index + (side === "ours" ? 0 : 30)) * 3);
      const from = at(post(attacks ? 0.08 : 0.24), lane);
      const name = side === "ours" ? `FLEET ${number}` : `GROUP ${number}`;
      if (!attacks) return { name, side, from };
      const to = at(post(0.86 + random(seed, index + 60) * 0.16), laneOf(index) * 0.86);
      const bow = (random(seed, index + 90) - 0.5) * spread * 0.2;
      const via = { x: (from.x + to.x) / 2 + across.x * bow, y: (from.y + to.y) / 2 + across.y * bow };
      return { name, side, from, move: { via, to, objective: OBJECTIVES[index] ?? "OMEGA" } };
    });
  });
};

const COLUMNS = 72;
const ROWS = 48;
const LABEL_SCALES = [1.5, 1.25, 1, 0.8] as const;
const COUNT_X = 40;
const COUNT_Y = 26;

export const mapPlan = (seedKey: string, options: MapOptions, box: Box): MapPlan => {
  const { width, height } = box;
  const { factions } = options;
  const holds = influences(seedKey, factions.length, box);
  const strengths = (x: number, y: number) => holds.map((hold) => hold(x, y));
  const onGrid: number[][] = [];
  const strengthsAt = (x: number, y: number, index: number) => (onGrid[index] ??= strengths(x, y));
  const gapBetween = (a: number, b: number) => (options.neutralZone && a + b === 1 ? 0.24 : 0.035);
  // Above zero where a power holds the point: strong enough there, and stronger than everyone else.
  const lead = (faction: number, all: readonly number[]): number =>
    (all[faction] ?? 0) - all.reduce((most, strength, other) => (other === faction ? most : Math.max(most, strength + gapBetween(faction, other))), HELD);

  const font = clamp(Math.min(width / 46, height / 24), 8, 64);
  const fleets = fleetsOf(seedKey, options.fleets, options.plan, box);

  // Names keep clear of the fleets whatever the plan is, so nothing on the map jumps when the plan changes.
  const everyPlan = PLANS.flatMap((plan) => fleetsOf(seedKey, options.fleets, plan, box));
  const taken: Rect[] = everyPlan.flatMap((fleet) => {
    const { name, from, move } = fleet;
    const ahead = aheadOf(fleet);
    return [
      around({ x: from.x - (ahead * textWidth(name, font)) / 2, y: from.y }, textWidth(name, font) / 2 + font, font),
      ...(move
        ? [
            ...Array.from({ length: 13 }, (_, step) => around(curveAt(from, move.via, move.to, step / 12), font * 0.9, font * 0.9)),
            around({ x: move.to.x + (ahead * textWidth(move.objective, font)) / 2, y: move.to.y }, textWidth(move.objective, font) / 2 + font * 1.4, font),
          ]
        : []),
    ];
  });
  const isFree = (rect: Rect) => !taken.some((other) => overlaps(rect, other));
  // The sector letters and numbers run along the left and the bottom.
  const fits = (rect: Rect) => rect.left > font && rect.top > 0 && rect.right < width && rect.bottom < height - font;

  const cells = Array.from({ length: COUNT_X * COUNT_Y }, (_, index) => {
    const x = (((index % COUNT_X) + 0.5) / COUNT_X) * width;
    const y = ((Math.floor(index / COUNT_X) + 0.5) / COUNT_Y) * height;
    const all = strengths(x, y);
    const owner = factions.findIndex((_, faction) => lead(faction, all) > 0);
    return { x, y, all, owner, lead: owner < 0 ? 0 : lead(owner, all) };
  });
  const held = Math.max(1, cells.filter((cell) => cell.owner >= 0).length);

  const territories = factions.map((name, faction): Territory => {
    const own = cells.filter((cell) => cell.owner === faction).sort((a, b) => b.lead - a.lead);
    const rectOf = (point: Point, scale: number) => around(point, textWidth(name, font * scale) / 2 + font * 0.4, font * scale * 0.9);
    const holdsAll = ({ left, right, top, bottom }: Rect) =>
      [left, right].every((x) => [top, bottom].every((y) => lead(faction, strengths(x, y)) > 0));
    // As big as it goes inside its own borders, clear of the plan; a sliver of space gets a small name at its edge.
    const placed = LABEL_SCALES.flatMap((scale) => {
      const cell = own.find((each) => fits(rectOf(each, scale)) && isFree(rectOf(each, scale)) && holdsAll(rectOf(each, scale)));
      return cell ? [{ x: cell.x, y: cell.y, scale }] : [];
    })[0];
    const small = LABEL_SCALES[LABEL_SCALES.length - 1] ?? 1;
    const reach = textWidth(name, font * small) / 2 + font * 0.4;
    const spare = own[0] ?? { x: width / 2, y: height / 2 };
    const label = placed ?? { x: clamp(spare.x, Math.min(reach, width / 2), Math.max(width - reach, width / 2)), y: clamp(spare.y, font, Math.max(font, height - font)), scale: small };
    taken.push(rectOf(label, label.scale));
    return {
      faction,
      path: outlineOf((x, y, index) => lead(faction, strengthsAt(x, y, index)), box, COLUMNS, ROWS),
      share: (own.length / held) * 100,
      label,
    };
  });

  // Between the two powers, where both reach and neither holds.
  const zone = options.neutralZone
    ? outlineOf(
        (x, y, index) => {
          const [ours = 0, theirs = 0, ...others] = strengthsAt(x, y, index);
          const most = Math.max(ours, theirs);
          return Math.min(0.2 - Math.abs(ours - theirs), most - HELD, most - Math.max(0, ...others) - 0.04);
        },
        box,
        COLUMNS,
        ROWS,
      )
    : "";

  const seed = seedOf(`${seedKey}/systems`);
  const shuffled = cells.filter((cell) => cell.owner >= 0).map((cell, index) => ({ cell, order: random(seed, index) })).sort((a, b) => a.order - b.order);
  const others = Math.max(0, factions.length - 2);
  const named = width >= 180 && height >= 120;
  const systems = (named ? options.systems : []).flatMap((name, index): (StarSystem & { tension: number })[] => {
    const turn = index % (others > 0 ? 3 : 2);
    const faction = turn < 2 ? turn : 2 + (Math.floor(index / 3) % others);
    const wide = textWidth(name, font * 0.85);
    for (const { cell } of shuffled) {
      if (cell.owner !== faction || cell.lead < 0.03) continue;
      const side = cell.x + wide + font * 2 > width ? -1 : 1;
      const rect = around({ x: cell.x + side * (wide / 2 + font * 0.4), y: cell.y }, wide / 2 + font * 0.9, font * 0.85);
      if (!fits(rect) || !isFree(rect)) continue;
      taken.push(rect);
      return [{ x: cell.x, y: cell.y, faction, name, contested: false, side, tension: Math.abs((cell.all[0] ?? 0) - (cell.all[1] ?? 0)) }];
    }
    // No room left for it: a small map names fewer systems.
    return [];
  });
  // The ones fought over are those nearest the border, on the side the plan attacks.
  const attacked = options.plan === "advance" ? [1] : options.plan === "incursion" ? [0] : [0, 1];
  const fought = new Set(
    systems
      .filter((system) => attacked.includes(system.faction))
      .sort((a, b) => a.tension - b.tension)
      .slice(0, options.contested)
      .map((system) => system.name),
  );
  return { territories, zone, fleets, font, named, systems: systems.map(({ tension: _tension, ...system }) => ({ ...system, contested: fought.has(system.name) })) };
};

// How far along its orders a fleet is, 0 to 1: they leave one after another and all arrive at the end.
export const fleetProgress = (index: number, count: number, progress: number): number => {
  const late = count > 1 ? (index / (count - 1)) * 0.3 : 0;
  return clamp((progress / 100 - late) / (1 - late));
};

// ── Warp core ──────────────────────────────────────────────────────────────

export interface Coil {
  y: number;
  height: number;
  width: number;
  // 0 at the injector, 1 at the chamber: when a pulse passes.
  reach: number;
  upper: boolean;
}

export interface Callout {
  id: "matter" | "deuterium" | "upper" | "conduit" | "crystal" | "lower" | "antimatter" | "field";
  side: -1 | 1;
  // Where on the core it points, where its line turns level, and the height its text stands at.
  at: Point;
  turn: number;
  y: number;
}

export interface CoreLayout {
  middle: Point;
  // Half width and half height of the reaction chamber.
  chamber: Box;
  injector: Box;
  tube: number;
  coils: Coil[];
  // Distance of the conduits' centre lines from the middle, and how thick they are.
  conduit: { offset: number; thickness: number };
  callouts: Callout[];
  font: number;
}

export const coreLayout = ({ width, height }: Box, count: number, callouts: boolean): CoreLayout => {
  // Callouts need room on both sides of the core.
  const called = callouts && width > height * 0.95 && height > 110;
  const half = Math.min(width * (called ? 0.1 : 0.24), height * 0.125);
  const middle = { x: width / 2, y: height / 2 };
  const chamber = { width: half * 1.25, height: height * 0.115 };
  const injector = { width: half * 0.95, height: height * 0.075 };
  const run = middle.y - chamber.height - injector.height;
  const pitch = run / count;
  const coils = [true, false].flatMap((upper) =>
    Array.from({ length: count }, (_, index): Coil => {
      const reach = (index + 0.5) / count;
      const fromEdge = injector.height + pitch * (index + 0.5);
      return { y: upper ? fromEdge : height - fromEdge, height: pitch * 0.72, width: half * (0.72 + reach * 0.3), reach, upper };
    }),
  );
  const font = clamp(Math.min(width / 44, height / 23), 8, 60);
  const conduit = { offset: chamber.height * 0.42, thickness: chamber.height * 0.34 };
  const point = (id: Callout["id"], side: Callout["side"], reach: number, y: number, from = y * height): Callout => {
    const at = { x: middle.x + side * reach, y: from };
    return { id, side, y: y * height, at, turn: at.x + side * Math.abs(from - y * height) * 0.5 };
  };
  return {
    middle,
    chamber,
    injector,
    tube: half * 0.34,
    coils,
    conduit,
    callouts: called
      ? [
          point("matter", -1, injector.width, 0.07),
          point("deuterium", 1, injector.width, 0.07),
          point("upper", -1, half * 0.95, 0.27),
          point("crystal", 1, chamber.width * 0.81, 0.27, middle.y - chamber.height * 0.72),
          point("lower", -1, half * 0.95, 0.73),
          point("conduit", 1, chamber.width * 1.4, 0.73, middle.y + conduit.offset),
          point("antimatter", -1, injector.width, 0.93),
          point("field", 1, injector.width, 0.93),
        ]
      : [],
    font,
  };
};
