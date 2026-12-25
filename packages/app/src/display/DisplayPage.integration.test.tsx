import { type DisplaySnapshot, PROTOCOL_VERSION, ScreenSchema, SignalDefSchema } from "@interactive-displays/core";
import { getThemeSound } from "@interactive-displays/themes/manifest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.tsx";
import { createPictureKeeper } from "../offline/lastPicture.ts";
import { IDENTIFY_MS } from "./IdentifyOverlay.tsx";
import { PATIENCE_MS } from "./useDisplayConnection.ts";

const fake = vi.hoisted(() => {
  const handlers = new Map<string, (payload?: unknown) => void>();
  const emitted: Array<{ event: string; payload: unknown }> = [];
  const calls = { connect: 0 };
  const socket = {
    connected: false,
    on: (event: string, handler: (payload?: unknown) => void) => {
      handlers.set(event, handler);
      return socket;
    },
    emit: (event: string, payload: unknown) => {
      emitted.push({ event, payload });
      return socket;
    },
    connect: () => {
      calls.connect += 1;
      return socket;
    },
    disconnect: () => socket,
  };
  const reset = () => {
    handlers.clear();
    emitted.length = 0;
    calls.connect = 0;
    socket.connected = false;
  };
  return { socket, handlers, emitted, calls, reset };
});

vi.mock("socket.io-client", () => ({ io: () => fake.socket }));

const reload = vi.hoisted(() => ({ calls: 0 }));
vi.mock("./reloadPage.ts", () => ({
  reloadPage: () => {
    reload.calls += 1;
  },
}));

const serverSends = (event: string, payload?: unknown) => {
  act(() => {
    if (event === "connect") fake.socket.connected = true;
    if (event === "disconnect" || event === "connect_error") fake.socket.connected = false;
    fake.handlers.get(event)?.(payload);
  });
};

const snapshot = (overrides: Partial<DisplaySnapshot> = {}): DisplaySnapshot => ({
  protocol: PROTOCOL_VERSION,
  show: {
    id: "demo",
    name: "Demo Show",
    theme: { id: "base" },
    states: [
      { id: "normal", label: "Normal", effect: "none" },
      { id: "red-alert", label: "Red alert", effect: "alert", banner: "RED ALERT" },
    ],
    signals: [],
    sounds: false,
  },
  state: "normal",
  signals: {},
  display: { id: "bridge-1", scale: 1, panel: { inches: 90, buttonCm: 1.5 } },
  screen: ScreenSchema.parse({
    schemaVersion: 2,
    id: "welcome",
    name: "Welcome",
    root: {
      id: "root",
      type: "container",
      layout: { kind: "stack", direction: "column" },
      children: [
        { node: { id: "title", type: "widget", kind: "title", props: { text: "WELCOME ABOARD" } } },
        {
          node: {
            id: "status",
            type: "widget",
            kind: "text",
            props: { text: "ALL CLEAR" },
            when: [{ state: "red-alert", props: { text: "BATTLE STATIONS", tone: "danger" } }],
          },
        },
        { node: { id: "go", type: "widget", kind: "button", props: { label: "ENGAGE" } } },
      ],
    },
  }),
  preview: false,
  navigated: false,
  ...overrides,
});

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

beforeEach(() => {
  fake.reset();
  reload.calls = 0;
  sessionStorage.clear();
});

describe("display page", () => {
  it("says hello with its display id once connected", () => {
    renderAt("/d/bridge-1");
    expect(screen.getByText("CONNECTING")).toBeInTheDocument();

    serverSends("connect");

    expect(fake.emitted).toEqual([
      { event: "hello", payload: { role: "display", displayId: "bridge-1", protocol: PROTOCOL_VERSION } },
    ]);
  });

  it("renders the screen from the snapshot", () => {
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", snapshot());

    expect(screen.getByRole("heading", { name: "WELCOME ABOARD" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ENGAGE" })).toBeInTheDocument();
  });

  it("keeps the last screen while reconnecting", () => {
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", snapshot());
    serverSends("disconnect");

    expect(screen.getByRole("heading", { name: "WELCOME ABOARD" })).toBeInTheDocument();
    expect(screen.getByText("RECONNECTING")).toBeInTheDocument();

    serverSends("connect");
    expect(screen.queryByText("RECONNECTING")).not.toBeInTheDocument();
  });

  it("reconnects after the server drops it on purpose", () => {
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("disconnect", "transport close");
    expect(fake.calls.connect).toBe(0);

    serverSends("disconnect", "io server disconnect");
    expect(fake.calls.connect).toBe(1);
  });

  it("says when no screen is assigned, with the display id in large type", () => {
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", snapshot({ screen: null }));

    expect(screen.getByText("NO SCREEN ASSIGNED")).toBeInTheDocument();
    expect(screen.getByText("bridge-1")).toHaveClass("status-message__code");
    expect(screen.getByText("Demo Show")).toBeInTheDocument();
  });

  it("switches state from a state event without a new snapshot", () => {
    const { container } = renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", snapshot());
    expect(screen.getByText("ALL CLEAR")).toBeInTheDocument();

    serverSends("state", { state: "red-alert" });

    const root = container.querySelector(".screen");
    expect(root).toHaveAttribute("data-state", "red-alert");
    expect(root).toHaveAttribute("data-effect", "alert");
    expect(screen.getByText("BATTLE STATIONS")).toHaveAttribute("data-tone", "danger");
  });

  it("starts in the state from the snapshot", () => {
    const { container } = renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", snapshot({ state: "red-alert" }));

    expect(container.querySelector(".screen")).toHaveAttribute("data-effect", "alert");
  });

  it("previews another theme and variant from the URL", () => {
    const { container } = renderAt("/d/bridge-1?theme=lcars&variant=picard");
    serverSends("connect");
    serverSends("snapshot", snapshot());

    const root = container.querySelector(".screen");
    expect(root).toHaveAttribute("data-theme", "lcars");
    expect(root).toHaveAttribute("data-variant", "picard");
  });

  it("renders an unknown state as normal", () => {
    const { container } = renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", snapshot({ state: "mystery" }));

    expect(container.querySelector(".screen")).toHaveAttribute("data-effect", "none");
    expect(screen.getByText("ALL CLEAR")).toBeInTheDocument();
  });

  it("shows a server error before any snapshot", () => {
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("error", { code: "NO_ACTIVE_SHOW", message: "No show is active" });

    expect(screen.getByText("No show is active")).toBeInTheDocument();
  });

  it("shows an error instead of reloading twice for a protocol mismatch", () => {
    sessionStorage.setItem("interactive-displays.protocolReload", String(PROTOCOL_VERSION + 1));
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", snapshot({ protocol: PROTOCOL_VERSION + 1 }));

    expect(screen.getByText(/Clear the browser cache/)).toBeInTheDocument();
  });

  it("marks a draft preview so nobody mistakes it for the published screen", () => {
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", snapshot());
    expect(screen.queryByText("DRAFT PREVIEW")).not.toBeInTheDocument();

    serverSends("snapshot", snapshot({ preview: true }));
    expect(screen.getByText("DRAFT PREVIEW")).toBeInTheDocument();
  });

  it("reloads when the operator asks it to", () => {
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("reload");
    expect(reload.calls).toBe(1);
  });

  it("reloads once for a protocol mismatch", () => {
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", snapshot({ protocol: PROTOCOL_VERSION + 1 }));
    expect(reload.calls).toBe(1);
  });

  it("rejects an invalid display id", () => {
    renderAt("/d/Not%20Valid");
    expect(screen.getByText("INVALID DISPLAY ID")).toBeInTheDocument();
  });

  it("remembers the display id from the URL", () => {
    renderAt("/d/bridge-1");
    expect(localStorage.getItem("interactive-displays.displayId")).toBe("bridge-1");
  });

  it("gives a new browser an id at /d", () => {
    renderAt("/d");
    expect(screen.getByText(/^d-[0-9a-f]{6}$/)).toBeInTheDocument();
  });

  it("reuses the remembered id at /d", () => {
    localStorage.setItem("interactive-displays.displayId", "bridge-7");
    renderAt("/");
    expect(screen.getByText("bridge-7")).toBeInTheDocument();
  });
});

describe("starting without the server", () => {
  const remember = (overrides: Partial<DisplaySnapshot> = {}) => createPictureKeeper("bridge-1").snapshot(snapshot(overrides));

  it("shows its last picture, in the state it was in, until the server is back", () => {
    const first = renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", snapshot());
    serverSends("state", { state: "red-alert" });
    first.unmount();
    fake.reset();

    renderAt("/d/bridge-1");
    expect(screen.getByText("CONNECTING")).toBeInTheDocument();
    serverSends("connect_error");
    expect(screen.getByText("BATTLE STATIONS")).toBeInTheDocument();
    expect(screen.getByText("RECONNECTING")).toBeInTheDocument();

    serverSends("connect");
    serverSends("snapshot", snapshot({ state: "normal" }));
    expect(screen.getByText("ALL CLEAR")).toBeInTheDocument();
    expect(screen.queryByText("RECONNECTING")).not.toBeInTheDocument();
  });

  it("does not wait for a server that never answers", () => {
    vi.useFakeTimers();
    try {
      remember();
      renderAt("/d/bridge-1");
      expect(screen.getByText("CONNECTING")).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(PATIENCE_MS));
      expect(screen.getByText("ALL CLEAR")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not show another display's picture", () => {
    remember();
    renderAt("/d/bridge-2");
    serverSends("connect_error");
    expect(screen.getByText("CONNECTING")).toBeInTheDocument();
  });
});

describe("live values and controls", () => {
  const liveScreen = ScreenSchema.parse({
    schemaVersion: 2,
    id: "tactical",
    name: "Tactical",
    root: {
      id: "root",
      type: "container",
      layout: { kind: "stack", direction: "column" },
      children: [
        { node: { id: "shields", type: "widget", kind: "readout", props: { label: "SHIELDS" }, bind: { value: { signal: "shields" } } } },
        {
          node: {
            id: "raise",
            type: "widget",
            kind: "button",
            props: { label: "RAISE SHIELDS" },
            actions: [{ do: "setSignal", signal: "shields", value: 100 }],
          },
        },
        { node: { id: "replay", type: "widget", kind: "button", props: { label: "REPLAY" }, actions: [{ do: "video", target: "feed", command: "restart" }] } },
        { node: { id: "feed", type: "widget", kind: "video", props: { asset: "sweep.mp4", autoplay: false } } },
      ],
    },
  });
  const liveSnapshot = (overrides: Partial<DisplaySnapshot> = {}) => {
    const base = snapshot();
    return snapshot({
      show: {
        ...base.show,
        signals: [SignalDefSchema.parse({ id: "shields", label: "Shields", scope: "shared", source: { kind: "manual" } })],
        states: [...base.show.states, { id: "yellow-alert", label: "Yellow alert", effect: "warning", sound: "warning" }],
      },
      signals: { shields: 40 },
      screen: liveScreen,
      ...overrides,
    });
  };
  const shieldValue = () => document.querySelector(".base-readout__value")?.textContent;

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("follows shared values from the server", () => {
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", liveSnapshot());
    expect(shieldValue()).toBe("40");

    serverSends("signals", { values: { shields: 85 } });
    expect(shieldValue()).toBe("85");
  });

  it("tells the server when a control with a show-wide action is used", () => {
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", liveSnapshot());
    fireEvent.click(screen.getByRole("button", { name: "RAISE SHIELDS" }));

    expect(fake.emitted.at(-1)).toEqual({ event: "press", payload: { nodeId: "raise" } });
  });

  it("does not save up presses made without the server", () => {
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", liveSnapshot());
    serverSends("disconnect", "transport close");
    fireEvent.click(screen.getByRole("button", { name: "RAISE SHIELDS" }));

    expect(fake.emitted.map((each) => each.event)).not.toContain("press");
  });

  it("runs video commands from its own buttons and from the operator", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", liveSnapshot());

    fireEvent.click(screen.getByRole("button", { name: "REPLAY" }));
    serverSends("video", { target: "feed", command: "play" });
    await act(async () => {
      await Promise.resolve();
    });

    expect(play).toHaveBeenCalledTimes(2);
    // Video buttons work on the display alone.
    expect(fake.emitted.map((each) => each.event)).not.toContain("press");
  });

  it("flashes a control another display used, runs its videos here, and does not press it again", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", liveSnapshot());
    const replay = screen.getByRole("button", { name: "REPLAY" });
    expect(replay).toHaveAttribute("data-flash", "false");

    serverSends("trigger", { nodeId: "replay" });
    await act(async () => {
      await Promise.resolve();
    });

    expect(replay).toHaveAttribute("data-flash", "true");
    expect(play).toHaveBeenCalledTimes(1);
    expect(fake.emitted.map((each) => each.event)).not.toContain("press");
    // A control this display does not show is ignored.
    serverSends("trigger", { nodeId: "missing" });
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("sounds a state's alarm when the show enters it, only with sounds on", () => {
    const oscillators = vi.fn(() => ({
      type: "sine",
      frequency: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      connect: (node: unknown) => node,
      start: vi.fn(),
      stop: vi.fn(),
    }));
    const audioContext = vi.fn(function FakeAudioContext() {
      return {
        currentTime: 0,
        state: "running",
        destination: {},
        resume: () => Promise.resolve(),
        createOscillator: oscillators,
        createGain: () => ({ gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, connect: (node: unknown) => node }),
      };
    });
    vi.stubGlobal("AudioContext", audioContext);

    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", liveSnapshot());
    serverSends("state", { state: "yellow-alert" });
    expect(audioContext).not.toHaveBeenCalled();

    const base = liveSnapshot();
    serverSends("snapshot", liveSnapshot({ show: { ...base.show, sounds: true } }));
    serverSends("state", { state: "normal" });
    serverSends("state", { state: "yellow-alert" });
    expect(audioContext).toHaveBeenCalledTimes(1);
    expect(oscillators).toHaveBeenCalledTimes(2);

    // A reconnect's snapshot brings a state the show entered while this display was away: no late alarm.
    serverSends("snapshot", liveSnapshot({ show: { ...base.show, sounds: true }, state: "normal" }));
    serverSends("snapshot", liveSnapshot({ show: { ...base.show, sounds: true }, state: "yellow-alert" }));
    expect(oscillators).toHaveBeenCalledTimes(2);

    // A show can play another theme's sound pack.
    const warning = getThemeSound("crt", "warning");
    const tones = warning ? warning.steps.filter((step) => step.gain > 0).length * warning.repeat : 0;
    serverSends("snapshot", liveSnapshot({ show: { ...base.show, sounds: true, soundPack: "crt" }, state: "normal" }));
    serverSends("state", { state: "yellow-alert" });
    expect(oscillators).toHaveBeenCalledTimes(2 + tones);
  });
});

describe("identify", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("flashes the label over the screen for a few seconds", () => {
    renderAt("/d/bridge-1");
    serverSends("connect");
    serverSends("snapshot", snapshot());
    serverSends("identify", { label: "Bridge 1" });

    expect(screen.getByRole("alert")).toHaveTextContent("Bridge 1");
    expect(screen.getByRole("heading", { name: "WELCOME ABOARD" })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(IDENTIFY_MS);
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
