import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

export const sensorSweep = defineWidget({
  kind: "sensor-sweep",
  label: "Sensor sweep",
  category: "scan",
  description: "A forward sensor arc: range rings, an arm sweeping across and contacts with their codes, bearings and ranges listed beside it when there is room.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    contacts: z.number().int().min(0).max(12).default(6),
    hostile: z.number().int().min(0).max(12).default(0).meta({ description: "How many of the contacts are hostile" }),
    range: z.number().positive().max(1_000_000).default(40).meta({ description: "Range at the outer ring" }),
    unit: z.string().max(8).default("AU"),
    sweep: z.boolean().default(true),
    tone: ToneSchema.default("info"),
  }),
  example: { label: "LONG RANGE SCAN" },
});
