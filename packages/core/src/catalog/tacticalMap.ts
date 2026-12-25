import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

const NameSchema = z.string().min(1).max(28);

export const tacticalMap = defineWidget({
  kind: "tactical-map",
  label: "Tactical map",
  category: "tactical",
  description:
    "A strategic star map: who holds which space, the borders and the neutral zone between two powers, star systems, fleets, and a war plan drawn as arrows with the fleets moving along them. Lists territory and fleets beside it when there is room.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    factions: z.array(NameSchema).min(2).max(6).meta({ description: "The first is ours, the second the one we face; the others hold space around them" }),
    systems: z.array(z.string().min(1).max(20)).max(24).default([]).meta({ description: "Star systems, dealt out in turn to us, the opponent and the others" }),
    plan: z.enum(["none", "advance", "incursion"]).default("none").meta({ title: "War plan", description: "None holds the border, advance sends our fleets in, incursion sends theirs" }),
    progress: z.number().min(0).max(100).default(35).meta({ description: "How far the plan has run, in percent" }),
    fleets: z.number().int().min(0).max(6).default(3).meta({ description: "Fleets on each side" }),
    contested: z.number().int().min(0).max(8).default(0).meta({ description: "How many systems near the border are under attack" }),
    neutralZone: z.boolean().default(true).meta({ title: "Neutral zone" }),
    tone: ToneSchema.default("info"),
  }),
  example: {
    label: "SECTOR COMMAND",
    factions: ["FEDERATION", "ROMULAN EMPIRE", "KLINGON EMPIRE", "CARDASSIAN UNION"],
    systems: ["SOL", "ROMULUS", "QO'NOS", "VULCAN", "REMUS", "CARDASSIA", "ANDORIA", "RATOR"],
    plan: "advance",
  },
  bindable: ["progress"],
});
