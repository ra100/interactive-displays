import { AssetNameSchema, assetUrl, type Screen, walkNodes } from "@interactive-displays/core";

// The files a screen shows in any show state: an alert may bring its own picture.
export const mediaOf = (screen: Screen): string[] => {
  const urls = new Set<string>();
  walkNodes(screen.root, (node) => {
    if (node.type !== "widget") return;
    for (const props of [node.props, ...(node.when ?? []).map((override) => override.props)]) {
      const asset = AssetNameSchema.safeParse(props?.["asset"]);
      if (asset.success) urls.add(assetUrl(asset.data));
    }
  });
  return [...urls];
};

// Missing over plain http on a network address, and in development, where nothing is built.
const available = (): boolean => import.meta.env.PROD && "serviceWorker" in navigator;

// Saves the app on this display, so it can start without the server.
export const saveApp = async (): Promise<void> => {
  if (!available()) return;
  try {
    await navigator.serviceWorker.register("/sw.js");
    // Asks the browser not to clear it when the disk fills up.
    await navigator.storage?.persist?.();
  } catch (error) {
    console.warn("This display cannot start without the server", error);
  }
};

export const saveMedia = async (urls: string[]): Promise<void> => {
  if (!available() || urls.length === 0) return;
  (await navigator.serviceWorker.ready).active?.postMessage(urls);
};
