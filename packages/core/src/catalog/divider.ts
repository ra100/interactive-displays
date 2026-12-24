import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

export const DIVIDER_SHAPES = ["bar", "double", "s-curve", "stepped", "blocks", "ticks", "pills"] as const;

export type DividerShape = (typeof DIVIDER_SHAPES)[number];

export const divider = defineWidget({
  kind: "divider",
  label: "Divider",
  category: "text",
  description:
    "A separator between sections. It runs along the longer side of its box, so the same divider parts rows or columns: a bar, a double rule, an s-curve that swings from one level to the other, a bar that steps thinner, coloured blocks, ruler ticks or pills. Each theme draws its own.",
  props: z.strictObject({
    shape: z.enum(DIVIDER_SHAPES).default("bar"),
    label: z.string().max(32).optional(),
    code: z.string().max(16).optional(),
    flip: z.boolean().default(false).meta({ description: "Mirror it: an s-curve swings up instead of down" }),
    at: z.number().min(10).max(90).default(50).meta({ description: "Where an s-curve swings or a bar steps, in percent" }),
    tone: ToneSchema.default("primary"),
    toneEnd: ToneSchema.default("secondary").meta({ title: "End tone", description: "The tone of its far end" }),
  }),
  example: { shape: "s-curve", label: "SUBSECTION", code: "47-118" },
});
