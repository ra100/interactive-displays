import { applyOps, catalog, type Op, type Screen, ScreenSchema, ShowSchema } from "@interactive-displays/core";
import { decorCatalog } from "@interactive-displays/themes/manifest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Call, fakeFetch } from "../../testing/fakeFetch.ts";
import { fakeServer } from "../../testing/fakeSocket.ts";
import { sampleOverview } from "../../testing/fixtures.ts";
import { EditorPage } from "./EditorPage.tsx";

vi.mock("socket.io-client", async () => ({ io: (await import("../../testing/fakeSocket.ts")).fakeIo }));

const bridge = (): Screen =>
  ScreenSchema.parse({
    schemaVersion: 2,
    id: "bridge",
    name: "Bridge",
    revision: 0,
    published: 0,
    root: {
      id: "root",
      type: "container",
      layout: { kind: "frame", archetype: "sidebar" },
      children: [
        { slot: "title", node: { id: "title", type: "widget", kind: "title", props: { text: "BRIDGE" } } },
        { slot: "nav", node: { id: "helm", type: "widget", kind: "button", props: { label: "HELM" } } },
        { slot: "main", node: { id: "note", type: "widget", kind: "text", props: { text: "All quiet." } } },
      ],
    },
  });

// The screen another display shows, with a control a trigger can use.
const engineering = (): Screen =>
  ScreenSchema.parse({
    schemaVersion: 2,
    id: "engineering",
    name: "Engineering",
    revision: 2,
    root: {
      id: "root",
      type: "container",
      layout: { kind: "stack", direction: "column" },
      children: [
        { node: { id: "eject", type: "widget", kind: "button", props: { label: "EJECT" }, actions: [{ do: "sound", sound: "alert" }] } },
        { node: { id: "idle", type: "widget", kind: "button", props: { label: "IDLE" } } },
      ],
    },
  });

// A small stand-in for the server: it applies ops like the real one and counts revisions.
let draft: Screen;
let conflicts = 0;
let calls: Call[];
let ai: { model: string } | null;

beforeEach(() => {
  fakeServer.reset();
  localStorage.clear();
  draft = bridge();
  conflicts = 0;
  ai = null;
  calls = fakeFetch(({ method, path, body }) => {
    if (path === "/api/session") return { body: { tokenRequired: false, tokenValid: true, publicUrl: null, ai } };
    if (method === "POST" && path === "/api/screens/bridge/fill") {
      const ops: Op[] = [{ op: "update", id: "note", props: { text: "TORPEDO TUBES LOADED" } }];
      const proposed = applyOps(draft, ops, { catalog, decor: decorCatalog });
      if (!proposed.ok) throw new Error("bad fixture");
      return { body: { ops, screen: proposed.screen, lint: [], summary: "Turned the note into a torpedo status line." } };
    }
    if (path === "/api/assets") return { body: { assets: [] } };
    if (method === "GET" && path === "/api/screens/bridge") return { body: { screen: draft, lint: [], onAir: [] } };
    if (method === "GET" && path === "/api/screens/engineering") return { body: { screen: engineering(), lint: [], onAir: [] } };
    if (method === "POST" && path === "/api/screens/bridge/ops") {
      const { baseRevision, ops } = body as { baseRevision: number; ops: Op[] };
      if (conflicts > 0 || baseRevision !== draft.revision) {
        conflicts = Math.max(0, conflicts - 1);
        return { status: 409, body: { error: "The screen changed", revision: draft.revision } };
      }
      const result = applyOps(draft, ops, { catalog, decor: decorCatalog });
      if (!result.ok) return { status: 422, body: { error: "Invalid", issues: result.issues } };
      draft = { ...result.screen, revision: draft.revision + 1 };
      return { body: { screen: draft, lint: [] } };
    }
    if (method === "POST" && path === "/api/screens/bridge/publish") {
      draft = { ...draft, published: draft.revision };
      return { body: { screen: draft, onAir: ["lobby"] } };
    }
    if (method === "GET" && path === "/api/screens/bridge/revisions") {
      return { body: { revisions: [{ revision: draft.revision, savedAt: "2026-10-15T10:00:00.000Z" }, { revision: 0, savedAt: null }] } };
    }
    if (method === "POST" && path === "/api/screens/bridge/revert") {
      draft = { ...bridge(), revision: draft.revision + 1 };
      return { body: { screen: draft, lint: [] } };
    }
    return undefined;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const open = async (overview = sampleOverview()) => {
  render(
    <MemoryRouter initialEntries={["/builder/bridge"]}>
      <Routes>
        <Route path="/builder/:screenId" element={<EditorPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await waitFor(() => expect(fakeServer.emitted.length).toBe(0));
  fakeServer.send("connect");
  fakeServer.send("overview", overview);
  await screen.findByRole("heading", { name: "Bridge", level: 1 });
};

const opsSent = () =>
  calls.filter((call) => call.path === "/api/screens/bridge/ops").map((call) => call.body as { baseRevision: number; ops: Op[] });

const outline = () => within(screen.getByRole("tree", { name: "Outline" }));
const inspector = () => within(screen.getByRole("tabpanel", { name: "Selection" }));
const preview = () => screen.getByRole("region", { name: "Preview" });

const selectInOutline = async (name: RegExp) => userEvent.click(outline().getByRole("treeitem", { name }));

describe("screen editor", () => {
  it("opens the draft, watches it and shows it with the display runtime", async () => {
    await open();
    expect(fakeServer.emitted.map((event) => event.event)).toEqual(["hello", "watch"]);
    expect(fakeServer.emitted[1]).toEqual({ event: "watch", payload: { screenId: "bridge" } });
    expect(within(preview()).getByText("BRIDGE")).toBeInTheDocument();
    expect(screen.getByText("Published")).toBeInTheDocument();
  });

  it("edits a prop from the inspector and saves it as an op", async () => {
    await open();
    await selectInOutline(/Button · HELM/);
    const label = inspector().getByLabelText("Label");
    await userEvent.clear(label);
    await userEvent.type(label, "HELM CONTROL");
    await userEvent.tab();

    await waitFor(() => expect(opsSent()).toEqual([{ baseRevision: 0, ops: [{ op: "update", id: "helm", props: { label: "HELM CONTROL" } }] }]));
    expect(within(preview()).getByText("HELM CONTROL")).toBeInTheDocument();

  });

  it("selects a node by clicking it in the preview", async () => {
    await open();
    await userEvent.click(within(preview()).getByText("All quiet."));
    expect(inspector().getByRole("heading", { name: "Text · All quiet." })).toBeInTheDocument();
  });

  it("undoes and redoes with the buttons", async () => {
    await open();
    await selectInOutline(/Text · All quiet/);
    await userEvent.click(inspector().getByRole("radio", { name: "danger" }));
    await waitFor(() => expect(opsSent()).toHaveLength(1));

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(opsSent()).toHaveLength(2));
    // The tone was not set before, so undo removes it again.
    expect(opsSent()[1]).toEqual({ baseRevision: 1, ops: [{ op: "update", id: "note", props: { tone: null } }] });

    await userEvent.click(screen.getByRole("button", { name: "Redo" }));
    await waitFor(() => expect(opsSent()[2]?.ops).toEqual([{ op: "update", id: "note", props: { tone: "danger" } }]));
  });

  it("adds a widget from the Add panel into the selected slot", async () => {
    await open();
    await userEvent.click(outline().getByRole("treeitem", { name: /^status/ }));
    const add = within(screen.getByRole("region", { name: "Add" }));
    await userEvent.click(add.getByText("Button", { selector: ".palette-item__label" }));

    await waitFor(() =>
      expect(opsSent()[0]?.ops).toEqual([
        {
          op: "insert",
          parent: "root",
          index: 3,
          child: { slot: "status", node: { id: "button", type: "widget", kind: "button", props: { label: "ENGAGE" } } },
        },
      ]),
    );
    expect(inspector().getByRole("heading", { name: "Button · ENGAGE" })).toBeInTheDocument();
  });

  it("deletes the selection with the Delete key", async () => {
    await open();
    await selectInOutline(/Text · All quiet/);
    fireEvent.keyDown(window, { key: "Delete" });
    await waitFor(() => expect(opsSent()[0]?.ops).toEqual([{ op: "remove", id: "note" }]));
    expect(within(preview()).queryByText("All quiet.")).not.toBeInTheDocument();
  });

  it("moves a node to another slot from the inspector", async () => {
    await open();
    await selectInOutline(/Button · HELM/);
    await userEvent.selectOptions(inspector().getByLabelText("Slot"), "status");
    await waitFor(() => expect(opsSent()[0]?.ops).toEqual([{ op: "move", id: "helm", parent: "root", index: 2 }, { op: "place", id: "helm", slot: "status" }]));
  });

  it("draws one part smaller than the rest of the screen", async () => {
    await open();
    await selectInOutline(/Button · HELM/);
    await userEvent.selectOptions(inspector().getByRole("combobox", { name: /^Size/ }), "60%");
    await waitFor(() => expect(opsSent()[0]?.ops).toEqual([{ op: "set", id: "helm", scale: 0.6 }]));
    await waitFor(() =>
      expect(within(preview()).getByText("HELM").closest(".node-scale")).toHaveStyle({ "--u": "calc(var(--u-screen) * 0.6)" }),
    );
  });

  it("previews the screen rearranged on a portrait display and sets how a part turns", async () => {
    await open();
    await userEvent.click(within(screen.getByRole("radiogroup", { name: "Preview aspect" })).getByRole("radio", { name: "9:16" }));
    expect(within(screen.getByRole("main")).getByRole("note")).toHaveTextContent("Rearranged for a portrait display");
    expect(preview().querySelector(".frame")).toHaveAttribute("data-orientation", "portrait");
    expect(preview().querySelector('.slot[data-slot="nav"]')).toHaveAttribute("data-direction", "row");

    await selectInOutline(/Frame/);
    await userEvent.selectOptions(inspector().getByRole("combobox", { name: /Arrangement/ }), "Keep as designed");
    await waitFor(() => expect(opsSent()[0]?.ops).toEqual([{ op: "set", id: "root", turned: { arrange: "keep" } }]));
    await waitFor(() => expect(preview().querySelector(".frame")).toHaveAttribute("data-orientation", "landscape"));
  });

  it("edits a prop for one show state only", async () => {
    await open();
    await userEvent.selectOptions(screen.getByLabelText("State"), "red-alert");
    await selectInOutline(/Text · All quiet/);
    await userEvent.click(inspector().getByRole("radio", { name: "Only in Red alert" }));
    await userEvent.click(inspector().getByRole("radio", { name: "danger" }));

    await waitFor(() =>
      expect(opsSent()[0]?.ops).toEqual([{ op: "set", id: "note", when: [{ state: "red-alert", props: { tone: "danger" } }] }]),
    );
    expect(inspector().getByText("Changes per state")).toBeInTheDocument();
  });

  it("asks before publishing a screen that is on air, then publishes the saved revision", async () => {
    await open();
    await selectInOutline(/Button · HELM/);
    await userEvent.click(inspector().getByRole("radio", { name: "danger" }));
    await waitFor(() => expect(opsSent()).toHaveLength(1));
    expect(await screen.findByText("Saved")).toBeInTheDocument();

    fakeServer.send("overview", sampleOverview({ screens: [{ ...sampleOverview().screens[0], revision: 1, published: 0 } as never] }));
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));
    const dialog = within(screen.getByRole("dialog", { name: "Publish Bridge?" }));
    expect(dialog.getByText(/on air at once on lobby/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Publish" }));

    await waitFor(() =>
      expect(calls.find((call) => call.path === "/api/screens/bridge/publish")?.body).toEqual({ revision: 1 }),
    );
    expect(await screen.findByText("Published revision 1 to 1 display")).toBeInTheDocument();
  });

  it("shows edits someone else makes to the same draft", async () => {
    await open();
    const theirs = bridge();
    if (theirs.root.type === "container") theirs.root.children[2] = { slot: "main", node: { id: "note", type: "widget", kind: "text", props: { text: "Edited elsewhere." } } };
    fakeServer.send("screen", { screenId: "bridge", screen: { ...theirs, revision: 4 }, lint: [] });
    expect(await within(preview()).findByText("Edited elsewhere.")).toBeInTheDocument();
  });

  it("says so when the screen is deleted", async () => {
    await open();
    fakeServer.send("screen", { screenId: "bridge", screen: null, lint: [] });
    expect(await screen.findByRole("heading", { name: "This screen was deleted" })).toBeInTheDocument();
  });

  it("reloads and sends again when someone else saved first", async () => {
    await open();
    conflicts = 1;
    await selectInOutline(/Button · HELM/);
    await userEvent.click(inspector().getByRole("radio", { name: "danger" }));

    await waitFor(() => expect(opsSent()).toHaveLength(2));
    expect(opsSent().map((sent) => sent.baseRevision)).toEqual([0, 0]);
    expect(draft.revision).toBe(1);
  });

  it("restores an earlier revision from the history", async () => {
    await open();
    draft = { ...draft, revision: 2 };
    fakeServer.send("screen", { screenId: "bridge", screen: draft, lint: [] });
    await userEvent.click(screen.getByRole("tab", { name: "History" }));
    const history = within(screen.getByRole("tabpanel", { name: "History" }));
    expect(await history.findByText("Revision 0")).toBeInTheDocument();
    expect(history.getByText("Revision 2")).toBeInTheDocument();
    await userEvent.click(history.getByRole("button", { name: "Restore" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Restore" }));

    await waitFor(() =>
      expect(calls.find((call) => call.path === "/api/screens/bridge/revert")?.body).toEqual({ baseRevision: 2, revision: 0 }),
    );
    expect(await screen.findByText("Restored revision 0 as revision 3")).toBeInTheDocument();
  });

  it("sends the draft to a display as a preview", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Send to display" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Preview on Engineering 1" }));
    expect(calls.find((call) => call.path === "/api/displays/eng-1/preview")).toMatchObject({ method: "PUT", body: { screen: "bridge" } });
  });
});

describe("live values and actions", () => {
  const liveBridge = (): Screen => {
    const screen = bridge();
    const root = screen.root;
    if (root.type !== "container") throw new Error("no root");
    return {
      ...screen,
      root: {
        ...root,
        children: [
          ...root.children,
          { slot: "main", node: { id: "shields", type: "widget", kind: "gauge", props: { label: "SHIELDS", value: 50 } } },
          { slot: "main", node: { id: "modes", type: "widget", kind: "button-group", props: { items: ["A", "B"] } } },
        ],
      },
    };
  };
  const base = sampleOverview();
  const withSignals = sampleOverview({
    show: ShowSchema.parse({
      ...base.show,
      signals: [{ id: "shields", label: "Shields", scope: "shared", source: { kind: "manual", initial: 30 } }],
    }),
    signals: { shields: 80 },
  });
  const section = (name: string) => within(inspector().getByRole("region", { name }));
  const lastOps = () => opsSent().at(-1)?.ops;

  it("binds a gauge to a show signal or to a value that wanders by itself", async () => {
    draft = liveBridge();
    await open(withSignals);
    // The preview follows the shared value, like the displays.
    await selectInOutline(/Gauge · SHIELDS/);
    const live = section("Live value");

    await userEvent.selectOptions(live.getByRole("combobox", { name: "Value" }), "Shields (shared)");
    await waitFor(() => expect(lastOps()).toEqual([{ op: "set", id: "shields", bind: { value: { signal: "shields" } } }]));
    await waitFor(() => expect(within(preview()).getByText("80")).toBeInTheDocument());

    await userEvent.selectOptions(live.getByRole("combobox", { name: "Value" }), "Wanders");
    await waitFor(() =>
      expect(lastOps()).toEqual([
        { op: "set", id: "shields", bind: { value: { ambient: { kind: "walk", min: 0, max: 100, volatility: 0.3 } } } },
      ]),
    );

    await userEvent.selectOptions(live.getByRole("combobox", { name: "Value" }), "Its own value");
    await waitFor(() => expect(lastOps()).toEqual([{ op: "set", id: "shields", bind: null }]));
  });

  it("keeps how a generated value moves in an alert when its range changes", async () => {
    const plain = liveBridge();
    const bind = { value: { ambient: { kind: "walk", min: 60, max: 80, volatility: 0.3 }, byState: { "red-alert": { min: 90, max: 99 } } } };
    draft = ScreenSchema.parse(JSON.parse(JSON.stringify(plain).replace('"props":{"label":"SHIELDS","value":50}', `"props":{"label":"SHIELDS","value":50},"bind":${JSON.stringify(bind)}`)));
    await open(withSignals);
    await selectInOutline(/Gauge · SHIELDS/);
    const live = section("Live value");
    expect(live.getByText("Moves differently in Red alert.")).toBeInTheDocument();
    const lowest = live.getByLabelText("Lowest");
    await userEvent.clear(lowest);
    await userEvent.type(lowest, "50{Enter}");
    await waitFor(() =>
      expect(lastOps()).toEqual([
        { op: "set", id: "shields", bind: { value: { ambient: { kind: "walk", min: 50, max: 80, volatility: 0.3 }, byState: { "red-alert": { min: 90, max: 99 } } } } },
      ]),
    );
  });

  it("makes one row of a reading list live, starting around the value it was written with", async () => {
    const list = { slot: "main", node: { id: "vitals", type: "widget", kind: "readout-list", props: { label: "VITALS", rows: [["PULSE", "72", "bpm"], ["TYPE", "O NEG"]] } } };
    const plain = JSON.parse(JSON.stringify(liveBridge())) as { root: { children: unknown[] } };
    plain.root.children.push(list);
    draft = ScreenSchema.parse(plain);
    await open(withSignals);
    await selectInOutline(/Readout list · VITALS/);
    await userEvent.selectOptions(section("Live value").getByRole("combobox", { name: "Make a row live" }), "PULSE");
    await waitFor(() =>
      expect(lastOps()).toEqual([{ op: "set", id: "vitals", bind: { "rows:PULSE": { ambient: { kind: "walk", min: 64.8, max: 79.2, volatility: 0.3 } } } }]),
    );
    await userEvent.selectOptions(section("Live value").getByRole("combobox", { name: "PULSE" }), "Shields (shared)");
    await waitFor(() => expect(lastOps()).toEqual([{ op: "set", id: "vitals", bind: { "rows:PULSE": { signal: "shields" } } }]));
  });

  it("offers values that move by themselves only for props that take any number", async () => {
    draft = liveBridge();
    await open(withSignals);
    await selectInOutline(/Button group/);
    const select = section("Live value").getByRole("combobox", { name: "Selected" });
    expect(within(select).getByRole("option", { name: "Shields (shared)" })).toBeInTheDocument();
    expect(within(select).queryByRole("option", { name: "Wanders" })).toBeNull();
  });

  it("moves a shared value by the signal's step, and shows a refused range as it was", async () => {
    draft = liveBridge();
    const stepped = sampleOverview({
      show: ShowSchema.parse({
        ...base.show,
        signals: [{ id: "shields", label: "Shields", scope: "shared", source: { kind: "manual", initial: 30, step: 5 } }],
      }),
    });
    await open(stepped);
    await selectInOutline(/Button · HELM/);
    await userEvent.selectOptions(section("When used").getByRole("combobox", { name: "New action" }), "Set a shared value");
    await userEvent.click(section("When used").getByRole("button", { name: "Add" }));
    await userEvent.selectOptions(await section("When used").findByRole("combobox", { name: "How" }), "Up or down by");
    await waitFor(() => expect(lastOps()).toEqual([{ op: "set", id: "helm", actions: [{ do: "setSignal", signal: "shields", delta: 5 }] }]));

    await selectInOutline(/Gauge · SHIELDS/);
    await userEvent.selectOptions(section("Live value").getByRole("combobox", { name: "Value" }), "Wanders");
    const lowest = await section("Live value").findByRole("spinbutton", { name: "Lowest" });
    await userEvent.clear(lowest);
    await userEvent.type(lowest, "200{Enter}");
    expect(await screen.findByText("The lowest value must be below the highest")).toBeInTheDocument();
    expect(lowest).toHaveValue(0);
  });

  it("gives a control actions, and removes them", async () => {
    draft = liveBridge();
    await open(withSignals);
    await selectInOutline(/Button · HELM/);
    const actions = () => section("When used");

    const add = async (label: string) => {
      await userEvent.selectOptions(actions().getByRole("combobox", { name: "New action" }), label);
      await userEvent.click(actions().getByRole("button", { name: "Add" }));
    };

    // Choosing alone adds nothing: arrowing through the list must not add actions.
    await userEvent.selectOptions(actions().getByRole("combobox", { name: "New action" }), "Go back");
    expect(opsSent()).toHaveLength(0);
    await userEvent.selectOptions(actions().getByRole("combobox", { name: "New action" }), "Choose…");
    expect(actions().getByRole("button", { name: "Add" })).toBeDisabled();

    await add("Go to screen");
    await waitFor(() => expect(lastOps()).toEqual([{ op: "set", id: "helm", actions: [{ do: "navigate", screen: "engineering" }] }]));

    await add("Set a shared value");
    await waitFor(() =>
      expect(lastOps()).toEqual([
        {
          op: "set",
          id: "helm",
          actions: [
            { do: "navigate", screen: "engineering" },
            { do: "setSignal", signal: "shields", value: 0 },
          ],
        },
      ]),
    );

    await userEvent.selectOptions(actions().getByRole("combobox", { name: "Screen" }), "Draft only");
    await waitFor(() => expect(lastOps()?.[0]).toMatchObject({ actions: [{ do: "navigate", screen: "draft" }, { do: "setSignal" }] }));

    await userEvent.click(actions().getByRole("button", { name: "Remove Go to screen" }));
    await userEvent.click(actions().getByRole("button", { name: "Remove Set a shared value" }));
    await waitFor(() => expect(lastOps()).toEqual([{ op: "set", id: "helm", actions: null }]));
  });

  it("aims actions at other displays, waits before them, and uses a control on another display", async () => {
    draft = liveBridge();
    await open();
    await selectInOutline(/Button · HELM/);
    const actions = () => section("When used");

    // Choosing it loads the screens the other displays show; then their controls can be triggered.
    await userEvent.selectOptions(actions().getByRole("combobox", { name: "New action" }), "Use a control on another display");
    await waitFor(() => expect(actions().getByRole("button", { name: "Add" })).toBeEnabled());
    await userEvent.click(actions().getByRole("button", { name: "Add" }));
    await waitFor(() => expect(lastOps()).toEqual([{ op: "set", id: "helm", actions: [{ do: "trigger", target: "eject", on: "others" }] }]));
    const control = await actions().findByRole("combobox", { name: "Control" });
    // Only controls that do something are offered.
    expect(within(control).queryByRole("option", { name: /IDLE/ })).toBeNull();

    await userEvent.selectOptions(actions().getByRole("combobox", { name: "Runs on" }), "Displays and screens I choose");
    await waitFor(() => expect(lastOps()?.[0]).toMatchObject({ actions: [{ do: "trigger", on: { displays: ["eng-1"] } }] }));
    await userEvent.click(await actions().findByRole("checkbox", { name: "Bridge" }));
    await waitFor(() => expect(lastOps()?.[0]).toMatchObject({ actions: [{ on: { displays: ["eng-1"], screens: ["bridge"] } }] }));

    const wait = actions().getByRole("spinbutton", { name: "Wait (seconds)" });
    await userEvent.type(wait, "1.5{Enter}");
    await waitFor(() => expect(lastOps()?.[0]).toMatchObject({ actions: [{ do: "trigger", after: 1.5 }] }));

    await userEvent.selectOptions(actions().getByRole("combobox", { name: "New action" }), "Play a sound");
    await userEvent.click(actions().getByRole("button", { name: "Add" }));
    await waitFor(() => expect(lastOps()?.[0]).toMatchObject({ actions: [{ do: "trigger" }, { do: "sound" }] }));
    const runsOn = actions().getAllByRole("combobox", { name: "Runs on" })[1];
    if (!runsOn) throw new Error("no target for the sound");
    await userEvent.selectOptions(runsOn, "Every display");
    await waitFor(() => expect(lastOps()?.[0]).toMatchObject({ actions: [{ do: "trigger" }, { do: "sound", on: "all" }] }));
    await userEvent.selectOptions(runsOn, "This display");
    await waitFor(() => expect(lastOps()?.[0]).toMatchObject({ actions: [{ do: "trigger" }, { do: "sound" }] }));
    expect(lastOps()?.[0]).not.toMatchObject({ actions: [{}, { on: expect.anything() }] });
  });

  it("only offers actions the show can do", async () => {
    draft = liveBridge();
    await open();
    await selectInOutline(/Button · HELM/);
    const add = section("When used").getByRole("combobox", { name: "New action" });
    expect(within(add).getByRole("option", { name: "Set a shared value" })).toBeDisabled();
    expect(within(add).getByRole("option", { name: "Control a video" })).toBeDisabled();
    expect(within(add).getByRole("option", { name: "Play a sound" })).toBeEnabled();
  });

  it("edits a list one item per line", async () => {
    draft = liveBridge();
    await open();
    await selectInOutline(/Button group/);
    const items = inspector().getByLabelText("Items");
    expect(items).toHaveValue("A\nB");

    await userEvent.clear(items);
    await userEvent.type(items, "IMPULSE{Enter}WARP");
    await userEvent.tab();
    await waitFor(() => expect(lastOps()).toEqual([{ op: "update", id: "modes", props: { items: ["IMPULSE", "WARP"] } }]));
  });
});

describe("generating", () => {
  it("regenerates a section screen around its locked parts, and Undo brings it back", async () => {
    const original = { ...bridge(), section: "helm" };
    const root = original.root.type === "container" ? original.root : undefined;
    if (!root) throw new Error("no root");
    draft = { ...original, root: { ...root, children: root.children.map((child) => (child.node.id === "title" ? { ...child, node: { ...child.node, locked: true } } : child)) } };
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Regenerate" }));

    await waitFor(() => expect(draft.generator?.recipe).toBe("trek/helm"));
    const title = draft.root.type === "container" ? draft.root.children.find((child) => child.node.id === "title") : undefined;
    expect(title?.node).toMatchObject({ locked: true, props: { text: "BRIDGE" } });
    expect(JSON.stringify(draft.root)).not.toContain("All quiet.");

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(draft.generator).toBeUndefined());
    expect(JSON.stringify(draft.root)).toContain("All quiet.");
  });

  it("offers Regenerate only for screens of a known section", async () => {
    await open();
    expect(screen.queryByRole("button", { name: "Regenerate" })).not.toBeInTheDocument();
  });

  it("offers Fill with AI only when the server has a model", async () => {
    await open();
    expect(screen.queryByRole("button", { name: "Fill with AI" })).not.toBeInTheDocument();
  });

  it("asks the server for a proposal and applies it only when accepted", async () => {
    ai = { model: "claude-opus-5-5" };
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Fill with AI" }));
    const dialog = within(screen.getByRole("dialog", { name: "Fill with AI" }));
    await userEvent.click(dialog.getByRole("button", { name: "Fill the placeholders" }));
    await userEvent.click(dialog.getByRole("button", { name: "Ask" }));

    expect(await dialog.findByText("Turned the note into a torpedo status line.")).toBeInTheDocument();
    expect(calls.find((call) => call.path === "/api/screens/bridge/fill")?.body).toEqual({ baseRevision: 0, brief: "Fill the placeholders" });
    expect(opsSent()).toEqual([]);

    await userEvent.click(dialog.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(opsSent()).toEqual([{ baseRevision: 0, ops: [{ op: "update", id: "note", props: { text: "TORPEDO TUBES LOADED" } }] }]));
    expect(screen.queryByRole("dialog", { name: "Fill with AI" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(JSON.stringify(draft.root)).toContain("All quiet."));
  });

  it("discards a proposal without saving anything", async () => {
    ai = { model: "claude-opus-5-5" };
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Fill with AI" }));
    const dialog = within(screen.getByRole("dialog", { name: "Fill with AI" }));
    await userEvent.type(dialog.getByLabelText("What should change?"), "Torpedoes");
    await userEvent.click(dialog.getByRole("button", { name: "Ask" }));
    await userEvent.click(await dialog.findByRole("button", { name: "Discard" }));
    expect(opsSent()).toEqual([]);
  });
});
