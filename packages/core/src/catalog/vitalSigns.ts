import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

export const VITAL_CHANNELS = ["heart", "pressure", "oxygen", "respiration", "neural", "temperature"] as const;

export type VitalChannel = (typeof VITAL_CHANNELS)[number];

export const vitalSigns = defineWidget({
  kind: "vital-signs",
  label: "Vital signs",
  category: "medical",
  description: "A biobed monitor: a running trace and a number for each vital sign of one patient. A flat line when the heart rate is 0.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    channels: z.array(z.enum(VITAL_CHANNELS)).min(1).max(6).default(["heart", "pressure", "oxygen", "respiration", "neural"]),
    heart: z.number().default(72).meta({ description: "Beats per minute" }),
    pressure: z.number().default(118).meta({ description: "Systolic, mmHg" }),
    oxygen: z.number().default(98).meta({ description: "Percent" }),
    respiration: z.number().default(14).meta({ description: "Breaths per minute" }),
    neural: z.number().default(64).meta({ description: "Percent" }),
    temperature: z.number().default(36.8).meta({ description: "Degrees C" }),
    tone: ToneSchema.default("info"),
  }),
  example: { label: "BIOBED 1" },
  bindable: ["heart", "pressure", "oxygen", "respiration", "neural", "temperature"],
});
