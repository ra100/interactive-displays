import {
  type Action,
  type ActionTarget,
  actionTarget,
  applyOps,
  catalog,
  type DecorCatalog,
  type DisplayDef,
  type CountdownCommand,
  findSignal,
  isCountdown,
  findState,
  isSettable,
  lintScreen,
  type LintIssue,
  type Op,
  OpListSchema,
  type Panel,
  PanelSchema,
  type Press,
  resolveScreenId,
  type Screen,
  type Show,
  ShowSchema,
  type ShowSummary,
  type ShowSettings,
  type SignalDef,
  SignalListSchema,
  type SignalValues,
  slugify,
  uniqueId,
  validateScreen,
  type ValidationIssue,
  type AssetInfo,
  type RevisionInfo,
  type VideoCommand,
  UiScaleSchema,
  type Cue,
  CueListSchema,
  nextCue,
  isRemoteAction,
  type WidgetNode,
} from "@interactive-displays/core";
import { themeManifests } from "@interactive-displays/themes/manifest";
import type { FastifyBaseLogger } from "fastify";
import {
  addShow,
  copyShowFiles,
  deleteAsset,
  listAssets,
  listRevisions,
  listShows,
  type LoadedShow,
  loadShow,
  readRevision,
  saveActiveShow,
  saveAsset,
  savePublished,
  saveRuntime,
  saveScreen,
  saveShow,
  showDir,
  showIds,
  trashScreen,
  trashShow,
} from "./storage/repository.ts";
import type { Readable } from "node:stream";
import path from "node:path";
import { archiveShow, extractShow } from "./storage/archive.ts";
import { readJson } from "./storage/files.ts";
import { pressTarget, videoIds } from "./press.ts";
import { createSignals } from "./signals.ts";

type Log = Pick<FastifyBaseLogger, "info" | "warn" | "error">;

export type ShowEvent =
  // The draft of a screen was created or changed.
  | { type: "screen"; screenId: string }
  // What displays show for a screen changed.
  | { type: "published"; screenId: string }
  | { type: "deleted"; screenId: string }
  | { type: "state"; state: string }
  // A display's name or assignment changed, or it was forgotten.
  | { type: "display"; displayId: string }
  | { type: "preview"; displayId: string }
  | { type: "identify"; displayId: string; label: string }
  | { type: "reload"; displayId: string }
  // Show-wide definitions every display renders with changed: settings, theme or signal definitions.
  | { type: "show" }
  // Another show took over; everything about the old one is gone.
  | { type: "switched"; showId: string }
  // A cue ran, or the running order went back to the top.
  // `timed` when it ran by itself, after the cue before it or at the end of a countdown.
  | { type: "cue"; cueId: string | null; timed?: true }
  // A countdown was started, held or reset.
  | { type: "countdown"; signalId: string }
  // Shared signal values changed; only the changed ones.
  | { type: "signals"; values: SignalValues }
  | { type: "video"; displayId: string; target: string; command: VideoCommand }
  // A control elsewhere (or a delayed action) plays a theme sound on this display.
  | { type: "sound"; displayId: string; sound: string }
  // A control elsewhere used this display's control: it flashes and plays its own sounds and videos.
  | { type: "trigger"; displayId: string; nodeId: string };

export type Failure = {
  ok: false;
  status: 400 | 404 | 409 | 413 | 422 | 503;
  message: string;
  issues?: ValidationIssue[];
  revision?: number;
};

export type CommandResult<T> = { ok: true; value: T } | Failure;

export interface DisplayPatch {
  name?: string | null;
  screen?: string | null;
  // null goes back to the show's scale.
  scale?: number | null;
  // null goes back to the show's panel size.
  inches?: number | null;
}

const NO_SHOW: Failure = { ok: false, status: 503, message: "The server has no active show; check its log" };

const noScreen = (screenId: string): Failure => ({
  ok: false,
  status: 404,
  message: `Screen "${screenId}" does not exist`,
});

const noShow = (showId: string): Failure => ({ ok: false, status: 404, message: `There is no show "${showId}"` });

// How deep one control can set off another (a trigger of a trigger of a trigger), so two controls that trigger
// each other cannot loop forever.
const MAX_TRIGGER_DEPTH = 3;
// Delayed actions waiting to run at once; more are dropped, so a runaway script cannot pile up timers.
const MAX_SCHEDULED = 64;

// Runtime state that changes often (displays seen, a slider dragged) is written at most this often.
const RUNTIME_WRITE_DELAY_MS = 2000;

// Runs writes one at a time, so two edits based on the same revision can never both pass the
// revision check while the first is still saving.
const createWriteQueue = () => {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task, task);
    tail = run.catch(() => undefined);
    return run;
  };
};

// The command layer: the single write path. REST, Socket.io and (later) MCP are thin adapters over it,
// so every change is validated, persisted and broadcast the same way whoever makes it.
// Edits change drafts; displays show the published copy until someone publishes (or the show is in live edit).
export const createShowService = ({
  dataDir,
  decor,
  log,
  loaded: initial,
}: {
  dataDir: string;
  decor: DecorCatalog;
  log: Log;
  loaded: LoadedShow | null;
}) => {
  let loaded = initial;
  const listeners = new Set<(event: ShowEvent) => void>();
  const emit = (event: ShowEvent) => {
    for (const listener of listeners) listener(event);
  };

  const initialState = (show: LoadedShow) => {
    const saved = show.runtime.state;
    return saved && findState(show.show, saved) ? saved : (show.show.states[0]?.id ?? "normal");
  };

  const serialize = createWriteQueue();
  let state = loaded ? initialState(loaded) : "normal";
  let runtimeTimer: NodeJS.Timeout | undefined;
  // displayId -> screenId whose draft it previews. Kept in memory: a restart ends every preview.
  const previews = new Map<string, string>();
  // displayId -> screens a control on it navigated to, oldest first. In memory too: a restart sends displays home.
  const navigation = new Map<string, string[]>();
  let signals = createSignals(loaded?.runtime.signals ?? {});
  // Actions waiting for their `after`.
  const scheduled = new Set<NodeJS.Timeout>();
  let lastCue: string | null = loaded?.runtime.cue ?? null;
  // The next cue waiting to run by itself. In memory only: after a restart the operator's GO carries on.
  let following: { at: number; timer: NodeJS.Timeout } | undefined;

  const persistRuntime = async (current: LoadedShow) => {
    const { cue: _cue, ...rest } = current.runtime;
    current.runtime = { ...rest, state, signals: signals.saved(current.show, Date.now()), ...(lastCue ? { cue: lastCue } : {}) };
    await saveRuntime(dataDir, current.show.id, current.runtime);
  };

  const persistRuntimeSoon = (current: LoadedShow) => {
    if (runtimeTimer) return;
    runtimeTimer = setTimeout(() => {
      runtimeTimer = undefined;
      persistRuntime(current).catch((error: unknown) => log.warn({ err: error }, "Could not save runtime state"));
    }, RUNTIME_WRITE_DELAY_MS);
    runtimeTimer.unref();
  };

  const lint = (screen: Screen): LintIssue[] =>
    lintScreen(screen, { decor, ...(loaded ? { show: loaded.show, screens: new Set(loaded.screens.keys()) } : {}) });

  const navigatedTo = (displayId: string): string | undefined => navigation.get(displayId)?.at(-1);

  // The published screen a display shows when it is not previewing: where a control took it, or its own.
  const publishedScreenId = (current: LoadedShow, displayId: string): string | undefined =>
    navigatedTo(displayId) ?? resolveScreenId(current.show, displayId);

  // What a display shows: the draft it previews, or the published copy of where it navigated to or of its
  // assigned (or default) screen.
  const screenFor = (current: LoadedShow, displayId: string): { screen: Screen | null; preview: boolean } => {
    const previewId = previews.get(displayId);
    const draft = previewId ? current.screens.get(previewId) : undefined;
    if (draft) return { screen: draft, preview: true };
    const screenId = publishedScreenId(current, displayId);
    return { screen: (screenId && current.published.get(screenId)) || null, preview: false };
  };

  // Displays that show a screen's published copy (or would, once it is published); previews aside.
  const displaysShowing = (current: LoadedShow, screenId: string): string[] => {
    const ids = new Set([...current.show.displays.map((display) => display.id), ...Object.keys(current.runtime.seen)]);
    return [...ids].filter((id) => !previews.has(id) && publishedScreenId(current, id) === screenId);
  };

  // Sends a display home: forgets where its controls took it. True when it had gone anywhere.
  const clearNavigation = (displayId: string): boolean => navigation.delete(displayId);

  const navigate = (current: LoadedShow, displayId: string, screenId: string): boolean => {
    if (!current.published.has(screenId) || screenFor(current, displayId).screen?.id === screenId) return false;
    navigation.set(displayId, [...(navigation.get(displayId) ?? []), screenId]);
    emit({ type: "display", displayId });
    return true;
  };

  const back = (displayId: string): boolean => {
    const stack = navigation.get(displayId);
    if (!stack?.length) return false;
    const rest = stack.slice(0, -1);
    if (rest.length > 0) navigation.set(displayId, rest);
    else navigation.delete(displayId);
    emit({ type: "display", displayId });
    return true;
  };

  // Stops the next cue from running by itself. True when one was waiting.
  const cancelFollow = (): boolean => {
    if (!following) return false;
    clearTimeout(following.timer);
    following = undefined;
    return true;
  };

  const setState = async (stateId: string): Promise<CommandResult<string>> => {
    if (!loaded) return NO_SHOW;
    const next = findState(loaded.show, stateId);
    if (!next) return { ok: false, status: 404, message: `The show has no state "${stateId}"` };
    // Blackout is the panic button: a timed cue must not light the displays up again behind the operator's back.
    if (next.effect === "blackout") cancelFollow();
    state = stateId;
    // Broadcast first: the 100 ms budget is for displays, the disk can follow.
    emit({ type: "state", state });
    await persistRuntime(loaded);
    return { ok: true, value: state };
  };

  // A display's state change has gone out once setState broadcasts it, so a failed save is logged and the rest
  // of the press still runs.
  const stateFromDisplay = (stateId: string): Promise<CommandResult<string>> =>
    setState(stateId).catch((error: unknown) => {
      log.warn({ err: error }, "Could not save runtime state");
      return { ok: true, value: stateId };
    });

  const setSignal = (signalId: string, change: { value?: number; delta?: number }): CommandResult<number> => {
    if (!loaded) return NO_SHOW;
    const signal = findSignal(loaded.show, signalId);
    if (!signal) return { ok: false, status: 404, message: `The show has no signal "${signalId}"` };
    if (!isSettable(signal)) {
      return { ok: false, status: 409, message: `Signal "${signalId}" is not a shared manual signal, so it cannot be set` };
    }
    const next = signals.set(signal, change);
    if (next !== undefined) {
      emit({ type: "signals", values: { [signal.id]: next } });
      persistRuntimeSoon(loaded);
    }
    return { ok: true, value: next ?? signals.current(signal) };
  };

  const commandCountdown = (signalId: string, command: CountdownCommand): CommandResult<number> => {
    if (!loaded) return NO_SHOW;
    const signal = findSignal(loaded.show, signalId);
    if (!signal) return { ok: false, status: 404, message: `The show has no signal "${signalId}"` };
    if (!isCountdown(signal)) return { ok: false, status: 409, message: `Signal "${signalId}" is not a shared countdown` };
    const left = signals.command(signal, command, Date.now());
    emit({ type: "signals", values: { [signal.id]: left } });
    emit({ type: "countdown", signalId });
    persistRuntimeSoon(loaded);
    return { ok: true, value: left };
  };

  // A countdown reached zero: its cue runs, unless the crew has blacked the displays out in the meantime.
  const finishCountdown = async (current: LoadedShow, signal: SignalDef): Promise<void> => {
    const cueId = signal.source.kind === "countdown" ? signal.source.atZero : undefined;
    if (!cueId || current !== loaded || findState(current.show, state)?.effect === "blackout") return;
    const ran = await runCue(cueId, true);
    if (!ran.ok) log.warn({ signal: signal.id, cue: cueId }, ran.message);
  };

  const runCue = async (cueId: string, timed = false): Promise<CommandResult<{ cue: string; skipped: string[] }>> => {
    if (!loaded) return NO_SHOW;
    const current = loaded;
    const cue = current.show.cues.find((each) => each.id === cueId);
    if (!cue) return { ok: false, status: 404, message: `The show has no cue "${cueId}"` };
    const skipped: string[] = [];
    cancelFollow();

    const screens = Object.entries(cue.screens ?? {});
    if (screens.length > 0) {
      let displays = current.show.displays;
      for (const [displayId, screenId] of screens) {
        if (screenId && !current.screens.has(screenId)) {
          skipped.push(`screen "${screenId}" for ${displayId}`);
          continue;
        }
        const existing = displays.find((display) => display.id === displayId);
        const { screen: _screen, ...rest } = existing ?? { id: displayId };
        const next: DisplayDef = screenId ? { ...rest, screen: screenId } : rest;
        displays = existing ? displays.map((display) => (display.id === displayId ? next : display)) : [...displays, next];
        clearNavigation(displayId);
      }
      current.show = { ...current.show, displays };
      await saveShow(dataDir, current.show);
      for (const [displayId] of screens) emit({ type: "display", displayId });
    }
    for (const [signalId, value] of Object.entries(cue.signals ?? {})) {
      if (!setSignal(signalId, { value }).ok) skipped.push(`signal "${signalId}"`);
    }
    for (const [signalId, command] of Object.entries(cue.countdowns ?? {})) {
      if (!commandCountdown(signalId, command).ok) skipped.push(`countdown "${signalId}"`);
    }
    if (cue.state && !(await setState(cue.state)).ok) skipped.push(`state "${cue.state}"`);
    for (const { display, target, command } of cue.videos ?? []) {
      if (!videoIds(screenFor(current, display).screen).includes(target)) {
        skipped.push(`video "${target}" on ${display}`);
        continue;
      }
      emit({ type: "video", displayId: display, target, command });
    }

    lastCue = cue.id;
    await persistRuntime(current);
    if (cue.follow !== undefined && nextCue(current.show, cue.id)) followAfter(cue.follow);
    emit({ type: "cue", cueId: cue.id, ...(timed ? { timed } : {}) });
    return { ok: true, value: { cue: cue.id, skipped } };
  };

  // Runs the cue after the last one run once `seconds` have passed, whatever the running order is by then.
  const followAfter = (seconds: number): void => {
    const delay = seconds * 1000;
    const timer = setTimeout(() => {
      serialize(async () => {
        // Held, overtaken by a GO or reset while this waited its turn.
        if (!loaded || following?.timer !== timer) return;
        following = undefined;
        const next = nextCue(loaded.show, lastCue);
        if (next) await runCue(next.id, true);
        else emit({ type: "cue", cueId: lastCue });
      }).catch((error: unknown) => log.warn({ err: error }, "A timed cue failed"));
    }, delay);
    timer.unref();
    following = { at: Date.now() + delay, timer };
  };

  // Every display the show knows: named in the show or seen since.
  const knownDisplays = (current: LoadedShow): string[] => [
    ...new Set([...current.show.displays.map((display) => display.id), ...Object.keys(current.runtime.seen)]),
  ];

  // The displays an action runs on, for a control used on `displayId`.
  const targetsOf = (current: LoadedShow, displayId: string, target: ActionTarget): string[] => {
    if (target === "self") return [displayId];
    const known = knownDisplays(current);
    if (target === "all") return [...new Set([displayId, ...known])];
    if (target === "others") return known.filter((id) => id !== displayId);
    const named = target.displays ?? [];
    const screens = target.screens ?? [];
    const showing = known.filter((id) => {
      const shown = screenFor(current, id).screen?.id;
      return shown !== undefined && screens.includes(shown);
    });
    return [...new Set([...named, ...showing])];
  };

  const cancelScheduled = (): void => {
    for (const timer of scheduled) clearTimeout(timer);
    scheduled.clear();
  };

  // Runs one action of a control used on `displayId`, on every display it names. The display that was touched
  // has already played its own undelayed sounds and videos. `depth` counts triggers that led here.
  const runAction = async (current: LoadedShow, displayId: string, action: Action, value: number | undefined, depth: number): Promise<boolean> => {
    // The show changed while a press was still running; its actions mean nothing to the new one.
    if (current !== loaded) return false;
    const global = current.show.settings.displayGlobalActions;
    const targets = targetsOf(current, displayId, actionTarget(action));
    // Changing other displays is show-wide, like the show state.
    if (!global && targets.some((id) => id !== displayId)) return false;
    let ran = false;
    switch (action.do) {
      case "navigate":
        for (const id of targets) if (!previews.has(id) && navigate(current, id, action.screen)) ran = true;
        return ran;
      case "back":
        for (const id of targets) if (!previews.has(id) && back(id)) ran = true;
        return ran;
      case "setState":
        return global && (await stateFromDisplay(action.state)).ok;
      case "cue":
        return global && (await serialize(() => runCue(action.cue))).ok;
      case "countdown":
        return global && commandCountdown(action.signal, action.command).ok;
      case "setSignal": {
        if (!global) return false;
        // A fixed value or delta from the action, or else the control's own value.
        const fixed = action.value ?? (action.delta === undefined ? value : undefined);
        const change = action.delta === undefined ? (fixed === undefined ? undefined : { value: fixed }) : { delta: action.delta };
        return change !== undefined && setSignal(action.signal, change).ok;
      }
      case "sound":
        if (!isRemoteAction(action)) return false;
        for (const id of targets) emit({ type: "sound", displayId: id, sound: action.sound });
        return targets.length > 0;
      case "video":
        if (!isRemoteAction(action)) return false;
        for (const id of targets) {
          if (!videoIds(screenFor(current, id).screen).includes(action.target)) continue;
          emit({ type: "video", displayId: id, target: action.target, command: action.command });
          ran = true;
        }
        return ran;
      case "trigger":
        if (depth >= MAX_TRIGGER_DEPTH) return false;
        for (const id of targets) {
          const shown = screenFor(current, id).screen;
          const node = shown ? pressTarget(shown, action.target, state) : undefined;
          if (!node) continue;
          // The display flashes it and plays its sounds and videos; the server runs the rest.
          emit({ type: "trigger", displayId: id, nodeId: node.id });
          await runActions(current, id, node, {}, depth + 1);
          ran = true;
        }
        return ran;
    }
  };

  // Runs the actions of a control used on a display, in order; delayed ones are scheduled. Returns what ran or
  // was scheduled. While a control is `moving` only its shared values follow it.
  const runActions = async (
    current: LoadedShow,
    displayId: string,
    node: WidgetNode,
    input: { value?: number | undefined; moving?: boolean | undefined },
    depth: number,
  ): Promise<Action["do"][]> => {
    const ran: Action["do"][] = [];
    for (const action of node.actions ?? []) {
      if (input.moving && (action.do !== "setSignal" || action.after)) continue;
      if (action.after) {
        if (scheduled.size >= MAX_SCHEDULED) {
          log.warn({ displayId, nodeId: node.id }, "Too many delayed actions waiting; dropped one");
          continue;
        }
        const timer = setTimeout(() => {
          scheduled.delete(timer);
          runAction(current, displayId, action, input.value, depth).catch((error: unknown) =>
            log.warn({ err: error }, "A delayed action failed"),
          );
        }, action.after * 1000);
        timer.unref();
        scheduled.add(timer);
        ran.push(action.do);
        continue;
      }
      if (await runAction(current, displayId, action, input.value, depth)) ran.push(action.do);
    }
    return ran;
  };

  // Puts another show on every display: its own state, values and place in the running order come back, and
  // whatever was waiting to happen in the old one is dropped.
  const activate = async (showId: string): Promise<CommandResult<string>> => {
    if (loaded?.show.id === showId) return { ok: true, value: showId };
    if (!(await showIds(dataDir)).includes(showId)) return noShow(showId);
    const next = await loadShow(dataDir, showId, decor, log);
    if (!next) return { ok: false, status: 422, message: `Show "${showId}" cannot be opened; check the server log` };
    if (runtimeTimer) clearTimeout(runtimeTimer);
    runtimeTimer = undefined;
    if (loaded) await persistRuntime(loaded);
    await saveActiveShow(dataDir, showId);

    cancelScheduled();
    cancelFollow();
    previews.clear();
    navigation.clear();
    loaded = next;
    state = initialState(next);
    signals = createSignals(next.runtime.signals);
    lastCue = next.runtime.cue ?? null;
    log.info({ show: showId }, "Switched show");
    emit({ type: "switched", showId });
    return { ok: true, value: showId };
  };

  const summaryOf = async (showId: string): Promise<CommandResult<ShowSummary>> => {
    const summary = (await listShows(dataDir, loaded?.show.id, log)).find((show) => show.id === showId);
    return summary ? { ok: true, value: summary } : noShow(showId);
  };

  const publishDraft = async (current: LoadedShow, draft: Screen): Promise<Screen> => {
    const marked = { ...draft, published: draft.revision };
    current.screens.set(marked.id, marked);
    current.published.set(marked.id, marked);
    await savePublished(dataDir, current.show.id, marked);
    await saveScreen(dataDir, current.show.id, marked);
    emit({ type: "published", screenId: marked.id });
    return marked;
  };

  // Saves a new draft revision, publishing it straight away in live edit.
  const commitDraft = async (current: LoadedShow, next: Screen, replaced?: Screen): Promise<Screen> => {
    await saveScreen(dataDir, current.show.id, next, replaced);
    current.screens.set(next.id, next);
    const saved = current.show.settings.liveEdit ? await publishDraft(current, next) : next;
    emit({ type: "screen", screenId: next.id });
    return saved;
  };

  const applyChecked = async (
    current: LoadedShow,
    screenId: string,
    baseRevision: number,
    ops: Op[],
    respectLocks: boolean,
  ): Promise<CommandResult<Screen>> => {
    const screen = current.screens.get(screenId);
    if (!screen) return noScreen(screenId);
    if (baseRevision !== screen.revision) {
      return { ok: false, status: 409, message: "The screen changed; reload it", revision: screen.revision };
    }
    const result = applyOps(screen, ops, { catalog, decor, respectLocks });
    if (!result.ok) return { ok: false, status: 422, message: "The change was rejected", issues: result.issues };
    return { ok: true, value: await commitDraft(current, result.screen, screen) };
  };

  return {
    loaded: (): LoadedShow | null => loaded,
    state: (): string => state,
    lint,
    previews: (): ReadonlyMap<string, string> => previews,

    shows: (): Promise<ShowSummary[]> => listShows(dataDir, loaded?.show.id, log),

    activateShow: (showId: string): Promise<CommandResult<string>> => serialize(() => activate(showId)),

    // A new show beside the others, not on the displays yet. With `copyOf` it is a full copy of that show;
    // without, it starts from the running show's look, states, signals and displays but has no screens or cues.
    createShow: ({ name, copyOf }: { name: string; copyOf?: string | undefined }): Promise<CommandResult<ShowSummary>> =>
      serialize(async () => {
        const taken = new Set(await showIds(dataDir));
        if (copyOf !== undefined && !taken.has(copyOf)) return noShow(copyOf);
        const source = copyOf === undefined ? loaded?.show : (await loadShow(dataDir, copyOf, decor, log))?.show;
        if (!source) return copyOf === undefined ? NO_SHOW : { ok: false, status: 422, message: `Show "${copyOf}" cannot be read` };
        const id = uniqueId(slugify(name) || "show", taken);
        const { defaultScreen: _default, ...rest } = source;
        const show: Show =
          copyOf === undefined
            ? { ...rest, id, name, cues: [], displays: rest.displays.map(({ screen: _screen, ...display }) => display) }
            : { ...source, id, name };
        await addShow(dataDir, async (dir, place) => {
          if (copyOf !== undefined) await copyShowFiles(dataDir, copyOf, dir);
          await place(show);
        });
        return summaryOf(id);
      }),

    // The show as one .zip file, streamed.
    exportShow: (showId: string): Promise<CommandResult<Readable>> =>
      serialize(async () => {
        if (!(await showIds(dataDir)).includes(showId)) return noShow(showId);
        return { ok: true, value: await archiveShow(showDir(dataDir, showId)) };
      }),

    // Adds a show from a .zip made by exportShow. It never replaces a show or goes on the displays by itself, and
    // what AI may do is switched off again: that is for this server's crew to allow. `skipped` counts screens that
    // could not be read.
    importShow: (upload: Readable): Promise<CommandResult<{ show: ShowSummary; skipped: number }>> =>
      addShow(dataDir, async (dir, place) => {
        // Unpacking can take a while, so edits to the running show do not wait for it.
        const extracted = await extractShow(upload, dir);
        if (!extracted.ok) return extracted;
        const parsed = ShowSchema.safeParse(await readJson(path.join(dir, "show.json")).catch(() => undefined));
        if (!parsed.success) {
          return {
            ok: false,
            status: 422,
            message: "The show in this file is not valid",
            issues: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
          };
        }
        return serialize(async () => {
          const taken = new Set(await showIds(dataDir));
          const { id, name, settings } = parsed.data;
          const clash = taken.has(id);
          const show: Show = {
            ...parsed.data,
            id: clash ? uniqueId(id, taken) : id,
            name: clash ? `${name.slice(0, 109)} (imported)` : name,
            settings: { ...settings, aiPublish: false, aiLiveControl: false },
          };
          await place(show);
          const summary = await summaryOf(show.id);
          if (!summary.ok) return summary;
          const readable = await loadShow(dataDir, show.id, decor, log);
          return { ok: true, value: { show: summary.value, skipped: summary.value.screens - (readable?.screens.size ?? 0) } };
        });
      }),

    // Moves a show to the trash folder on the server. The one on the displays cannot be deleted.
    deleteShow: (showId: string): Promise<CommandResult<string>> =>
      serialize(async () => {
        if (loaded?.show.id === showId) return { ok: false, status: 409, message: "This show is running; switch to another one first" };
        if (!(await showIds(dataDir)).includes(showId)) return noShow(showId);
        await trashShow(dataDir, showId);
        return { ok: true, value: showId };
      }),

    subscribe: (listener: (event: ShowEvent) => void): (() => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    screenForDisplay: (displayId: string): { screen: Screen | null; preview: boolean } =>
      loaded ? screenFor(loaded, displayId) : { screen: null, preview: false },

    // The screen a control took this display to, if any.
    navigated: (displayId: string): string | null => navigatedTo(displayId) ?? null,

    displaysShowing: (screenId: string): string[] => (loaded ? displaysShowing(loaded, screenId) : []),

    createScreen: (input: unknown): Promise<CommandResult<Screen>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        const result = validateScreen(input, catalog, decor);
        if (!result.ok) return { ok: false, status: 422, message: "Screen is not valid", issues: result.issues };
        if (loaded.screens.has(result.value.id)) {
          return { ok: false, status: 409, message: `Screen "${result.value.id}" already exists` };
        }
        const { published: _ignored, ...fresh } = result.value;
        return { ok: true, value: await commitDraft(loaded, { ...fresh, revision: 0 }) };
      }),

    applyOps: (
      screenId: string,
      baseRevision: number,
      input: unknown,
      options: { respectLocks?: boolean } = {},
    ): Promise<CommandResult<Screen>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        const ops = OpListSchema.safeParse(input);
        if (!ops.success) {
          return {
            ok: false,
            status: 400,
            message: "Operations are not valid",
            issues: ops.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
          };
        }
        return applyChecked(loaded, screenId, baseRevision, ops.data, options.respectLocks ?? false);
      }),

    // Puts the current draft on air. `revision`, when given, must be the draft's revision, so nobody
    // publishes a version they have not seen.
    publish: (screenId: string, revision?: number): Promise<CommandResult<Screen>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        const draft = loaded.screens.get(screenId);
        if (!draft) return noScreen(screenId);
        if (revision !== undefined && revision !== draft.revision) {
          return { ok: false, status: 409, message: "The screen changed; review it before publishing", revision: draft.revision };
        }
        const published = await publishDraft(loaded, draft);
        emit({ type: "screen", screenId });
        return { ok: true, value: published };
      }),

    // Makes an earlier revision the new draft. History is never rewritten: the revert is a new revision.
    revert: (screenId: string, baseRevision: number, toRevision: number): Promise<CommandResult<Screen>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        const draft = loaded.screens.get(screenId);
        if (!draft) return noScreen(screenId);
        const published = loaded.published.get(screenId);
        const target =
          published?.revision === toRevision
            ? published
            : await readRevision(dataDir, loaded.show.id, screenId, toRevision, decor, log);
        if (!target) return { ok: false, status: 404, message: `Revision ${toRevision} is not in the history` };

        const ops: Op[] = [
          { op: "replace", id: draft.root.id, node: target.root },
          {
            op: "meta",
            name: target.name,
            section: target.section ?? null,
            tags: target.tags,
            profile: target.profile,
          },
        ];
        return applyChecked(loaded, screenId, baseRevision, ops, false);
      }),

    duplicateScreen: (screenId: string, copy: { id?: string; name?: string } = {}): Promise<CommandResult<Screen>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        const source = loaded.screens.get(screenId);
        if (!source) return noScreen(screenId);
        if (copy.id && loaded.screens.has(copy.id)) {
          return { ok: false, status: 409, message: `Screen "${copy.id}" already exists` };
        }
        const name = copy.name ?? `${source.name} copy`;
        const id = copy.id ?? uniqueId(slugify(name) || `${source.id}-copy`, new Set(loaded.screens.keys()));
        const { published: _ignored, ...draft } = structuredClone(source);
        return { ok: true, value: await commitDraft(loaded, { ...draft, id, name, revision: 0 }) };
      }),

    // A screen that is on air (assigned, or the default) is not deleted, so a display never goes blank by accident.
    deleteScreen: (screenId: string): Promise<CommandResult<string>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        if (!loaded.screens.has(screenId)) return noScreen(screenId);
        const assigned = loaded.show.displays.filter((display) => display.screen === screenId).map((display) => display.id);
        if (assigned.length > 0 || loaded.show.defaultScreen === screenId) {
          const where = assigned.length > 0 ? `displays ${assigned.join(", ")}` : "the default screen";
          return { ok: false, status: 409, message: `Screen "${screenId}" is in use by ${where}; reassign it first` };
        }
        await trashScreen(dataDir, loaded.show.id, screenId);
        loaded.screens.delete(screenId);
        loaded.published.delete(screenId);
        for (const [displayId, previewed] of previews) {
          if (previewed !== screenId) continue;
          previews.delete(displayId);
          emit({ type: "preview", displayId });
        }
        for (const [displayId, stack] of navigation) {
          if (!stack.includes(screenId)) continue;
          const rest = stack.filter((each) => each !== screenId);
          if (rest.length > 0) navigation.set(displayId, rest);
          else navigation.delete(displayId);
          emit({ type: "display", displayId });
        }
        emit({ type: "deleted", screenId });
        return { ok: true, value: screenId };
      }),

    revisions: async (screenId: string): Promise<CommandResult<RevisionInfo[]>> => {
      if (!loaded) return NO_SHOW;
      const draft = loaded.screens.get(screenId);
      if (!draft) return noScreen(screenId);
      return { ok: true, value: await listRevisions(dataDir, loaded.show.id, screenId, draft.revision) };
    },

    revision: async (screenId: string, revision: number): Promise<CommandResult<Screen>> => {
      if (!loaded) return NO_SHOW;
      const draft = loaded.screens.get(screenId);
      if (!draft) return noScreen(screenId);
      if (draft.revision === revision) return { ok: true, value: draft };
      const published = loaded.published.get(screenId);
      if (published?.revision === revision) return { ok: true, value: published };
      const old = await readRevision(dataDir, loaded.show.id, screenId, revision, decor, log);
      return old ? { ok: true, value: old } : { ok: false, status: 404, message: `Revision ${revision} is not in the history` };
    },

    setState,

    updateSettings: (patch: Partial<ShowSettings>): Promise<CommandResult<ShowSettings>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        loaded.show = { ...loaded.show, settings: { ...loaded.show.settings, ...patch } };
        await saveShow(dataDir, loaded.show);
        emit({ type: "show" });
        return { ok: true, value: loaded.show.settings };
      }),

    // Re-skins the whole show: every display redraws its screens in the theme, and the variant when the theme
    // has it. Screens keep their meaning; decor of another theme is drawn by a stand-in or hidden.
    setTheme: (input: { id: string; variant?: string | undefined }): Promise<CommandResult<Show["theme"]>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        const theme = themeManifests.get(input.id);
        if (!theme) return { ok: false, status: 422, message: `There is no theme "${input.id}"; try ${[...themeManifests.keys()].join(", ")}` };
        if (input.variant !== undefined && !Object.hasOwn(theme.variants, input.variant)) {
          const variants = Object.keys(theme.variants);
          return { ok: false, status: 422, message: `${theme.name} has no variant "${input.variant}"${variants.length ? `; try ${variants.join(", ")}` : ""}` };
        }
        const next: Show["theme"] = input.variant === undefined ? { id: theme.id } : { id: theme.id, variant: input.variant };
        loaded.show = { ...loaded.show, theme: next };
        await saveShow(dataDir, loaded.show);
        emit({ type: "show" });
        return { ok: true, value: next };
      }),

    // Plays another theme's sounds on every display, or the theme's own again with null.
    setSoundPack: (pack: string | null): Promise<CommandResult<string | null>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        if (pack !== null && !themeManifests.has(pack)) {
          return { ok: false, status: 422, message: `There is no sound pack "${pack}"; try ${[...themeManifests.keys()].join(", ")}` };
        }
        const { soundPack: _previous, ...show } = loaded.show;
        loaded.show = pack === null ? show : { ...show, soundPack: pack };
        await saveShow(dataDir, loaded.show);
        emit({ type: "show" });
        return { ok: true, value: pack };
      }),

    // How big every display draws its screen, unless the display has a scale of its own.
    setScale: (scale: number): Promise<CommandResult<number>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        const parsed = UiScaleSchema.safeParse(scale);
        if (!parsed.success) return { ok: false, status: 422, message: "Scale must be between 0.25 and 2" };
        loaded.show = { ...loaded.show, scale: parsed.data };
        await saveShow(dataDir, loaded.show);
        emit({ type: "show" });
        return { ok: true, value: parsed.data };
      }),

    // The physical panels: their diagonal (a display can have its own) and how tall buttons are on them.
    setPanel: (patch: unknown): Promise<CommandResult<Panel>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        // Keys left out (or undefined) keep their current value.
        const given = typeof patch === "object" && patch !== null ? Object.entries(patch).filter(([, value]) => value !== undefined) : [];
        const parsed = PanelSchema.safeParse({ ...loaded.show.panel, ...Object.fromEntries(given) });
        if (!parsed.success) {
          return { ok: false, status: 422, message: "Panels are 5–200 inches and buttons 0.8–4 cm tall" };
        }
        loaded.show = { ...loaded.show, panel: parsed.data };
        await saveShow(dataDir, loaded.show);
        emit({ type: "show" });
        return { ok: true, value: parsed.data };
      }),

    // Replaces the running order. Every cue must name states, signals, displays' screens that exist.
    defineCues: (input: unknown): Promise<CommandResult<Cue[]>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        const parsed = CueListSchema.safeParse(input);
        if (!parsed.success) {
          return {
            ok: false,
            status: 422,
            message: "Cues are not valid",
            issues: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
          };
        }
        const show = loaded.show;
        const issues = parsed.data.flatMap((cue, index): ValidationIssue[] => [
          ...(cue.state && !findState(show, cue.state) ? [{ path: `${index}.state`, message: `The show has no state "${cue.state}"` }] : []),
          ...Object.keys(cue.signals ?? {}).flatMap((id) => {
            const signal = findSignal(show, id);
            return signal && isSettable(signal) ? [] : [{ path: `${index}.signals.${id}`, message: `"${id}" is not a shared manual signal` }];
          }),
          ...Object.keys(cue.countdowns ?? {}).flatMap((id) => {
            const signal = findSignal(show, id);
            return signal && isCountdown(signal) ? [] : [{ path: `${index}.countdowns.${id}`, message: `"${id}" is not a shared countdown` }];
          }),
          ...Object.entries(cue.screens ?? {}).flatMap(([display, screen]) =>
            screen && !loaded?.screens.has(screen) ? [{ path: `${index}.screens.${display}`, message: `Screen "${screen}" does not exist` }] : [],
          ),
        ]);
        if (issues.length > 0) return { ok: false, status: 422, message: "Cues name things the show does not have", issues };

        loaded.show = { ...show, cues: parsed.data };
        await saveShow(dataDir, loaded.show);
        if (lastCue && !parsed.data.some((cue) => cue.id === lastCue)) {
          lastCue = null;
          await persistRuntime(loaded);
        }
        const current = parsed.data.find((cue) => cue.id === lastCue);
        if (current?.follow === undefined || !nextCue(loaded.show, lastCue)) cancelFollow();
        emit({ type: "show" });
        return { ok: true, value: parsed.data };
      }),

    // The last cue run, or null before the first.
    lastCue: (): string | null => lastCue,

    // When the next cue runs by itself, or null while the show waits for GO.
    follow: (now: number = Date.now()): { at: number; inMs: number } | null =>
      following ? { at: following.at, inMs: Math.max(0, following.at - now) } : null,

    // Stops the timed cue that is waiting; GO carries on from here.
    holdCues: (): CommandResult<{ held: boolean }> => {
      if (!loaded) return NO_SHOW;
      const held = cancelFollow();
      if (held) emit({ type: "cue", cueId: lastCue });
      return { ok: true, value: { held } };
    },

    // Runs one cue: screens first, so displays are on the right screen when the state and values change, then
    // signals, the state and videos. A video the display does not show is skipped and reported, not fatal.
    runCue: (cueId: string): Promise<CommandResult<{ cue: string; skipped: string[] }>> => serialize(() => runCue(cueId)),

    // Runs the cue after the last one run.
    go: (): Promise<CommandResult<{ cue: string; skipped: string[] }>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        const cue = nextCue(loaded.show, lastCue);
        if (!cue) return { ok: false, status: 409, message: loaded.show.cues.length ? "That was the last cue" : "The show has no cues" };
        return runCue(cue.id);
      }),

    // Back to the top of the running order; nothing on the displays changes, and delayed actions are dropped, and
    // running countdowns go back to their top.
    resetCues: (): Promise<CommandResult<null>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        cancelScheduled();
        cancelFollow();
        // A countdown left running could still run its cue in the middle of the next take.
        for (const id of signals.running()) commandCountdown(id, "reset");
        lastCue = null;
        await persistRuntime(loaded);
        emit({ type: "cue", cueId: null });
        return { ok: true, value: null };
      }),

    // Replaces the show's signal definitions. Values of signals that are gone, or no longer manual, are dropped.
    defineSignals: (input: unknown): Promise<CommandResult<SignalDef[]>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        const parsed = SignalListSchema.safeParse(input);
        if (!parsed.success) {
          return {
            ok: false,
            status: 422,
            message: "Signals are not valid",
            issues: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
          };
        }
        loaded.show = { ...loaded.show, signals: parsed.data };
        signals.prune(loaded.show);
        await saveShow(dataDir, loaded.show);
        await persistRuntime(loaded);
        emit({ type: "show" });
        return { ok: true, value: parsed.data };
      }),

    // Sets a shared manual signal to a value or moves it by a delta, within its range and step.
    setSignal,

    // Starts, holds, resets or restarts a countdown; answers the seconds it shows.
    commandCountdown,

    // Ids of the countdowns that are running.
    countdowns: (): string[] => signals.running(),

    // Current values of every server-owned signal.
    signalValues: (now: number = Date.now()): SignalValues => (loaded ? signals.values(loaded.show, state, now) : {}),

    // Called a few times a second: moves shared walk and wave signals on and broadcasts what changed.
    tickSignals: (now: number = Date.now()): void => {
      if (!loaded) return;
      const changed = signals.tick(loaded.show, state, now);
      const counted = signals.count(loaded.show, now);
      const values = { ...changed, ...counted.changed };
      if (Object.keys(values).length > 0) emit({ type: "signals", values });
      const current = loaded;
      for (const signal of counted.finished) {
        emit({ type: "countdown", signalId: signal.id });
        persistRuntimeSoon(current);
        serialize(() => finishCountdown(current, signal)).catch((error: unknown) => log.warn({ err: error }, "A countdown's cue failed"));
      }
    },

    // An actor used a control on a display. Runs the actions that are the server's: navigation for that display
    // (not while it previews a draft), and show state, shared signals and cues while the show allows displays to
    // change them. The display plays its own sounds and videos. Returns what ran.
    press: async (displayId: string, input: Press): Promise<Action["do"][]> => {
      if (!loaded) return [];
      const { screen } = screenFor(loaded, displayId);
      const node = screen ? pressTarget(screen, input.nodeId, state) : undefined;
      return node ? runActions(loaded, displayId, node, input, 0) : [];
    },

    // Delayed actions still waiting to run.
    scheduled: (): number => scheduled.size,

    // Drops every delayed action that has not run yet.
    cancelScheduled,

    // Plays, pauses or restarts a video widget on the screen a display shows.
    video: (displayId: string, target: string, command: VideoCommand): CommandResult<string> => {
      if (!loaded) return NO_SHOW;
      if (!videoIds(screenFor(loaded, displayId).screen).includes(target)) {
        return { ok: false, status: 404, message: `Display "${displayId}" shows no video "${target}"` };
      }
      emit({ type: "video", displayId, target, command });
      return { ok: true, value: target };
    },

    updateDisplay: (displayId: string, patch: DisplayPatch): Promise<CommandResult<DisplayDef>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        if (patch.screen && !loaded.screens.has(patch.screen)) return noScreen(patch.screen);

        const existing = loaded.show.displays.find((display) => display.id === displayId);
        const next: DisplayDef = { ...existing, id: displayId };
        if (patch.name !== undefined) {
          if (patch.name === null) delete next.name;
          else next.name = patch.name;
        }
        if (patch.screen !== undefined) {
          if (patch.screen === null) delete next.screen;
          else next.screen = patch.screen;
          // A new assignment wins over wherever the display's own controls took it.
          clearNavigation(displayId);
        }
        if (patch.scale !== undefined) {
          if (patch.scale === null) delete next.scale;
          else next.scale = patch.scale;
        }
        if (patch.inches !== undefined) {
          if (patch.inches === null) delete next.inches;
          else next.inches = patch.inches;
        }

        loaded.show = {
          ...loaded.show,
          displays: existing
            ? loaded.show.displays.map((display) => (display.id === displayId ? next : display))
            : [...loaded.show.displays, next],
        };
        await saveShow(dataDir, loaded.show);
        emit({ type: "display", displayId });
        return { ok: true, value: next };
      }),

    // Drops a display from the list (its name, assignment and last-seen time). It reappears when it connects.
    forgetDisplay: (displayId: string): Promise<CommandResult<string>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        const { [displayId]: _seen, ...seen } = loaded.runtime.seen;
        loaded.runtime = { ...loaded.runtime, seen };
        loaded.show = { ...loaded.show, displays: loaded.show.displays.filter((display) => display.id !== displayId) };
        previews.delete(displayId);
        clearNavigation(displayId);
        await saveShow(dataDir, loaded.show);
        await persistRuntime(loaded);
        emit({ type: "display", displayId });
        return { ok: true, value: displayId };
      }),

    // Shows a screen's draft on one display without publishing it; null goes back to the published screen.
    setPreview: (displayId: string, screenId: string | null): CommandResult<string | null> => {
      if (!loaded) return NO_SHOW;
      if (screenId !== null && !loaded.screens.has(screenId)) return noScreen(screenId);
      if (screenId === null) previews.delete(displayId);
      else previews.set(displayId, screenId);
      // Starting or ending a preview starts the display afresh on its own screen.
      clearNavigation(displayId);
      emit({ type: "preview", displayId });
      return { ok: true, value: screenId };
    },

    identify: (displayId: string): CommandResult<string> => {
      if (!loaded) return NO_SHOW;
      const label = loaded.show.displays.find((display) => display.id === displayId)?.name ?? displayId;
      emit({ type: "identify", displayId, label });
      return { ok: true, value: label };
    },

    reload: (displayId: string): CommandResult<string> => {
      if (!loaded) return NO_SHOW;
      emit({ type: "reload", displayId });
      return { ok: true, value: displayId };
    },

    assets: async (): Promise<CommandResult<AssetInfo[]>> => {
      if (!loaded) return NO_SHOW;
      return { ok: true, value: await listAssets(dataDir, loaded.show.id) };
    },

    // The caller has validated the name and type.
    saveAsset: (name: string, data: Buffer): Promise<CommandResult<string>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        await saveAsset(dataDir, loaded.show.id, name, data);
        return { ok: true, value: name };
      }),

    deleteAsset: (name: string): Promise<CommandResult<string>> =>
      serialize(async () => {
        if (!loaded) return NO_SHOW;
        const deleted = await deleteAsset(dataDir, loaded.show.id, name);
        return deleted ? { ok: true, value: name } : { ok: false, status: 404, message: `Asset "${name}" does not exist` };
      }),

    // Remembered so the operator can see and assign displays that are currently off.
    markSeen: (displayId: string): void => {
      if (!loaded) return;
      loaded.runtime = { ...loaded.runtime, seen: { ...loaded.runtime.seen, [displayId]: new Date().toISOString() } };
      persistRuntimeSoon(loaded);
    },

    flush: async (): Promise<void> => {
      cancelScheduled();
      cancelFollow();
      if (runtimeTimer) clearTimeout(runtimeTimer);
      runtimeTimer = undefined;
      if (loaded) await persistRuntime(loaded);
    },
  };
};

export type ShowService = ReturnType<typeof createShowService>;
