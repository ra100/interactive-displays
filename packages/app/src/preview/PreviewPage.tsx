import { type DisplaySnapshot, PREVIEW_KEY } from "@interactive-displays/core";
import { useEffect, useMemo, useState } from "react";
import { StatusMessage } from "../display/StatusMessage.tsx";
import { createSignalStore } from "../runtime/live.ts";
import { ScreenView } from "../runtime/ScreenView.tsx";

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

// Fonts start loading once something is laid out in them, so look after the first frame.
const settled = async (): Promise<void> => {
  await nextFrame();
  await nextFrame();
  await document.fonts?.ready;
  await Promise.all([...document.images].map((image) => image.decode?.().catch(() => undefined)));
  await nextFrame();
};

// What the server photographs for AI: one screen, exactly as a display would draw it, with time standing still.
// The server puts the snapshot on the page before it loads; nothing is fetched and no display connects.
export const PreviewPage = () => {
  const [snapshot] = useState(() => (globalThis as { [PREVIEW_KEY]?: DisplaySnapshot })[PREVIEW_KEY]);
  const [ready, setReady] = useState(false);
  const live = useMemo(() => ({ signals: snapshot?.show.signals ?? [], store: createSignalStore(snapshot?.signals) }), [snapshot]);

  useEffect(() => {
    let active = true;
    void settled().then(() => {
      if (active) setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!snapshot?.screen) return <StatusMessage title="NO PREVIEW" detail="The server opens this page to draw a screen" />;
  const { show, state, screen, display } = snapshot;
  return (
    <div data-preview-ready={ready || undefined}>
      <ScreenView
        screen={screen}
        themeId={show.theme.id}
        variant={show.theme.variant}
        state={state}
        effect={show.states.find((each) => each.id === state)?.effect ?? "none"}
        states={show.states}
        live={live}
        scale={display.scale}
        panel={display.panel}
        still
      />
    </div>
  );
};
