import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

export const molecule = defineWidget({
  kind: "molecule",
  label: "Molecule",
  category: "science",
  description: "A compound under analysis: a turning model of its atoms and bonds beside a table of its elements, for laboratories, pharmacy and unknown substances.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    atoms: z.number().int().min(6).max(28).default(18),
    composition: z.boolean().default(true).meta({ description: "List the elements beside it" }),
    speed: z.enum(["slow", "normal", "fast"]).default("normal"),
    tone: ToneSchema.default("info"),
  }),
  example: { label: "COMPOUND 7-GAMMA" },
});
