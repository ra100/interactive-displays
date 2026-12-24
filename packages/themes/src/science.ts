import { random, seedOf, wander } from "@interactive-displays/core";
import type { Point } from "./instruments.ts";

// Geometry and made-up data for the readout, science and medical widgets, shared by every theme. Seeded from the
// node id and worked out from the shared clock, so every display draws the same thing at the same moment.

const fixed = (value: number): string => value.toFixed(2);

const NUMERIC = /^-?\d+(\.\d+)?$/;

export const DRIFT = { still: 0, calm: 0.015, busy: 0.07 } as const;

// A reading drifting around the value it was given, with as many decimals and never past a most (100 for a share);
// text stays as it is.
export const driftText = (value: string, seedKey: string, now: number, amount: number, most = Number.POSITIVE_INFINITY): string => {
  if (amount === 0 || !NUMERIC.test(value)) return value;
  const decimals = value.split(".")[1]?.length ?? 0;
  const swing = (wander(seedOf(seedKey), now / 2600) - 0.5) * 2;
  const given = Number(value);
  return Math.min(given * (1 + swing * amount), Math.max(most, given)).toFixed(decimals);
};

// How full a row's level bar is: a resting level per row that drifts with the number.
export const driftLevel = (seedKey: string, now: number, amount: number): number => {
  const seed = seedOf(`${seedKey}/level`);
  const swing = (wander(seed, now / 2600) - 0.5) * 2;
  return Math.min(1, Math.max(0.06, 0.25 + random(seed, 1) * 0.65 + swing * amount * 2));
};

// Which rows are out of range: a stable pick, so raising the count adds rows and never swaps them.
export const flaggedRows = (seedKey: string, rows: number, count: number): ReadonlySet<number> => {
  const seed = seedOf(`${seedKey}/flag`);
  const order = Array.from({ length: rows }, (_, index) => index).sort((a, b) => random(seed, a) - random(seed, b));
  return new Set(order.slice(0, count));
};

// The reference number at the start of a row, such as "47-12".
export const rowCode = (seedKey: string): string => {
  const digits = String(1000 + Math.floor(random(seedOf(`${seedKey}/code`), 0) * 9000));
  return `${digits.slice(0, 2)}-${digits.slice(2)}`;
};

const DIVIDER_BLOCKS = 9;

// The runs of a broken bar: uneven lengths, some of them only a thin line.
export const dividerBlocks = (seedKey: string): { span: number; thin: boolean }[] => {
  const seed = seedOf(`${seedKey}/divider`);
  return Array.from({ length: DIVIDER_BLOCKS }, (_, index) => ({
    span: 1 + Math.floor(random(seed, index) ** 2 * 9),
    thin: index > 0 && index < DIVIDER_BLOCKS - 1 && random(seed, index + 40) > 0.62,
  }));
};

export const BASES = ["A", "T", "G", "C"] as const;
const PARTNER = { A: "T", T: "A", G: "C", C: "G" } as const;

export interface HelixRung {
  x: number;
  // Heights of the two strands (0 to 100) and how near the first one is to the viewer (-1 to 1).
  a: number;
  b: number;
  near: number;
  base: (typeof BASES)[number];
  partner: (typeof BASES)[number];
  marked: boolean;
}

const HELIX_TURNS = 3;

export const helixHeight = (x: number): number => 50 + Math.sin((x / 100) * Math.PI * 2 * HELIX_TURNS) * 42;

export const helixRungs = (seedKey: string, pairs: number, markers: number): HelixRung[] => {
  const seed = seedOf(seedKey);
  const marked = flaggedRows(seedKey, pairs, markers);
  return Array.from({ length: pairs }, (_, index) => {
    const x = ((index + 0.5) / pairs) * 100;
    const base = BASES[Math.floor(random(seed, index) * BASES.length)] ?? "A";
    const a = helixHeight(x);
    return { x, a, b: 100 - a, near: Math.cos((x / 100) * Math.PI * 2 * HELIX_TURNS), base, partner: PARTNER[base], marked: marked.has(index) };
  });
};

// One strand over two periods (0 to 200), split where it passes behind the other one, so scrolling it by half
// loops without a seam and it reads as turning.
export const helixStrands = (side: "a" | "b"): { front: string; back: string } => {
  const paths = { front: "", back: "" };
  let last: "front" | "back" | undefined;
  let previous = "";
  for (let step = 0; step <= 400; step += 1) {
    const x = step / 2;
    const depth = Math.cos((x / 100) * Math.PI * 2 * HELIX_TURNS) * (side === "a" ? 1 : -1);
    const layer = depth >= 0 ? "front" : "back";
    const y = side === "a" ? helixHeight(x) : 100 - helixHeight(x);
    const point = `${fixed(x)} ${fixed(y)}`;
    paths[layer] += layer === last ? `L${point}` : `M${previous || point}L${point}`;
    last = layer;
    previous = point;
  }
  return paths;
};

export const ELEMENTS = ["C", "H", "N", "O", "S", "Dl"] as const;
export type Element = (typeof ELEMENTS)[number];

export interface Atom {
  x: number;
  y: number;
  z: number;
  element: Element;
}

export interface MoleculeModel {
  atoms: Atom[];
  bonds: { from: number; to: number; double: boolean }[];
}

// A made-up compound: a six-sided ring with chains growing from it, kept from folding back onto itself.
export const moleculeModel = (seedKey: string, count: number): MoleculeModel => {
  const seed = seedOf(seedKey);
  const ring = Array.from({ length: 6 }, (_, index): Atom => {
    const angle = (index / 6) * Math.PI * 2;
    return { x: Math.cos(angle), y: Math.sin(angle), z: 0, element: index === 2 ? "N" : "C" };
  });
  const atoms = ring.slice(0, count);
  const bonds = atoms.map((_, index) => ({ from: index, to: (index + 1) % atoms.length, double: index % 2 === 0 }));
  const links = atoms.map(() => 2);
  let step = 0;
  while (atoms.length < count && step < 4000) {
    step += 1;
    const from = Math.floor(random(seed, step * 5) * atoms.length);
    const parent = atoms[from];
    if (!parent || (links[from] ?? 0) >= 4 || parent.element === "H") continue;
    const outward = Math.atan2(parent.y, parent.x) + (random(seed, step * 5 + 1) - 0.5) * 2.2;
    const lift = (random(seed, step * 5 + 2) - 0.5) * 1.8;
    const atom = { x: parent.x + Math.cos(outward) * Math.cos(lift), y: parent.y + Math.sin(outward) * Math.cos(lift), z: parent.z + Math.sin(lift) };
    if (atoms.some((each) => Math.hypot(each.x - atom.x, each.y - atom.y, each.z - atom.z) < 0.85)) continue;
    const roll = random(seed, step * 5 + 3);
    const element: Element = roll < 0.34 ? "C" : roll < 0.62 ? "H" : roll < 0.76 ? "O" : roll < 0.88 ? "N" : roll < 0.95 ? "S" : "Dl";
    atoms.push({ ...atom, element });
    bonds.push({ from, to: atoms.length - 1, double: roll < 0.12 });
    links[from] = (links[from] ?? 0) + 1;
    links.push(1);
  }
  const centre = { x: 0, y: 0, z: 0 };
  for (const atom of atoms) {
    centre.x += atom.x / atoms.length;
    centre.y += atom.y / atoms.length;
    centre.z += atom.z / atoms.length;
  }
  const centred = atoms.map((atom) => ({ ...atom, x: atom.x - centre.x, y: atom.y - centre.y, z: atom.z - centre.z }));
  const reach = Math.max(...centred.map((atom) => Math.hypot(atom.x, atom.y, atom.z)), 1);
  return { atoms: centred.map((atom) => ({ ...atom, x: atom.x / reach, y: atom.y / reach, z: atom.z / reach })), bonds };
};

// The model turned about its upright axis and tipped towards the viewer, in a 100 by 100 box.
export const turnedAtoms = (model: MoleculeModel, angle: number): (Point & { depth: number; element: Element })[] =>
  model.atoms.map((atom) => {
    const x = atom.x * Math.cos(angle) + atom.z * Math.sin(angle);
    const z = -atom.x * Math.sin(angle) + atom.z * Math.cos(angle);
    const y = atom.y * Math.cos(0.35) - z * Math.sin(0.35);
    const depth = atom.y * Math.sin(0.35) + z * Math.cos(0.35);
    const scale = 40 / (1 - depth * 0.18);
    return { x: 50 + x * scale, y: 50 + y * scale, depth, element: atom.element };
  });

export const compositionOf = (model: MoleculeModel): { element: Element; count: number; share: number }[] =>
  ELEMENTS.map((element) => {
    const count = model.atoms.filter((atom) => atom.element === element).length;
    return { element, count, share: count / model.atoms.length };
  }).filter((entry) => entry.count > 0);

interface FieldSource extends Point {
  width: number;
  height: number;
}

export const fieldSources = (seedKey: string, count: number): FieldSource[] => {
  const seed = seedOf(`${seedKey}/field`);
  return Array.from({ length: count }, (_, index) => ({
    // One source per slice of the width, so they spread over the map.
    x: ((index + 0.25 + random(seed, index * 4) * 0.5) / count) * 100,
    y: 22 + random(seed, index * 4 + 1) * 56,
    width: 9 + random(seed, index * 4 + 2) * 13,
    height: index === 0 ? 1 : 0.4 + random(seed, index * 4 + 3) * 0.5,
  }));
};

// The field's strength at a point, 0 to a little over 1, with some unevenness so contours are not perfect rings.
const fieldAt = (sources: readonly FieldSource[], phase: number, x: number, y: number): number => {
  const bumps = sources.reduce((sum, source) => sum + source.height * Math.exp(-(((x - source.x) / source.width) ** 2 + ((y - source.y) / (source.width * 1.5)) ** 2) / 1.6), 0);
  return bumps + 0.05 * Math.sin(x * 0.16 + phase) * Math.cos(y * 0.13 - phase) + 0.03 * Math.sin((x + y) * 0.29 + phase * 2);
};

const COLUMNS = 56;
const ROWS = 36;

// Contour lines by marching squares, one path per level, in a 100 by 100 box.
export const contourPaths = (seedKey: string, count: number, levels: number): string[] => {
  const sources = fieldSources(seedKey, count);
  const phase = random(seedOf(seedKey), 7) * Math.PI * 2;
  const grid = Array.from({ length: ROWS + 1 }, (_, row) => Array.from({ length: COLUMNS + 1 }, (__, column) => fieldAt(sources, phase, (column / COLUMNS) * 100, (row / ROWS) * 100)));
  const at = (row: number, column: number) => grid[row]?.[column] ?? 0;
  return Array.from({ length: levels }, (_, index) => {
    const level = 0.09 + (index / levels) * 0.85;
    let path = "";
    for (let row = 0; row < ROWS; row += 1) {
      for (let column = 0; column < COLUMNS; column += 1) {
        const corners = [at(row, column), at(row, column + 1), at(row + 1, column + 1), at(row + 1, column)] as const;
        const share = (from: number, to: number) => (level - from) / (to - from);
        const cut: Point[] = [];
        const [a, b, c, d] = corners;
        if (a > level !== b > level) cut.push({ x: column + share(a, b), y: row });
        if (b > level !== c > level) cut.push({ x: column + 1, y: row + share(b, c) });
        if (d > level !== c > level) cut.push({ x: column + share(d, c), y: row + 1 });
        if (a > level !== d > level) cut.push({ x: column, y: row + share(a, d) });
        for (let pair = 0; pair + 1 < cut.length; pair += 2) {
          const [from, to] = [cut[pair], cut[pair + 1]];
          if (from && to) path += `M${fixed((from.x / COLUMNS) * 100)} ${fixed((from.y / ROWS) * 100)}L${fixed((to.x / COLUMNS) * 100)} ${fixed((to.y / ROWS) * 100)}`;
        }
      }
    }
    return path;
  });
};

const SURFACE_ROWS = 20;
const SURFACE_COLUMNS = 30;

// The same field as a sheet in perspective, sagging where it is strong. Returns its lines from far to near, and
// where each source's deepest point ends up.
export const surfaceGrid = (seedKey: string, count: number): { lines: { path: string; near: number }[]; wells: Point[] } => {
  const sources = fieldSources(seedKey, count);
  const phase = random(seedOf(seedKey), 7) * Math.PI * 2;
  const project = (x: number, y: number): Point => {
    const near = y / 100;
    const spread = 0.62 + near * 0.62;
    return { x: 50 + (x - 50) * spread, y: 14 + near ** 1.25 * 58 + fieldAt(sources, phase, x, y) * (17 + near * 16) };
  };
  const line = (points: Point[]) => `M${points.map((point) => `${fixed(point.x)} ${fixed(point.y)}`).join("L")}`;
  const across = Array.from({ length: SURFACE_ROWS + 1 }, (_, row) => ({
    near: row / SURFACE_ROWS,
    path: line(Array.from({ length: 81 }, (__, step) => project((step / 80) * 100, (row / SURFACE_ROWS) * 100))),
  }));
  const along = Array.from({ length: SURFACE_COLUMNS + 1 }, (_, column) => ({
    near: 0.5,
    path: line(Array.from({ length: 41 }, (__, step) => project((column / SURFACE_COLUMNS) * 100, (step / 40) * 100))),
  }));
  return { lines: [...across, ...along], wells: sources.map((source) => project(source.x, source.y)) };
};

const SPECTRO_COLUMNS = 72;
export const SPECTRO_LEVELS = 5;

// A spectrogram as one path of cells per brightness, drawn twice over (0 to 2 x columns), so scrolling it by half
// loops without a seam. The quietest cells are left out.
export const spectrogramPaths = (seedKey: string, bands: number): { width: number; paths: string[] } => {
  const seed = seedOf(seedKey);
  const tracks = Array.from({ length: 3 }, (_, index) => ({
    band: (0.15 + random(seed, index) * 0.7) * bands,
    swing: 0.05 + random(seed, index + 10) * 0.16,
    cycles: 1 + Math.floor(random(seed, index + 20) * 3),
    phase: random(seed, index + 30) * Math.PI * 2,
  }));
  const paths = Array.from({ length: SPECTRO_LEVELS }, () => "");
  for (let column = 0; column < SPECTRO_COLUMNS; column += 1) {
    const turn = (column / SPECTRO_COLUMNS) * Math.PI * 2;
    const burst = random(seed, 500 + column) > 0.93 ? 0.35 : 0;
    for (let band = 0; band < bands; band += 1) {
      const signal = tracks.reduce((sum, track) => {
        const centre = track.band + Math.sin(turn * track.cycles + track.phase) * track.swing * bands;
        return sum + Math.exp(-(((band - centre) / (0.05 * bands + 0.5)) ** 2));
      }, 0);
      const strength = Math.min(0.99, random(seed, 1000 + column * 64 + band) * 0.45 + signal * 0.7 + burst);
      const level = Math.floor(strength * (SPECTRO_LEVELS + 1)) - 1;
      if (level < 0) continue;
      const y = bands - 1 - band;
      for (const x of [column, column + SPECTRO_COLUMNS]) paths[level] = `${paths[level] ?? ""}M${x} ${y}h.86v.8h-.86z`;
    }
  }
  return { width: SPECTRO_COLUMNS, paths };
};

export interface Orbit {
  // Half-axes in percent of the box, the planet's size, and how long it takes to go round.
  rx: number;
  ry: number;
  size: number;
  seconds: number;
  phase: number;
  distance: string;
}

export const orbitsOf = (seedKey: string, planets: number): Orbit[] => {
  const seed = seedOf(`${seedKey}/orbits`);
  return Array.from({ length: planets }, (_, index) => {
    const reach = 0.2 + (0.78 * (index + 1)) / planets;
    return {
      rx: reach * 47,
      ry: reach * 41,
      size: 0.9 + random(seed, index) * (index > planets / 2 ? 2 : 0.9),
      seconds: 26 * (0.6 + reach * 2.4) ** 1.5,
      phase: random(seed, index + 20) * Math.PI * 2,
      distance: (0.35 * 1.72 ** index * (0.9 + random(seed, index + 40) * 0.2)).toFixed(2),
    };
  });
};

export const planetAt = (orbit: Orbit, now: number): Point & { near: number } => {
  const angle = orbit.phase + (now / 1000 / orbit.seconds) * Math.PI * 2;
  return { x: 50 + Math.cos(angle) * orbit.rx, y: 50 + Math.sin(angle) * orbit.ry, near: Math.sin(angle) };
};

const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"] as const;
export const planetName = (star: string, index: number): string => `${star} ${NUMERALS[index] ?? index + 1}`;

export interface SweepContact extends Point {
  id: string;
  bearing: number;
  distance: number;
  hostile: boolean;
  // When the sweep passes it, 0 to 1 of one pass.
  at: number;
}

// Half the arc a forward sensor covers, in degrees either side of dead ahead.
export const SWEEP_ARC = 72;

// Contacts in a fan that opens upwards from (100, 100) with a radius of 94, in a 200 by 104 box.
export const sweepContacts = (seedKey: string, count: number, hostile: number): SweepContact[] => {
  const seed = seedOf(`${seedKey}/contacts`);
  return Array.from({ length: count }, (_, index) => {
    const at = (index + 0.2 + random(seed, index) * 0.6) / count;
    const bearing = -SWEEP_ARC + at * SWEEP_ARC * 2;
    const distance = 0.28 + random(seed, index + 20) * 0.64;
    const radians = (bearing * Math.PI) / 180;
    return {
      id: `${index < hostile ? "HST" : random(seed, index + 40) > 0.5 ? "UNK" : "VSL"}-${10 + Math.floor(random(seed, index + 60) * 89)}`,
      x: 100 + Math.sin(radians) * distance * 94,
      y: 100 - Math.cos(radians) * distance * 94,
      bearing: Math.round(bearing + 360) % 360,
      distance,
      hostile: index < hostile,
      at,
    };
  });
};

/*
 * A trend's own scale: a value that hardly moves on the full scale would draw a flat line in a big empty box, so
 * the plot zooms in on the range the samples cover (never past a tenth of the full scale) with some air around it.
 */
export const zoomRange = (values: readonly number[]): ((value: number) => number) => {
  if (values.length === 0) return (value) => value;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = Math.max(0.1, (high - low) * 1.7);
  const base = Math.min(1 - span, Math.max(0, (low + high) / 2 - span * 0.55));
  return span >= 1 ? (value) => value : (value) => (value - base) / span;
};
