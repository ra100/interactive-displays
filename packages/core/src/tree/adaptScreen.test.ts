import { describe, expect, it } from "vitest";
import { ScreenSchema } from "../schema/screen.ts";
import { ShowSchema } from "../schema/show.ts";
import { adaptScreen } from "./adaptScreen.ts";
import { findNode } from "./tree.ts";

const show = (patch: object = {}) => ShowSchema.parse({ schemaVersion: 1, id: "s", name: "S", theme: { id: "base" }, ...patch });

const from = show({
  signals: [
    { id: "eps.load", label: "EPS", scope: "shared", source: { kind: "walk", min: 40, max: 60, volatility: 0.2 }, byState: { "red-alert": { max: 99 }, gone: { max: 10 } } },
    { id: "shields", label: "Shields", scope: "shared", source: { kind: "manual" } },
  ],
});

const screen = ScreenSchema.parse({
  schemaVersion: 2,
  id: "s",
  name: "S",
  root: {
    id: "root",
    type: "container",
    layout: { kind: "stack", direction: "column" },
    children: [
      { node: { id: "eps", type: "widget", kind: "gauge", props: { label: "EPS" }, bind: { value: { signal: "eps.load" } } } },
      { node: { id: "shields", type: "widget", kind: "gauge", props: { label: "SHIELDS", value: 80 }, bind: { value: { signal: "shields" } } } },
      {
        node: {
          id: "go",
          type: "widget",
          kind: "button",
          props: { label: "GO" },
          actions: [{ do: "setState", state: "red-alert" }, { do: "setSignal", signal: "shields", value: 1 }, { do: "navigate", screen: "conn" }],
        },
      },
    ],
  },
});

const node = (result: typeof screen, id: string) => findNode(result.root, id)?.node;

describe("adaptScreen", () => {
  it("changes nothing in a show that has everything", () => {
    const same = show({ signals: from.signals, states: [{ id: "red-alert", label: "Red", effect: "alert" }] });
    expect(adaptScreen(screen, from, same)).toEqual(screen);
  });

  it("lets values move on their own where the show has no such signal", () => {
    const plain = show({ states: [{ id: "normal", label: "Normal", effect: "none" }, { id: "red-alert", label: "Red", effect: "alert" }] });
    const adapted = adaptScreen(screen, from, plain);
    expect(node(adapted, "eps")).toMatchObject({
      bind: { value: { ambient: { kind: "walk", min: 40, max: 60, volatility: 0.2 }, seed: "eps.load", byState: { "red-alert": { max: 99 } } } },
    });
    expect(node(adapted, "shields")).not.toHaveProperty("bind");
  });

  it("drops actions the show cannot run and keeps the way to other screens", () => {
    const calm = show({ states: [{ id: "normal", label: "Normal", effect: "none" }] });
    expect(node(adaptScreen(screen, from, calm), "go")).toMatchObject({ actions: [{ do: "navigate", screen: "conn" }] });
  });
});
