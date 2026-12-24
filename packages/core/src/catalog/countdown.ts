import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { defineWidget } from "./defineWidget.ts";

export const countdown = defineWidget({
  kind: "countdown",
  label: "Countdown",
  category: "data",
  description:
    "Time left as minutes and seconds, such as an auto-destruct or a docking window. Bind seconds to a countdown signal to make it run; the last ten seconds pulse.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    seconds: z.number().min(0).max(86_400).default(60),
    tone: ToneSchema.default("danger"),
  }),
  example: { label: "AUTO-DESTRUCT", seconds: 272 },
  bindable: ["seconds"],
});
