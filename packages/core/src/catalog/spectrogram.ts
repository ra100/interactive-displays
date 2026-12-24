import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

export const spectrogram = defineWidget({
  kind: "spectrogram",
  label: "Spectrogram",
  category: "scan",
  description: "Frequencies over time as a scrolling mosaic of brighter and darker cells, for signal analysis, comm intercepts and long scans.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    bands: z.number().int().min(6).max(32).default(18),
    speed: z.enum(["slow", "normal", "fast"]).default("normal"),
    from: z.string().max(12).optional().meta({ description: "Ruler label at the low end" }),
    to: z.string().max(12).optional().meta({ description: "Ruler label at the high end" }),
    tone: ToneSchema.default("accent"),
  }),
  example: { label: "SUBSPACE SIGNAL", from: "2 GHZ", to: "90 GHZ" },
});
