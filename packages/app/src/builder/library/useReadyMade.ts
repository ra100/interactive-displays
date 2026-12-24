import { type Screen, ScreenSchema } from "@interactive-displays/core";
import { useEffect, useState } from "react";
import { api } from "../../tools/api.ts";

const ScreensSchema = ScreenSchema.array();

// The finished screens that come with the server, fitted to the active show. Empty until they arrive, or when the
// server cannot send them, so the choice simply does not show.
export const useReadyMade = (): readonly Screen[] => {
  const [screens, setScreens] = useState<readonly Screen[]>([]);
  useEffect(() => {
    let current = true;
    void api<{ screens: unknown }>("GET", "/api/ready-made").then((result) => {
      const parsed = result.ok ? ScreensSchema.safeParse(result.data.screens) : undefined;
      if (current && parsed?.success) setScreens(parsed.data);
    });
    return () => {
      current = false;
    };
  }, []);
  return screens;
};
