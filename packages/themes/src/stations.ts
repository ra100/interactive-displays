import { random, seedOf, wander } from "@interactive-displays/core";
import type { Point } from "./instruments.ts";
import { flaggedRows } from "./science.ts";

// Geometry and made-up data for the ship station widgets (transporter, power flow, deck plan, message log).
// Seeded from the node id and worked out from the shared clock, like science.ts.

const fixed = (value: number): string => value.toFixed(2);
const clamp = (value: number): number => Math.min(1, Math.max(0, value));

// ── Transporter ────────────────────────────────────────────────────────────

export interface Pad extends Point {
  // Its place in drawing order: 0 is at the back.
  depth: number;
  index: number;
}

// Pads around the platform (and one in the middle of a big one) in a 200 by 130 box, back ones first.
export const padsOf = (count: number): Pad[] => {
  const ring = count >= 7 || count === 1 ? count - 1 : count;
  const around = Array.from({ length: ring }, (_, index) => {
    // Turned a little, so nobody at the front stands right before someone at the back.
    const angle = ((index + 0.25) / ring) * Math.PI * 2;
    return { x: 100 + Math.cos(angle) * 68, y: 98 + Math.sin(angle) * 15 };
  });
  const pads = ring < count ? [...around, { x: 100, y: 98 }] : around;
  return pads
    .map((pad, index) => ({ ...pad, index, depth: (pad.y - 83) / 30 }))
    .sort((a, b) => a.depth - b.depth || a.x - b.x);
};

export interface Pattern {
  // Which pad it stands on.
  pad: number;
  code: string;
  failing: boolean;
}

export const patternsOf = (seedKey: string, pads: number, occupied: number, failing: number): Pattern[] => {
  const seed = seedOf(`${seedKey}/pattern`);
  const shown = Math.min(pads, occupied);
  // Spread over the platform, so three people on six pads do not stand in one corner.
  return Array.from({ length: shown }, (_, index) => ({
    pad: Math.floor(((index + 0.5) * pads) / shown),
    code: `${String.fromCharCode(65 + index)}-${100 + Math.floor(random(seed, index) * 899)}`,
    failing: index < failing,
  }));
};

// A pattern's integrity in percent: near perfect, or falling apart.
export const integrityOf = (seedKey: string, index: number, failing: boolean, now: number): number => {
  const swing = wander(seedOf(`${seedKey}/integrity/${index}`), now / 1400);
  return failing ? 22 + swing * 34 : 97.4 + swing * 2.5;
};

// Specks of light in a column 20 wide and 74 high above a pad, each with its own moment in the cycle.
export const beamSpecks = (seedKey: string, pad: number): (Point & { at: number; length: number })[] => {
  const seed = seedOf(`${seedKey}/beam/${pad}`);
  return Array.from({ length: 22 }, (_, index) => ({
    x: -9.5 + random(seed, index) * 19,
    y: -random(seed, index + 30) * 70,
    at: random(seed, index + 60),
    length: 2 + random(seed, index + 90) * 7,
  }));
};

// ── Power flow ─────────────────────────────────────────────────────────────

export interface Feed {
  source: number;
  load: number;
  // The line from the source's edge to the load's, in a 100 by 100 box that stretches.
  path: string;
  failed: boolean;
  // How long the energy takes to run a dash along it.
  seconds: number;
  // The load's draw at rest, 0 to 1.
  draw: number;
}

// Each source has a riser of its own and feeds every so-many-th load from it, so lines cross but never overlap.
export const feedsOf = (seedKey: string, sources: number, loads: number, failed: number, level: number): Feed[] => {
  const seed = seedOf(`${seedKey}/feed`);
  const dead = flaggedRows(`${seedKey}/feed`, loads, failed);
  const rowOf = (index: number, count: number) => ((index + 0.5) / count) * 100;
  return Array.from({ length: loads }, (_, load) => {
    const source = load % sources;
    const riser = 18 + ((source + 0.5) / sources) * 64;
    return {
      source,
      load,
      path: `M0 ${fixed(rowOf(source, sources))}H${fixed(riser)}V${fixed(rowOf(load, loads))}H100`,
      failed: dead.has(load),
      seconds: (0.6 + random(seed, load) * 0.7) * (1.8 - level / 100),
      draw: 0.45 + random(seed, load + 30) * 0.55,
    };
  });
};

// What a load draws right now, in percent.
export const drawOf = (seedKey: string, feed: Feed, level: number, now: number): number =>
  feed.failed ? 0 : Math.round(clamp(feed.draw * (0.35 + (level / 100) * 0.65) + (wander(seedOf(`${seedKey}/${feed.load}`), now / 2200) - 0.5) * 0.08) * 100);

// ── Deck plan ──────────────────────────────────────────────────────────────

const HULL = { x: 96, y: 56 };
// Bands of rooms from the middle out: inner and outer edge as shares of the hull, and how many rooms.
const BANDS = [
  { from: 0.17, to: 0.42, rooms: 8 },
  { from: 0.5, to: 0.72, rooms: 14 },
  { from: 0.8, to: 1, rooms: 22 },
] as const;
const CORRIDORS = [0.46, 0.76] as const;

const onHull = (angle: number, share: number): Point => ({ x: 100 + Math.cos(angle) * HULL.x * share, y: 60 + Math.sin(angle) * HULL.y * share });
const at = ({ x, y }: Point): string => `${fixed(x)} ${fixed(y)}`;

export interface Room {
  id: string;
  path: string;
  sealed: boolean;
  // How strongly it is filled, 0 to 1: rooms in use stand out.
  use: number;
}

export const roomsOf = (seedKey: string, sealed: number): Room[] => {
  const seed = seedOf(`${seedKey}/rooms`);
  const total = BANDS.reduce((sum, band) => sum + band.rooms, 0);
  const shut = flaggedRows(`${seedKey}/sealed`, total, sealed);
  let index = -1;
  return BANDS.flatMap(({ from, to, rooms }, band) =>
    Array.from({ length: rooms }, (_, room) => {
      index += 1;
      const start = (room / rooms) * Math.PI * 2 + 0.016 / to;
      const end = ((room + 1) / rooms) * Math.PI * 2 - 0.016 / to;
      const arc = (share: number) => `A${fixed(HULL.x * share)} ${fixed(HULL.y * share)} 0 0`;
      const kind = random(seed, index);
      return {
        id: `${band + 1}${String(room + 1).padStart(2, "0")}`,
        path: `M${at(onHull(start, from))}L${at(onHull(start, to))}${arc(to)} 1 ${at(onHull(end, to))}L${at(onHull(end, from))}${arc(from)} 0 ${at(onHull(start, from))}Z`,
        sealed: shut.has(index),
        use: kind > 0.82 ? 0.75 : kind > 0.5 ? 0.3 : 0.1,
      };
    }),
  );
};

export interface DeckContact extends Point {
  id: string;
  // The section it is nearest, as a clock-like number and the ring it walks.
  section: string;
  intruder: boolean;
}

const SECTIONS = 24;

// People walking the ring corridors, each at a pace and in a direction of their own.
export const deckContacts = (seedKey: string, count: number, intruders: number, now: number): DeckContact[] => {
  const seed = seedOf(`${seedKey}/crew`);
  return Array.from({ length: count }, (_, index) => {
    const ring = random(seed, index + 20) > 0.4 ? 1 : 0;
    const way = random(seed, index + 40) > 0.5 ? 1 : -1;
    const turn = (random(seed, index) + (way * now * (0.6 + random(seed, index + 60))) / 260_000) % 1;
    const share = (turn + 1) % 1;
    return {
      ...onHull(share * Math.PI * 2, CORRIDORS[ring]),
      id: `${index < intruders ? "INT" : "CRW"}-${100 + Math.floor(random(seed, index + 80) * 899)}`,
      section: `${String(Math.floor(share * SECTIONS) + 1).padStart(2, "0")}-${ring === 1 ? "B" : "A"}`,
      intruder: index < intruders,
    };
  });
};

// ── Message log ────────────────────────────────────────────────────────────

export interface LogLine {
  key: number;
  time: string;
  from: string;
  text: string;
}

const two = (value: number): string => String(value).padStart(2, "0");

// "OPS: Shuttle docked" → who and what; without a short sender the whole line is the message.
const splitSender = (message: string): { from: string; text: string } => {
  const [, from, text] = /^([^:]{1,14}):\s+(.+)$/.exec(message) ?? [];
  return from && text ? { from, text } : { from: "", text: message };
};

// The newest `rows` messages at a moment, newest first. Every display counts from the same clock, so they agree.
export const logLines = (messages: readonly string[], rows: number, every: number, now: number): LogLine[] => {
  const step = every * 1000;
  const newest = Math.floor(now / step);
  return Array.from({ length: rows }, (_, index) => {
    const key = newest - index;
    const when = new Date(key * step);
    const message = messages[((key % messages.length) + messages.length) % messages.length] ?? "";
    return { key, time: `${two(when.getHours())}:${two(when.getMinutes())}:${two(when.getSeconds())}`, ...splitSender(message) };
  });
};
