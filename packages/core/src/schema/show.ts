import { z } from "zod";
import { VideoCommandSchema } from "./action.ts";
import { IdSchema } from "./ids.ts";
import { CountdownCommandSchema, type SignalDef, SignalDefSchema, SignalIdSchema } from "./signal.ts";

// What a state looks like is up to the theme; the show only names the effect.
export const EFFECTS = ["none", "warning", "alert", "damaged", "blackout"] as const;

export const EffectSchema = z.enum(EFFECTS);

export const StateDefSchema = z.object({
  id: IdSchema,
  label: z.string().min(1).max(40),
  effect: EffectSchema.default("none"),
  // Text for alert banners, e.g. "RED ALERT".
  banner: z.string().min(1).max(40).optional(),
  // A theme sound played on every display when the show enters this state, e.g. "alert".
  sound: IdSchema.optional(),
});

// How big everything on a display is drawn: 1 sizes parts to the display, smaller values fit more on a large
// screen (an 85" 4K panel seen from a few metres needs far smaller type than a tablet).
export const UiScaleSchema = z.number().min(0.25).max(2);

// Shows start smaller than 1:1 because sets use large 4K panels.
export const DEFAULT_UI_SCALE = 0.7;

// A panel's diagonal in inches. With it a display knows how big a centimetre is on its screen.
export const PanelInchesSchema = z.number().min(5).max(200);

// How tall buttons are on the physical panel, in centimetres: a fingertip is about 1.5 cm.
export const ButtonCmSchema = z.number().min(0.8).max(4);

// The physical screens a show runs on. Buttons are sized in real centimetres from this, whatever the
// resolution or scale, so a 100" 4K panel gets fingertip-sized buttons rather than ones a hand wide.
export const PanelSchema = z.object({
  inches: PanelInchesSchema.default(90),
  buttonCm: ButtonCmSchema.default(1.5),
});

// Sets use 80–100" 4K panels; 90" puts 1.5 cm buttons between 1.33 and 1.67 cm on any of them.
export const DEFAULT_PANEL: Panel = { inches: 90, buttonCm: 1.5 };

export const DisplayDefSchema = z.object({
  id: IdSchema,
  name: z.string().min(1).max(60).optional(),
  screen: IdSchema.optional(),
  // Overrides the show's scale for this one display, e.g. a smaller panel in a corridor.
  scale: UiScaleSchema.optional(),
  // This display's panel diagonal, when it is not the show's (a tablet next to the big screens).
  inches: PanelInchesSchema.optional(),
});

export const ShowSettingsSchema = z.object({
  // Rehearsal mode: every edit goes on air at once instead of waiting for Publish.
  liveEdit: z.boolean().default(false),
  // Display controls may change the show state and shared signals. Off locks them during a take.
  displayGlobalActions: z.boolean().default(true),
  // Displays play theme sounds (button presses, state changes). Off by default: sets record their own sound.
  sounds: z.boolean().default(false),
  // AI through MCP may publish screens (they go on air on every display showing them).
  aiPublish: z.boolean().default(false),
  // AI through MCP may change the show state and shared values, and assign screens to displays.
  aiLiveControl: z.boolean().default(false),
});

export const DEFAULT_SETTINGS: ShowSettings = {
  liveEdit: false,
  displayGlobalActions: true,
  sounds: false,
  aiPublish: false,
  aiLiveControl: false,
};

export const DEFAULT_STATES: StateDef[] = [{ id: "normal", label: "Normal", effect: "none" }];

const uniqueIds = (items: readonly { id: string }[]) => new Set(items.map((item) => item.id)).size === items.length;

// Live values that screens bind to.
export const SignalListSchema = z.array(SignalDefSchema).max(200).refine(uniqueIds, "Signal ids must be unique");

// One step of a show's running order: GO runs everything in it at once, so a whole beat ("the ship is hit")
// is one button press instead of five.
export const CueSchema = z
  .object({
    id: IdSchema,
    label: z.string().min(1).max(60),
    // For the operator: when to press GO, e.g. "on 'Engage'".
    note: z.string().max(200).optional(),
    state: IdSchema.optional(),
    // Shared manual signals set to these values.
    signals: z.record(SignalIdSchema, z.number().finite()).optional(),
    // Countdown signals told to start, hold, reset or restart.
    countdowns: z.record(SignalIdSchema, CountdownCommandSchema).optional(),
    // displayId -> the screen it shows from now on; null goes back to the show's default screen.
    screens: z.record(IdSchema, IdSchema.nullable()).optional(),
    // Video commands for a video widget on a display.
    videos: z
      .array(z.object({ display: IdSchema, target: IdSchema, command: VideoCommandSchema }))
      .max(20)
      .optional(),
    // Seconds after this cue until the next one runs by itself, so a timed beat needs one GO. Unset: wait for GO.
    follow: z.number().min(0.5).max(3600).optional(),
  })
  .refine(
    (cue) =>
      cue.state !== undefined ||
      Object.keys(cue.signals ?? {}).length > 0 ||
      Object.keys(cue.countdowns ?? {}).length > 0 ||
      Object.keys(cue.screens ?? {}).length > 0 ||
      (cue.videos?.length ?? 0) > 0,
    "A cue must change something: a state, signals, countdowns, screens or videos",
  );

export const CueListSchema = z.array(CueSchema).max(200).refine(uniqueIds, "Cue ids must be unique");

export const ShowSchema = z.object({
  schemaVersion: z.literal(1),
  id: IdSchema,
  name: z.string().min(1).max(120),
  theme: z.object({ id: IdSchema, variant: IdSchema.optional() }),
  scale: UiScaleSchema.default(DEFAULT_UI_SCALE),
  panel: PanelSchema.default(DEFAULT_PANEL),
  // Whose sounds displays play: another theme's pack, e.g. LCARS chirps on a HUD look. Unset: the theme's own.
  soundPack: IdSchema.optional(),
  // Show-wide modes; the first one is the state a fresh show starts in.
  states: z
    .array(StateDefSchema)
    .min(1)
    .max(20)
    .refine(uniqueIds, "State ids must be unique")
    .default(DEFAULT_STATES),
  // Shown on displays that have no screen of their own.
  defaultScreen: IdSchema.optional(),
  displays: z.array(DisplayDefSchema).max(100).refine(uniqueIds, "Display ids must be unique").default([]),
  signals: SignalListSchema.default([]),
  // The running order, first to last.
  cues: CueListSchema.default([]),
  settings: ShowSettingsSchema.default(DEFAULT_SETTINGS),
});

export type Effect = z.infer<typeof EffectSchema>;
export type StateDef = z.infer<typeof StateDefSchema>;
export type Panel = z.infer<typeof PanelSchema>;
export type DisplayDef = z.infer<typeof DisplayDefSchema>;
export type ShowSettings = z.infer<typeof ShowSettingsSchema>;
export type Cue = z.infer<typeof CueSchema>;
export type Show = z.infer<typeof ShowSchema>;
export type ShowInput = z.input<typeof ShowSchema>;

export const resolveScreenId = (show: Show, displayId: string): string | undefined =>
  show.displays.find((display) => display.id === displayId)?.screen ?? show.defaultScreen;

export const findState = (show: Show, stateId: string): StateDef | undefined =>
  show.states.find((state) => state.id === stateId);

export const findSignal = (show: Pick<Show, "signals">, signalId: string): SignalDef | undefined =>
  show.signals.find((signal) => signal.id === signalId);

// The scale a display draws at: its own, or the show's.
export const displayScale = (show: Show, displayId: string): number =>
  show.displays.find((display) => display.id === displayId)?.scale ?? show.scale;

// The panel a display draws on: its own diagonal, or the show's, with the show's button size.
export const displayPanel = (show: Show, displayId: string): Panel => ({
  ...show.panel,
  inches: show.displays.find((display) => display.id === displayId)?.inches ?? show.panel.inches,
});

// The cue GO runs next: the one after the last cue run, or the first. Undefined after the last cue.
export const nextCue = (show: Pick<Show, "cues">, lastCueId: string | null): Cue | undefined => {
  if (lastCueId === null) return show.cues[0];
  const index = show.cues.findIndex((cue) => cue.id === lastCueId);
  return index === -1 ? show.cues[0] : show.cues[index + 1];
};
