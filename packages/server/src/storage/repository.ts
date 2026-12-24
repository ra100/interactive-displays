import { randomBytes } from "node:crypto";
import { cp, mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import {
  type ActivityEntry,
  ActivitySchema,
  type AssetInfo,
  type ContentOverlay,
  ContentOverlaySchema,
  AssetNameSchema,
  assetContentType,
  assetKind,
  catalog,
  type DecorCatalog,
  IdSchema,
  type RevisionInfo,
  type Screen,
  type Show,
  ShowSchema,
  type ShowSummary,
  SignalIdSchema,
  validateScreen,
} from "@interactive-displays/core";
import type { FastifyBaseLogger } from "fastify";
import { z } from "zod";
import { exists, readJson, writeFileAtomic, writeJsonAtomic } from "./files.ts";

type Log = Pick<FastifyBaseLogger, "info" | "warn" | "error">;

/*
 * data/
 *   settings.json                                { schemaVersion, activeShow }
 *   shows/<showId>/show.json                     theme, states, displays, settings
 *   shows/<showId>/runtime.json                  current state, displays seen, manual signal values
 *   shows/<showId>/activity.json                 what changed, when and from where; the last 500
 *   shows/<showId>/screens/<screenId>.json       the draft
 *   shows/<showId>/screens/.history/<screenId>/<revision>.json
 *   shows/<showId>/screens/.trash/<screenId>-<time>.json
 *   shows/<showId>/published/<screenId>.json     what displays show
 *   shows/<showId>/assets/<name>                 images and video
 *   shows/<showId>/content/<packId>.json         recipes and blocks the show adds to a content pack
 *   shows/.trash/<showId>-<time>/                deleted shows
 *   shows/.new-<random>/                         a show being copied or imported; renamed when complete
 */
const SettingsSchema = z.object({
  schemaVersion: z.literal(1),
  activeShow: IdSchema,
});

export const RuntimeSchema = z.object({
  schemaVersion: z.literal(1),
  state: IdSchema.optional(),
  // displayId -> ISO time it last said hello
  seen: z.record(IdSchema, z.string()).default({}),
  // Values of shared manual signals, so a shield level set during a take survives a restart.
  signals: z.record(SignalIdSchema, z.number()).default({}),
  // The last cue run, so GO carries on from there after a restart.
  cue: IdSchema.optional(),
});

export type Runtime = z.infer<typeof RuntimeSchema>;

export const HISTORY_LIMIT = 50;

// Entries the change log keeps.
export const ACTIVITY_LIMIT = 500;

export interface LoadedShow {
  show: Show;
  // The show's additions to content packs, by pack id.
  content: Map<string, ContentOverlay>;
  // The change log, oldest first.
  activity: ActivityEntry[];
  // Drafts, which the editor changes.
  screens: Map<string, Screen>;
  // Published copies, which displays show.
  published: Map<string, Screen>;
  runtime: Runtime;
}

const showsDir = (dataDir: string) => path.join(dataDir, "shows");
export const showDir = (dataDir: string, showId: string) => path.join(dataDir, "shows", showId);
const screensDir = (dataDir: string, showId: string) => path.join(showDir(dataDir, showId), "screens");
const publishedDir = (dataDir: string, showId: string) => path.join(showDir(dataDir, showId), "published");
const historyDir = (dataDir: string, showId: string, screenId: string) =>
  path.join(screensDir(dataDir, showId), ".history", screenId);
const trashDir = (dataDir: string, showId: string) => path.join(screensDir(dataDir, showId), ".trash");
export const assetsDir = (dataDir: string, showId: string) => path.join(showDir(dataDir, showId), "assets");

// A fresh data directory gets the demo show. Existing files are never overwritten.
export const ensureSeeded = async (dataDir: string, seedDir: string, log: Log): Promise<boolean> => {
  if (await exists(path.join(dataDir, "settings.json"))) return false;
  await cp(seedDir, dataDir, { recursive: true, force: false, errorOnExist: false });
  log.info({ dataDir }, "Seeded data directory with the demo show");
  return true;
};

// Reads and validates one screen document (upgrading older versions); undefined, with a warning, if unusable.
const readScreen = async (file: string, decor: DecorCatalog, log: Log): Promise<Screen | undefined> => {
  let result: ReturnType<typeof validateScreen>;
  try {
    result = validateScreen(await readJson(file), catalog, decor);
  } catch (error) {
    log.warn({ file, err: error }, "Skipping screen that is not valid JSON");
    return undefined;
  }
  if (!result.ok) {
    log.warn({ file, issues: result.issues }, "Skipping invalid screen");
    return undefined;
  }
  return result.value;
};

export const loadScreens = async (dir: string, decor: DecorCatalog, log: Log): Promise<Map<string, Screen>> => {
  const screens = new Map<string, Screen>();
  const files = (await exists(dir)) ? await readdir(dir) : [];

  for (const file of files.filter((name) => name.endsWith(".json")).sort()) {
    const screen = await readScreen(path.join(dir, file), decor, log);
    if (!screen) continue;
    if (`${screen.id}.json` !== file) {
      log.warn({ file, id: screen.id }, "Skipping screen whose id does not match its file name");
      continue;
    }
    screens.set(screen.id, screen);
  }
  return screens;
};

export const readRevision = async (
  dataDir: string,
  showId: string,
  screenId: string,
  revision: number,
  decor: DecorCatalog,
  log: Log,
): Promise<Screen | undefined> => {
  const file = path.join(historyDir(dataDir, showId, screenId), `${revision}.json`);
  return (await exists(file)) ? readScreen(file, decor, log) : undefined;
};

// The copy displays show. When it is missing but the draft says which revision is published (a screen saved
// before drafts existed, or a crash between two writes), it is rebuilt from the draft or the history.
const loadPublished = async (
  dataDir: string,
  showId: string,
  drafts: Map<string, Screen>,
  decor: DecorCatalog,
  log: Log,
): Promise<Map<string, Screen>> => {
  const published = new Map<string, Screen>();
  for (const [id, draft] of drafts) {
    const file = path.join(publishedDir(dataDir, showId), `${id}.json`);
    const saved = (await exists(file)) ? await readScreen(file, decor, log) : undefined;
    if (saved?.id === id) {
      published.set(id, saved);
      continue;
    }
    if (draft.published === undefined) continue;

    const rebuilt =
      draft.revision === draft.published
        ? draft
        : await readRevision(dataDir, showId, id, draft.published, decor, log);
    if (!rebuilt) {
      log.warn({ screen: id, revision: draft.published }, "Published revision is gone; the screen is off air");
      delete draft.published;
      continue;
    }
    const copy = { ...rebuilt, published: draft.published };
    await writeJsonAtomic(file, copy);
    published.set(id, copy);
  }
  return published;
};

const loadRuntime = async (file: string, log: Log): Promise<Runtime> => {
  if (!(await exists(file))) return { schemaVersion: 1, seen: {}, signals: {} };
  try {
    return RuntimeSchema.parse(await readJson(file));
  } catch (error) {
    log.warn({ file, err: error }, "Ignoring unreadable runtime state");
    return { schemaVersion: 1, seen: {}, signals: {} };
  }
};

const loadActivity = async (file: string, log: Log): Promise<ActivityEntry[]> => {
  if (!(await exists(file))) return [];
  try {
    return ActivitySchema.parse(await readJson(file)).entries.slice(-ACTIVITY_LIMIT);
  } catch (error) {
    log.warn({ file, err: error }, "Starting a new change log; the old one cannot be read");
    return [];
  }
};

export const saveActivity = (dataDir: string, showId: string, entries: readonly ActivityEntry[]): Promise<void> =>
  writeJsonAtomic(path.join(showDir(dataDir, showId), "activity.json"), { schemaVersion: 1, entries });

// Reads a whole show. Returns null, with the reason logged, when its show.json is missing or not usable.
export const loadShow = async (dataDir: string, showId: string, decor: DecorCatalog, log: Log): Promise<LoadedShow | null> => {
  try {
    const dir = showDir(dataDir, showId);
    const show = ShowSchema.parse(await readJson(path.join(dir, "show.json")));
    if (show.id !== showId) throw new Error(`show.json id "${show.id}" does not match its folder "${showId}"`);

    const screens = await loadScreens(screensDir(dataDir, showId), decor, log);
    const published = await loadPublished(dataDir, showId, screens, decor, log);
    const runtime = await loadRuntime(path.join(dir, "runtime.json"), log);
    const content = await loadContent(dataDir, showId, log);
    const activity = await loadActivity(path.join(dir, "activity.json"), log);
    return { show, screens, published, runtime, content, activity };
  } catch (error) {
    log.error({ err: error, show: showId }, "Could not load the show");
    return null;
  }
};

// Returns null, with the reason logged, when there is no usable active show; displays then show an error.
export const loadActiveShow = async (dataDir: string, decor: DecorCatalog, log: Log): Promise<LoadedShow | null> => {
  try {
    const settings = SettingsSchema.parse(await readJson(path.join(dataDir, "settings.json")));
    const loaded = await loadShow(dataDir, settings.activeShow, decor, log);
    if (loaded) log.info({ show: loaded.show.id, screens: [...loaded.screens.keys()] }, "Loaded active show");
    return loaded;
  } catch (error) {
    log.error({ err: error, dataDir }, "Could not load the active show");
    return null;
  }
};

// Which show the server opens when it starts.
export const saveActiveShow = (dataDir: string, showId: string): Promise<void> =>
  writeJsonAtomic(path.join(dataDir, "settings.json"), { schemaVersion: 1, activeShow: showId } satisfies z.infer<typeof SettingsSchema>);

// Ids of every show folder, usable or not, so a new show never lands on top of a broken one.
export const showIds = async (dataDir: string): Promise<string[]> => {
  if (!(await exists(showsDir(dataDir)))) return [];
  const entries = await readdir(showsDir(dataDir), { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory() && IdSchema.safeParse(entry.name).success).map((entry) => entry.name);
};

// Every show with a usable show.json, by name.
export const listShows = async (dataDir: string, activeId: string | undefined, log: Log): Promise<ShowSummary[]> => {
  const shows: ShowSummary[] = [];
  for (const id of await showIds(dataDir)) {
    const file = path.join(showDir(dataDir, id), "show.json");
    try {
      const { name } = ShowSchema.parse(await readJson(file));
      const screens = (await exists(screensDir(dataDir, id))) ? await readdir(screensDir(dataDir, id)) : [];
      shows.push({
        id,
        name,
        screens: screens.filter((each) => each.endsWith(".json")).length,
        modified: (await stat(file)).mtime.toISOString(),
        active: id === activeId,
      });
    } catch (error) {
      log.warn({ file, err: error }, "Leaving out a show that cannot be read");
    }
  }
  return shows.sort((a, b) => a.name.localeCompare(b.name));
};

// Builds a show in a hidden folder and moves it into place when it is complete, so a crash or a bad import never
// leaves half a show. `build` fills the folder and calls `place` with the show document, whose id names the folder;
// without that call nothing is kept.
export const addShow = async <T>(dataDir: string, build: (dir: string, place: (show: Show) => Promise<void>) => Promise<T>): Promise<T> => {
  const dir = path.join(showsDir(dataDir), `.new-${randomBytes(6).toString("hex")}`);
  try {
    await mkdir(dir, { recursive: true });
    return await build(dir, async (show) => {
      await writeJsonAtomic(path.join(dir, "show.json"), show);
      await rename(dir, showDir(dataDir, show.id));
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

// Everything a show is, without its runtime state, change log and trash.
export const copyShowFiles = async (dataDir: string, showId: string, dir: string): Promise<void> => {
  const from = showDir(dataDir, showId);
  await cp(from, dir, {
    recursive: true,
    filter: (source) => !["runtime.json", "activity.json", path.join("screens", ".trash")].includes(path.relative(from, source)) && !source.endsWith(".tmp"),
  });
};

// Deleting a show moves its folder to the trash, so nothing is lost.
export const trashShow = async (dataDir: string, showId: string): Promise<void> => {
  const trash = path.join(showsDir(dataDir), ".trash");
  await mkdir(trash, { recursive: true });
  await rename(showDir(dataDir, showId), path.join(trash, `${showId}-${new Date().toISOString().replace(/[:.]/g, "-")}`));
};

export const saveShow = (dataDir: string, show: Show): Promise<void> =>
  writeJsonAtomic(path.join(showDir(dataDir, show.id), "show.json"), show);

export const saveRuntime = (dataDir: string, showId: string, runtime: Runtime): Promise<void> =>
  writeJsonAtomic(path.join(showDir(dataDir, showId), "runtime.json"), runtime);

// Saves the new revision and archives the one it replaces, keeping the last HISTORY_LIMIT revisions.
export const saveScreen = async (dataDir: string, showId: string, screen: Screen, replaced?: Screen) => {
  if (replaced && replaced.revision !== screen.revision) {
    const dir = historyDir(dataDir, showId, replaced.id);
    await writeJsonAtomic(path.join(dir, `${replaced.revision}.json`), replaced);
    const revisions = (await readdir(dir))
      .filter((name) => name.endsWith(".json"))
      .map((name) => Number.parseInt(name, 10))
      .filter(Number.isFinite)
      .sort((a, b) => b - a);
    for (const old of revisions.slice(HISTORY_LIMIT)) await rm(path.join(dir, `${old}.json`), { force: true });
  }
  await writeJsonAtomic(path.join(screensDir(dataDir, showId), `${screen.id}.json`), screen);
};

export const savePublished = (dataDir: string, showId: string, screen: Screen): Promise<void> =>
  writeJsonAtomic(path.join(publishedDir(dataDir, showId), `${screen.id}.json`), screen);

// Deleting moves the draft to the trash and takes the screen off air; its history stays, so nothing is lost.
export const trashScreen = async (dataDir: string, showId: string, screenId: string): Promise<void> => {
  const draft = path.join(screensDir(dataDir, showId), `${screenId}.json`);
  if (await exists(draft)) {
    await mkdir(trashDir(dataDir, showId), { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    await rename(draft, path.join(trashDir(dataDir, showId), `${screenId}-${stamp}.json`));
  }
  await rm(path.join(publishedDir(dataDir, showId), `${screenId}.json`), { force: true });
};

// Newest first.
// The current revision and the archived ones, newest first. A revision was saved when the one before it was
// archived, so that file's time is its time; the oldest one's time is unknown.
export const listRevisions = async (
  dataDir: string,
  showId: string,
  screenId: string,
  current: number,
): Promise<RevisionInfo[]> => {
  const dir = historyDir(dataDir, showId, screenId);
  const archived = (await exists(dir))
    ? (await readdir(dir)).filter((name) => /^\d+\.json$/.test(name)).map((name) => Number.parseInt(name, 10))
    : [];
  const archivedAt = new Map(
    await Promise.all(
      archived.map(async (revision) => [revision, (await stat(path.join(dir, `${revision}.json`))).mtime.toISOString()] as const),
    ),
  );
  return [...new Set([current, ...archived])]
    .sort((a, b) => b - a)
    .map((revision) => ({ revision, savedAt: archivedAt.get(revision - 1) ?? null }));
};

// Sorted by name. Files with names the server would not accept are ignored.
export const listAssets = async (dataDir: string, showId: string): Promise<AssetInfo[]> => {
  const dir = assetsDir(dataDir, showId);
  if (!(await exists(dir))) return [];
  const names = (await readdir(dir)).filter((name) => AssetNameSchema.safeParse(name).success).sort();
  const assets: AssetInfo[] = [];
  for (const name of names) {
    const info = await stat(path.join(dir, name));
    const type = assetContentType(name);
    const kind = assetKind(name);
    if (!info.isFile() || !type || !kind) continue;
    assets.push({ name, kind, type, size: info.size, modified: info.mtime.toISOString() });
  }
  return assets;
};

// The caller validates `name` with AssetNameSchema, which keeps it inside the assets folder.
export const saveAsset = (dataDir: string, showId: string, name: string, data: Buffer): Promise<void> =>
  writeFileAtomic(path.join(assetsDir(dataDir, showId), name), data);

export const deleteAsset = async (dataDir: string, showId: string, name: string): Promise<boolean> => {
  const file = path.join(assetsDir(dataDir, showId), name);
  if (!(await exists(file))) return false;
  await rm(file);
  return true;
};

const contentDir = (dataDir: string, showId: string) => path.join(showDir(dataDir, showId), "content");

// The show's additions to content packs, by pack id. An unreadable file is skipped (and logged), not fatal.
export const loadContent = async (dataDir: string, showId: string, log: Log): Promise<Map<string, ContentOverlay>> => {
  const dir = contentDir(dataDir, showId);
  const overlays = new Map<string, ContentOverlay>();
  if (!(await exists(dir))) return overlays;
  for (const file of (await readdir(dir)).filter((name) => name.endsWith(".json")).sort()) {
    const packId = file.slice(0, -".json".length);
    try {
      overlays.set(IdSchema.parse(packId), ContentOverlaySchema.parse(await readJson(path.join(dir, file))));
    } catch (error) {
      log.warn({ file, err: error }, "Ignoring unreadable content file");
    }
  }
  return overlays;
};

export const saveContent = (dataDir: string, showId: string, packId: string, overlay: ContentOverlay): Promise<void> =>
  writeJsonAtomic(path.join(contentDir(dataDir, showId), `${packId}.json`), overlay);
