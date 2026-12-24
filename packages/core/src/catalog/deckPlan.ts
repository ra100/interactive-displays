import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

export const deckPlan = defineWidget({
  kind: "deck-plan",
  label: "Deck plan",
  category: "scan",
  description: "The rooms and corridors of one round deck with people moving through it, sealed sections and intruders picked out, and where each contact is listed when there is room.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    deck: z.number().int().min(1).max(99).default(8),
    contacts: z.number().int().min(0).max(16).default(7),
    intruders: z.number().int().min(0).max(16).default(0).meta({ description: "How many of the contacts are intruders" }),
    sealed: z.number().int().min(0).max(20).default(0).meta({ description: "How many sections are sealed off" }),
    tone: ToneSchema.default("primary"),
  }),
  example: { label: "INTERNAL SENSORS" },
});
