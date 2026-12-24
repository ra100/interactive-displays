import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

export const starSystem = defineWidget({
  kind: "star-system",
  label: "Star system",
  category: "scan",
  description: "A star system seen at an angle: planets moving along their orbits, a habitable zone, an asteroid belt and one planet picked out.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    star: z.string().max(20).default("SOL").meta({ description: "The star's name; planets are numbered after it" }),
    planets: z.number().int().min(2).max(9).default(6),
    target: z.number().int().min(0).max(9).default(3).meta({ description: "Planet picked out, counted from the star; 0 for none" }),
    habitable: z.boolean().default(true).meta({ description: "Shade the habitable zone" }),
    belt: z.boolean().default(true).meta({ description: "Show an asteroid belt" }),
    tone: ToneSchema.default("primary"),
  }),
  example: { label: "SYSTEM SURVEY", star: "KEPLER" },
});
