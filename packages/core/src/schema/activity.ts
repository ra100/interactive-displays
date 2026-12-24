import { z } from "zod";
import { IdSchema } from "./ids.ts";

// Where a change came from. There are no user accounts, so this names the tool or the display, not a person.
export const ACTORS = ["operator", "editor", "ai", "api", "display", "timer"] as const;

export const ActorSchema = z.object({
  kind: z.enum(ACTORS),
  // The display whose control was used.
  display: IdSchema.optional(),
});

// One line of a show's change log. Repeats of the same thing in a row (a slider dragged, a run of edits to one
// screen) are one entry that counts them, dated by the last.
export const ActivityEntrySchema = z.object({
  at: z.iso.datetime(),
  by: ActorSchema,
  text: z.string().max(400),
  count: z.number().int().min(1).default(1),
  // Repeats share a key.
  key: z.string().max(200).optional(),
});

export const ActivitySchema = z.object({ schemaVersion: z.literal(1), entries: z.array(ActivityEntrySchema) });

export type Actor = z.infer<typeof ActorSchema>;
export type ActivityEntry = z.infer<typeof ActivityEntrySchema>;
