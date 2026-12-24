import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

export const messageLog = defineWidget({
  kind: "message-log",
  label: "Message log",
  category: "data",
  description: "A log that keeps running: short messages with the time and a channel, a new one on top every few seconds, repeating from the start once all have been shown.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    messages: z.array(z.string().min(1).max(100)).min(1).max(40).meta({ description: "Put the sender first and a colon to show it as a channel, like OPS: Shuttle docked" }),
    rows: z.number().int().min(2).max(24).default(8),
    every: z.number().min(0.5).max(120).default(5).meta({ description: "Seconds between messages" }),
    urgent: z.number().int().min(0).max(24).default(0).meta({ description: "How many of the newest messages are urgent" }),
    tone: ToneSchema.default("secondary"),
  }),
  example: {
    label: "COMM TRAFFIC",
    messages: ["OPS: Shuttlebay 2 cleared for departure", "ENG: EPS conduit 47 back on line", "SEC: Deck 12 sweep complete", "MED: Biobed 3 released", "CONN: Course correction 0.4 degrees"],
  },
});
