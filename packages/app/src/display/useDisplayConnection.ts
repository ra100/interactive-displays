import {
  type ClientToServerEvents,
  type DisplaySnapshot,
  PROTOCOL_VERSION,
  type ServerToClientEvents,
} from "@interactive-displays/core";
import { createMediaBus, type MediaBus } from "@interactive-displays/themes/react";
import { io, type Socket } from "socket.io-client";
import { useEffect, useRef, useState } from "react";
import { createPictureKeeper, readPicture } from "../offline/lastPicture.ts";
import { createSignalStore, type SignalStore } from "../runtime/live.ts";
import { reloadPage } from "./reloadPage.ts";

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export interface DisplayConnection {
  status: ConnectionStatus;
  snapshot: DisplaySnapshot | null;
  error: string | null;
  // The latest identify request; `at` tells repeated requests for the same label apart.
  identify: { label: string; at: number } | null;
  // The latest show state this display saw the show enter while connected (not one a snapshot brought after
  // a reconnect): what state sounds follow. `at` tells repeated entries apart.
  entered: { state: string; at: number } | null;
  // Shared signal values, updated without re-rendering the page.
  signals: SignalStore;
  // Video commands from the operator, for the video widgets on this display, and flashes for its controls.
  media: MediaBus;
  // Commands from controls on other displays (or delayed ones): use one of this display's controls, play a
  // sound. Returns the unsubscribe.
  onCommand: (listener: (command: DisplayCommand) => void) => () => void;
  // Tells the server a control was used.
  press: (nodeId: string, value?: number) => void;
}

export type DisplayCommand = { type: "trigger"; nodeId: string } | { type: "sound"; sound: string };

// How long a display that has just started waits for the server before it shows its last picture.
export const PATIENCE_MS = 2000;

type Socketish = Socket<ServerToClientEvents, ClientToServerEvents>;

const RELOAD_KEY = "interactive-displays.protocolReload";

// After a server upgrade the protocol can change: reload once to fetch the matching app bundle.
// The guard stops a reload loop when the server keeps serving an older bundle.
const reloadForProtocol = (serverProtocol: number): boolean => {
  try {
    if (sessionStorage.getItem(RELOAD_KEY) === String(serverProtocol)) return false;
    sessionStorage.setItem(RELOAD_KEY, String(serverProtocol));
  } catch {
    return false;
  }
  reloadPage();
  return true;
};

export const useDisplayConnection = (displayId: string): DisplayConnection => {
  const socketRef = useRef<Socketish | null>(null);
  const [commandListeners] = useState(() => new Set<(command: DisplayCommand) => void>());
  const [live] = useState(() => ({
    onCommand: (listener: (command: DisplayCommand) => void) => {
      commandListeners.add(listener);
      return () => {
        commandListeners.delete(listener);
      };
    },
    signals: createSignalStore(),
    media: createMediaBus(),
    press: (nodeId: string, value?: number, moving?: boolean) => {
      // Socket.io would keep a press made without the server and send it on reconnecting: a red alert minutes late.
      if (!socketRef.current?.connected) return;
      socketRef.current.emit("press", {
        nodeId,
        ...(value === undefined ? {} : { value }),
        ...(moving ? { moving: true } : {}),
      });
    },
  }));
  const [connection, setConnection] = useState<Omit<DisplayConnection, keyof typeof live>>({
    status: "connecting",
    snapshot: null,
    error: null,
    identify: null,
    entered: null,
  });

  useEffect(() => {
    // Same origin in production; the Vite dev server proxies /socket.io to the server.
    const socket: Socketish = io();
    socketRef.current = socket;
    const keeper = createPictureKeeper(displayId);

    // Started without the server: what this display showed last beats a black screen. Not at once, or a display
    // that starts normally would flash an old picture first.
    const showLastPicture = () => {
      clearTimeout(patience);
      setConnection((current) => {
        const picture = current.snapshot ? null : readPicture(displayId);
        if (!picture) return current;
        live.signals.replace(picture.signals);
        return { ...current, status: "disconnected", snapshot: picture };
      });
    };
    const patience = setTimeout(showLastPicture, PATIENCE_MS);

    socket.on("connect", () => {
      setConnection((current) => ({ ...current, status: "connected" }));
      socket.emit("hello", { role: "display", displayId, protocol: PROTOCOL_VERSION });
    });

    socket.on("disconnect", (reason) => {
      setConnection((current) => ({ ...current, status: "disconnected" }));
      // Socket.io only auto-reconnects after network loss; a display should also come back
      // after the server deliberately dropped it.
      if (reason === "io server disconnect") socket.connect();
    });

    socket.on("connect_error", () => {
      setConnection((current) => ({ ...current, status: "disconnected" }));
      showLastPicture();
    });

    socket.on("snapshot", (snapshot) => {
      clearTimeout(patience);
      if (snapshot.protocol !== PROTOCOL_VERSION && reloadForProtocol(snapshot.protocol)) return;
      const error =
        snapshot.protocol === PROTOCOL_VERSION
          ? null
          : `This display runs protocol ${PROTOCOL_VERSION}, the server ${snapshot.protocol}. Clear the browser cache.`;
      keeper.snapshot(snapshot);
      live.signals.replace(snapshot.signals);
      setConnection((current) => ({ ...current, status: "connected", snapshot, error }));
    });

    // Shared signal changes, a few times a second; only the bound widgets redraw.
    socket.on("signals", ({ values }) => {
      keeper.signals(values);
      live.signals.merge(values);
    });

    socket.on("video", ({ target, command }) => {
      live.media.send(target, command);
    });

    socket.on("sound", ({ sound }) => {
      for (const listener of commandListeners) listener({ type: "sound", sound });
    });

    socket.on("trigger", ({ nodeId }) => {
      for (const listener of commandListeners) listener({ type: "trigger", nodeId });
    });

    // Show-wide state changes arrive as a small event, not a snapshot, to stay inside the 100 ms budget.
    socket.on("state", ({ state }) => {
      keeper.state(state);
      setConnection((current) => {
        if (!current.snapshot) return current;
        const entered = current.snapshot.state === state ? current.entered : { state, at: Date.now() };
        return { ...current, snapshot: { ...current.snapshot, state }, entered };
      });
    });

    // The operator's "reload" for a display that misbehaves.
    socket.on("reload", () => {
      reloadPage();
    });

    socket.on("identify", ({ label }) => {
      setConnection((current) => ({ ...current, identify: { label, at: Date.now() } }));
    });

    socket.on("error", (error) => {
      setConnection((current) => ({ ...current, error: error.message }));
    });

    return () => {
      clearTimeout(patience);
      keeper.stop();
      socketRef.current = null;
      socket.disconnect();
    };
  }, [displayId, live, commandListeners]);

  return { ...connection, ...live };
};
