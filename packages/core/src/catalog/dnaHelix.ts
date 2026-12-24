import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

export const dnaHelix = defineWidget({
  kind: "dna-helix",
  label: "DNA helix",
  category: "medical",
  description: "A turning double helix over its base sequence, for genetics, cloning and identifying life forms.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    pairs: z.number().int().min(12).max(60).default(36).meta({ description: "Base pairs in view" }),
    markers: z.number().int().min(0).max(8).default(2).meta({ description: "Base pairs picked out, such as mutations" }),
    speed: z.enum(["slow", "normal", "fast"]).default("normal"),
    sequence: z.boolean().default(true).meta({ description: "Show the base letters underneath" }),
    tone: ToneSchema.default("accent"),
  }),
  example: { label: "GENOME SEQUENCE" },
});
