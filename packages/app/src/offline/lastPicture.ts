import { type DisplaySnapshot, PROTOCOL_VERSION, ScreenSchema, type SignalValues } from "@interactive-displays/core";

// The last thing the server told a display, kept in the browser so a display that restarts without the server
// shows what it showed before.
const pictureKey = (displayId: string) => `interactive-displays.picture.${displayId}`;
const liveKey = (displayId: string) => `interactive-displays.live.${displayId}`;

// Shared values can change several times a second; they are written at most this often.
export const SAVE_VALUES_MS = 5000;

const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable or full; the display works, it just cannot start without the server.
  }
};

export interface PictureKeeper {
  snapshot: (snapshot: DisplaySnapshot) => void;
  state: (state: string) => void;
  signals: (values: SignalValues) => void;
  stop: () => void;
}

export const createPictureKeeper = (displayId: string): PictureKeeper => {
  // The show state and shared values apart from the picture, so the whole screen is not written with every change.
  let live: { state: string; signals: SignalValues } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const writeLive = () => {
    clearTimeout(timer);
    timer = undefined;
    if (live) write(liveKey(displayId), live);
  };
  return {
    snapshot: (snapshot) => {
      // A draft sent from the editor is for looking at now, not what the display belongs to show.
      if (snapshot.preview) return;
      write(pictureKey(displayId), snapshot);
      live = { state: snapshot.state, signals: snapshot.signals };
      writeLive();
    },
    state: (state) => {
      if (!live) return;
      live = { ...live, state };
      writeLive();
    },
    signals: (values) => {
      if (!live) return;
      live = { ...live, signals: { ...live.signals, ...values } };
      timer ??= setTimeout(writeLive, SAVE_VALUES_MS);
    },
    stop: () => {
      if (timer) writeLive();
    },
  };
};

export const readPicture = (displayId: string): DisplaySnapshot | null => {
  try {
    const picture = JSON.parse(localStorage.getItem(pictureKey(displayId)) ?? "null") as DisplaySnapshot | null;
    // Saved by another version of the app: it may not mean the same any more.
    if (picture?.protocol !== PROTOCOL_VERSION) return null;
    if (picture.screen && !ScreenSchema.safeParse(picture.screen).success) return null;
    const live = JSON.parse(localStorage.getItem(liveKey(displayId)) ?? "null") as Pick<DisplaySnapshot, "state" | "signals"> | null;
    return { ...picture, ...live };
  } catch {
    return null;
  }
};
