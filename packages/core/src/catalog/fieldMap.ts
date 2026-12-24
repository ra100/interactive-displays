import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

export const fieldMap = defineWidget({
  kind: "field-map",
  label: "Field map",
  category: "scan",
  description:
    "A field measured over an area, for gravity, radiation, terrain and anomalies: contour lines around its sources, or the same field as a grid warped in perspective, like space bending around a mass.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    view: z.enum(["contour", "surface"]).default("contour"),
    sources: z.number().int().min(1).max(6).default(3),
    detail: z.number().int().min(4).max(12).default(8).meta({ description: "Contour levels" }),
    unit: z.string().max(12).optional().meta({ description: "Unit of the peak readings" }),
    tone: ToneSchema.default("info"),
  }),
  example: { label: "GRAVIMETRIC FIELD", unit: "mG" },
});
