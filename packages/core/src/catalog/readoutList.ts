import { z } from "zod";
import { ToneSchema } from "../schema/tone.ts";
import { ACTIVITY } from "./barGraph.ts";
import { defineWidget } from "./defineWidget.ts";

export const readoutList = defineWidget({
  kind: "readout-list",
  label: "Readout list",
  category: "data",
  description:
    "Many small readings at once, each a name, a value and a unit with a little level bar, in one to four columns. The way to fill an area with believable data; numbers drift a little on their own, and a row can follow a live value through bind `rows:NAME`.",
  props: z.strictObject({
    label: z.string().max(40).optional(),
    rows: z
      .array(z.array(z.string().max(32)).min(1).max(4))
      .min(1)
      .max(48)
      .meta({ description: "Name, value and unit of each reading. An optional fourth cell sets its level bar (0 to 100) and keeps the number from drifting" }),
    columns: z.number().int().min(1).max(4).default(1),
    bars: z.boolean().default(true).meta({ description: "Draw a level bar in each row" }),
    activity: z.enum(ACTIVITY).default("calm").meta({ description: "How much the numbers drift" }),
    flagged: z.number().int().min(0).max(48).default(0).meta({ description: "How many rows are out of range" }),
    tone: ToneSchema.default("secondary"),
  }),
  liveRows: "rows",
  example: {
    label: "BLOOD CHEMISTRY",
    rows: [
      ["HEMOGLOBIN", "14.2", "g/dL"],
      ["GLUCOSE", "91", "mg/dL"],
      ["OXYGEN SAT", "98", "%"],
      ["CORTISOL", "12.4", "ug/dL"],
      ["LACTATE", "1.1", "mmol"],
    ],
  },
});
