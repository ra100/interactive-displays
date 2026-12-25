import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

export const warpCore = defineWidget({
  kind: "warp-core",
  label: "Warp core",
  category: "data",
  description:
    "A close-up of a warp core: matter and antimatter injectors, constriction coils with pulses running to the crystal in the reaction chamber, plasma conduits leaving on both sides, and a live reading called out for each part when there is room. For a small column that only pulses, use reactor.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    level: z.number().default(70).meta({ description: "Output in percent, over 100 when overdriven; sets how fast and bright it beats" }),
    containment: z.number().min(0).max(100).default(98).meta({ description: "Strength of the containment field in percent; under 50 the field breaks up" }),
    coils: z.number().int().min(3).max(10).default(6).meta({ description: "Constriction coils on each side of the chamber" }),
    callouts: z.boolean().default(true).meta({ description: "Call out a reading for each part" }),
    tone: ToneSchema.default("info"),
  }),
  example: { label: "M/ARA CLOSE-UP" },
  bindable: ["level", "containment"],
});
