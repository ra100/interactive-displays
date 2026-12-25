import { ScreenSchema } from "@interactive-displays/core";
import { expect, it } from "vitest";
import { mediaOf } from "./offline.ts";

it("finds the files a screen shows in any state, once each", () => {
  const screen = ScreenSchema.parse({
    schemaVersion: 2,
    id: "viewscreen",
    name: "Viewscreen",
    root: {
      id: "root",
      type: "container",
      layout: { kind: "stack", direction: "column" },
      children: [
        { node: { id: "a", type: "widget", kind: "video", props: { asset: "stars.webm" }, when: [{ state: "red-alert", props: { asset: "battle.webm" } }] } },
        { node: { id: "b", type: "widget", kind: "image", props: { asset: "stars.webm" } } },
        { node: { id: "c", type: "widget", kind: "title", props: { text: "VIEW" } } },
      ],
    },
  });
  expect(mediaOf(screen)).toEqual(["/media/stars.webm", "/media/battle.webm"]);
});
