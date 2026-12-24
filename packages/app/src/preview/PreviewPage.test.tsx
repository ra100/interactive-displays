import { type DisplaySnapshot, PREVIEW_KEY, PROTOCOL_VERSION, ShowSchema } from "@interactive-displays/core";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { sampleOverview, sampleScreen } from "../testing/fixtures.ts";
import { PreviewPage } from "./PreviewPage.tsx";

afterEach(() => {
  Reflect.deleteProperty(globalThis, PREVIEW_KEY);
});

describe("PreviewPage", () => {
  it("draws the snapshot the server left, still, and says when it is ready", async () => {
    const show = ShowSchema.parse(sampleOverview().show);
    const snapshot: DisplaySnapshot = {
      protocol: PROTOCOL_VERSION,
      show: { id: show.id, name: show.name, theme: show.theme, states: show.states, signals: show.signals, sounds: false },
      state: "red-alert",
      signals: {},
      display: { id: "", scale: 0.5, panel: show.panel },
      screen: sampleScreen("bridge", "Bridge"),
      preview: false,
      navigated: false,
    };
    Reflect.set(globalThis, PREVIEW_KEY, snapshot);
    const { container } = render(<PreviewPage />);
    expect(container.querySelector(".screen")).toHaveAttribute("data-still");
    expect(container.querySelector(".screen")).toHaveAttribute("data-effect", "alert");
    await waitFor(() => expect(container.querySelector("[data-preview-ready]")).not.toBeNull());
  });

  it("says what it is for when someone opens it", () => {
    render(<PreviewPage />);
    expect(screen.getByText("NO PREVIEW")).toBeInTheDocument();
  });
});
