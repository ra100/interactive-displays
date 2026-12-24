import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

const NameSchema = z.string().min(1).max(24);

export const powerFlow = defineWidget({
  kind: "power-flow",
  label: "Power flow",
  category: "data",
  description: "Which sources feed which systems: lines with energy running along them from the sources on the left to the loads on the right, each load with its share.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    sources: z.array(NameSchema).min(1).max(4),
    loads: z.array(NameSchema).min(2).max(12),
    level: z.number().min(0).max(100).default(70).meta({ description: "How hard the grid is driven, in percent" }),
    failed: z.number().int().min(0).max(12).default(0).meta({ description: "How many loads have lost power" }),
    tone: ToneSchema.default("primary"),
  }),
  example: { label: "EPS DISTRIBUTION", sources: ["WARP CORE", "IMPULSE"], loads: ["SHIELDS", "PHASERS", "SENSORS", "LIFE SUPPORT", "DEFLECTOR", "COMPUTER"] },
  bindable: ["level"],
});
