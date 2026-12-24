import { SHIP_CLASSES, ShipSystemSchema } from "@interactive-displays/core";
import { z } from "zod";
import norway from "./norway.json" with { type: "json" };

// Ship line art traced from a 3D model by tools/ships (Blender's Freestyle for the drawings, depth maps for the
// solid). Everything is in metres in the ship's frame, centred on its bounding box: x runs aft, y to port, z up.
// A view is that frame projected onto the page (y down): top (x, y), side (x, -z), front (y, -z).

const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);

// SVG path data in page metres.
const PathSchema = z.string();

const ViewArtSchema = z.strictObject({
  // The outline's bounding box: x, y, width, height.
  box: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  outline: PathSchema,
  lines: PathSchema,
  detail: PathSchema,
  windows: PathSchema,
  decks: PathSchema,
});

const PartViewSchema = z.strictObject({
  path: PathSchema,
  // Where a label's leader lands: the point deepest inside the part as drawn.
  anchor: z.tuple([z.number(), z.number()]),
  // Behind the hull in this view; drawn see-through.
  hidden: z.literal(true).optional(),
});

const ShipModelSchema = z.strictObject({
  id: z.enum(SHIP_CLASSES),
  name: z.string(),
  size: z.strictObject({ length: z.number(), beam: z.number(), height: z.number() }),
  decks: z.number().int().positive(),
  views: z.strictObject({ top: ViewArtSchema, side: ViewArtSchema, front: ViewArtSchema }),
  parts: z.array(
    z.strictObject({
      id: z.string(),
      system: ShipSystemSchema,
      label: z.string(),
      centre: Vec3Schema,
      views: z.strictObject({ top: PartViewSchema, side: PartViewSchema, front: PartViewSchema }),
    }),
  ),
  // Power runs from the core along these, as polylines.
  conduits: z.array(z.strictObject({ id: z.string(), system: ShipSystemSchema, points: z.array(Vec3Schema).min(2) })),
  // The turning view, packed (see decodeVarints): feature edges in three dimensions, chains of points in
  // decimetres separated by spaces, each a first point and then steps from it; for each segment, in order,
  // the two faces' normals that meet along it (two characters each, octahedral); and a light closed shell of
  // the solid that hides what lies behind it, its points packed the same way and its triangles as steps
  // between vertex indices.
  turn: z.strictObject({
    edges: z.string(),
    facing: z.string(),
    shell: z.strictObject({ points: z.string(), triangles: z.string() }),
  }),
});

export type ShipModel = z.infer<typeof ShipModelSchema>;
export type ShipPart = ShipModel["parts"][number];
export type FlatView = keyof ShipModel["views"];

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const DIGIT = new Map([...ALPHABET].map((char, index) => [char, index]));

// Integers packed as characters: zigzag, five bits a character, the sixth saying another follows.
export const decodeVarints = (text: string): number[] => {
  const values: number[] = [];
  let value = 0;
  let shift = 0;
  for (const char of text) {
    const digit = DIGIT.get(char) ?? 0;
    value += (digit & 31) * 2 ** shift;
    if (digit & 32) {
      shift += 5;
      continue;
    }
    values.push(value % 2 === 0 ? value / 2 : -(value + 1) / 2);
    value = 0;
    shift = 0;
  }
  return values;
};

// Running sums: steps back to values.
const accumulate = (steps: readonly number[], stride: number): number[] => {
  const values = steps.slice();
  for (let index = stride; index < values.length; index += 1) values[index] = (values[index] ?? 0) + (values[index - stride] ?? 0);
  return values;
};

// A unit vector from two characters of its octahedral map.
export const decodeNormal = (pair: string): [number, number, number] => {
  let u = ((DIGIT.get(pair[0] ?? "") ?? 0) / 63) * 2 - 1;
  let v = ((DIGIT.get(pair[1] ?? "") ?? 0) / 63) * 2 - 1;
  const z = 1 - Math.abs(u) - Math.abs(v);
  if (z < 0) [u, v] = [(1 - Math.abs(v)) * Math.sign(u || 1), (1 - Math.abs(u)) * Math.sign(v || 1)];
  const length = Math.hypot(u, v, z) || 1;
  return [u / length, v / length, z / length];
};

export interface TurnModel {
  // Edge points (x, y, z in metres) and, per segment, the index of its first point; the segment runs to the
  // next point of the same chain.
  points: Float32Array;
  segments: Uint32Array;
  // Two normals per segment, six numbers.
  normals: Float32Array;
  shellPoints: Float32Array;
  shellTriangles: Uint16Array;
}

const decodeTurn = (turn: ShipModel["turn"]): TurnModel => {
  const points: number[] = [];
  const segments: number[] = [];
  for (const chain of turn.edges.split(" ")) {
    const values = accumulate(decodeVarints(chain), 3);
    const first = points.length / 3;
    for (let index = 0; index + 3 < values.length; index += 3) segments.push(first + index / 3);
    for (const value of values) points.push(value / 10);
  }
  const normals = new Float32Array(segments.length * 6);
  for (let index = 0; index < segments.length * 2; index += 1) normals.set(decodeNormal(turn.facing.slice(index * 2, index * 2 + 2)), index * 3);
  return {
    points: Float32Array.from(points),
    segments: Uint32Array.from(segments),
    normals,
    shellPoints: Float32Array.from(accumulate(decodeVarints(turn.shell.points), 3), (value) => value / 10),
    shellTriangles: Uint16Array.from(accumulate(decodeVarints(turn.shell.triangles), 1)),
  };
};

export interface Ship extends ShipModel {
  lines: TurnModel;
}

const load = (data: unknown): Ship => {
  const model = ShipModelSchema.parse(data);
  return { ...model, lines: decodeTurn(model.turn) };
};

export const ships: Readonly<Record<(typeof SHIP_CLASSES)[number], Ship>> = { norway: load(norway) };
