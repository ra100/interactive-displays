import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

export const BODY_SITES = ["cranial", "cervical", "cardiac", "pulmonary", "hepatic", "renal", "spinal", "radial", "femoral", "tibial"] as const;

export type BodySite = (typeof BODY_SITES)[number];

export const bodyScan = defineWidget({
  kind: "body-scan",
  label: "Body scan",
  category: "medical",
  description: "A patient under a medical scanner: a figure with its organs and circulation, a scan line passing over it and a reading called out for each site.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    sites: z.array(z.enum(BODY_SITES)).max(10).default(["cranial", "cardiac", "pulmonary", "hepatic", "spinal", "femoral"]).meta({ description: "Sites with a reading" }),
    injured: z.array(z.enum(BODY_SITES)).max(10).default([]).meta({ description: "Sites that show as injured" }),
    scan: z.boolean().default(true).meta({ description: "Pass a scan line over the figure" }),
    tone: ToneSchema.default("info"),
  }),
  example: { label: "PATIENT SCAN", injured: ["hepatic"] },
});
