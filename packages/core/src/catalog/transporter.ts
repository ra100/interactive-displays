import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

export const transporter = defineWidget({
  kind: "transporter",
  label: "Transporter pad",
  category: "scan",
  description:
    "A transporter platform with people forming on its pads: bind progress from 0 (empty pads) to 100 (fully there), with each pattern's integrity listed beside it when there is room.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    pads: z.number().int().min(1).max(9).default(6),
    occupied: z.number().int().min(0).max(9).default(3).meta({ description: "How many pads someone stands on" }),
    progress: z.number().min(0).max(100).default(60).meta({ description: "How far the people have formed, in percent" }),
    beam: z.boolean().default(true).meta({ description: "Whether the beam is running" }),
    failing: z.number().int().min(0).max(9).default(0).meta({ description: "How many patterns are breaking up" }),
    tone: ToneSchema.default("info"),
  }),
  example: { label: "TRANSPORTER ROOM 3" },
  bindable: ["progress"],
});
