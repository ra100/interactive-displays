import path from "node:path";
import { adaptScreen, type DecorCatalog, type Screen, ShowSchema, walkNodes } from "@interactive-displays/core";
import type { FastifyBaseLogger } from "fastify";
import type { CommandResult, ShowService } from "./showService.ts";
import { readJson } from "./storage/files.ts";
import { loadScreens, showDir } from "./storage/repository.ts";

const DEMO_SHOW = "demo";

// Whether a screen shows a picture or a video: those are files of the demo show, which other shows do not have.
const needsFiles = (screen: Screen): boolean => {
  let found = false;
  walkNodes(screen.root, (node) => {
    if (node.type === "widget" && "asset" in node.props) found = true;
  });
  return found;
};

// The demo show's screens, offered to every show as ready-made ones. Read from the seed that ships with the server,
// so a show made before a screen existed can still have it, and edits to the demo show do not change them.
export const createReadyMade = ({
  service,
  seedDir,
  decor,
  log,
}: {
  service: ShowService;
  seedDir: string;
  decor: DecorCatalog;
  log: Pick<FastifyBaseLogger, "info" | "warn" | "error">;
}) => {
  const read = async () => {
    const dir = showDir(seedDir, DEMO_SHOW);
    const show = ShowSchema.parse(await readJson(path.join(dir, "show.json")));
    const screens = await loadScreens(path.join(dir, "screens"), decor, log);
    return { show, screens: [...screens.values()].filter((screen) => !needsFiles(screen)) };
  };
  // Read once, when someone first asks; a failed read is tried again next time.
  let reading: ReturnType<typeof read> | undefined;
  const seed = () =>
    (reading ??= read().catch((error: unknown) => {
      reading = undefined;
      throw error;
    }));

  // As drafts that suit the active show: nothing points at a signal, state or cue it lacks.
  const list = async (): Promise<Screen[]> => {
    const { show, screens } = await seed();
    const active = service.loaded()?.show;
    return screens.map(({ published: _published, ...screen }) => ({ ...(active ? adaptScreen(screen, show, active) : screen), revision: 0 }));
  };

  const add = async (id: string, as: { id?: string | undefined; name?: string | undefined } = {}): Promise<CommandResult<Screen>> => {
    const screen = (await list()).find((each) => each.id === id);
    if (!screen) return { ok: false, status: 404, message: `There is no ready-made screen "${id}"` };
    return service.createScreen({ ...screen, id: as.id ?? id, name: as.name ?? screen.name });
  };

  return { list, add };
};

export type ReadyMade = ReturnType<typeof createReadyMade>;
