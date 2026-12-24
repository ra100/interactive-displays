import { AsyncLocalStorage } from "node:async_hooks";
import { type Action, type ActivityEntry, type Actor, findNode, findSignal, formatDuration, type WidgetNode } from "@interactive-displays/core";
import type { FastifyBaseLogger } from "fastify";
import type { CommandResult, ShowService } from "./showService.ts";
import { ACTIVITY_LIMIT, type LoadedShow, saveActivity } from "./storage/repository.ts";

// Repeats of one thing count as one entry while they keep coming within this time.
const REPEAT_MS = 60_000;
const WRITE_DELAY_MS = 2000;

const current = new AsyncLocalStorage<Actor>();

// Runs a request as an actor: every command it leads to is logged as theirs.
export const asActor = <T>(actor: Actor, task: () => T): T => current.run(actor, task);

interface Note {
  text: string;
  key?: string;
}

const RAN: Record<Action["do"], string> = {
  navigate: "changed screen",
  back: "went back",
  setState: "changed the show state",
  setSignal: "set a value",
  cue: "ran a cue",
  countdown: "ran a countdown",
  video: "controlled a video",
  sound: "played a sound",
  trigger: "used a control elsewhere",
};

const labelOf = (node: WidgetNode): string => {
  const label = (node.props as { label?: unknown }).label;
  return typeof label === "string" && label ? label : node.id;
};

// The change log around the command layer: the same service, with every command that changed something written
// down. Adapters (REST, MCP, Socket.io, generation) use this one, so nothing can change the show unseen.
export const withActivity = (
  service: ShowService,
  { dataDir, log, now = Date.now }: { dataDir: string; log: Pick<FastifyBaseLogger, "warn">; now?: () => number },
) => {
  const unsaved = new Set<LoadedShow>();
  let timer: NodeJS.Timeout | undefined;

  // One write at a time, so whoever waits for this knows that everything noted before is on disk.
  let writing: Promise<void> = Promise.resolve();
  const save = (): Promise<void> => (writing = writing.then(write));
  const write = async (): Promise<void> => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    const shows = [...unsaved];
    unsaved.clear();
    for (const show of shows) {
      await saveActivity(dataDir, show.show.id, show.activity).catch((error: unknown) => log.warn({ err: error }, "Could not save the change log"));
    }
  };

  const note = ({ text, key }: Note, by: Actor = current.getStore() ?? { kind: "api" }): void => {
    const loaded = service.loaded();
    if (!loaded) return;
    const time = now();
    const last = loaded.activity.at(-1);
    const repeat =
      last && key !== undefined && last.key === key && last.by.kind === by.kind && last.by.display === by.display && time - Date.parse(last.at) < REPEAT_MS;
    const entry: ActivityEntry = {
      at: new Date(time).toISOString(),
      by,
      text: text.slice(0, 400),
      count: repeat ? last.count + 1 : 1,
      ...(key === undefined ? {} : { key: key.slice(0, 200) }),
    };
    if (repeat) loaded.activity.pop();
    loaded.activity.push(entry);
    if (loaded.activity.length > ACTIVITY_LIMIT) loaded.activity.splice(0, loaded.activity.length - ACTIVITY_LIMIT);
    unsaved.add(loaded);
    timer ??= setTimeout(() => void save(), WRITE_DELAY_MS).unref();
  };

  const logged =
    <A extends unknown[], T>(command: (...args: A) => Promise<CommandResult<T>>, describe: (value: T, ...args: A) => Note) =>
    async (...args: A): Promise<CommandResult<T>> => {
      const result = await command(...args);
      if (result.ok) note(describe(result.value, ...args));
      return result;
    };

  const loggedNow =
    <A extends unknown[], T>(command: (...args: A) => CommandResult<T>, describe: (value: T, ...args: A) => Note | undefined) =>
    (...args: A): CommandResult<T> => {
      const result = command(...args);
      const described = result.ok ? describe(result.value, ...args) : undefined;
      if (described) note(described);
      return result;
    };

  const show = () => service.loaded()?.show;
  const screen = (id: string) => `“${service.loaded()?.screens.get(id)?.name ?? id}”`;
  const display = (id: string) => show()?.displays.find((each) => each.id === id)?.name ?? id;
  const state = (id: string) => show()?.states.find((each) => each.id === id)?.label ?? id;
  const signal = (id: string) => show()?.signals.find((each) => each.id === id)?.label ?? id;
  const cue = (id: string) => `“${show()?.cues.find((each) => each.id === id)?.label ?? id}”`;
  const percent = (scale: number) => `${Math.round(scale * 100)}%`;

  // Cues that run by themselves come from no command.
  service.subscribe((event) => {
    if (event.type === "cue" && event.timed && event.cueId) note({ text: `Ran cue ${cue(event.cueId)}` }, { kind: "timer" });
  });

  return {
    ...service,

    // Newest first.
    activity: (): ActivityEntry[] => [...(service.loaded()?.activity ?? [])].reverse(),

    flush: async (): Promise<void> => {
      await service.flush();
      await save();
    },

    setState: logged(service.setState, (id) => ({ text: `Set the state to ${state(id)}` })),
    runCue: logged(service.runCue, ({ cue: id }) => ({ text: `Ran cue ${cue(id)}` })),
    go: logged(service.go, ({ cue: id }) => ({ text: `GO: ran cue ${cue(id)}` })),
    resetCues: logged(service.resetCues, () => ({ text: "Went back to the top of the cues" })),
    holdCues: loggedNow(service.holdCues, ({ held }) => (held ? { text: "Held the next cue" } : undefined)),
    defineCues: logged(service.defineCues, () => ({ text: "Changed the cues", key: "cues" })),
    defineSignals: logged(service.defineSignals, () => ({ text: "Changed the signals", key: "signals" })),
    setSignal: loggedNow(service.setSignal, (value, id) => {
      const unit = findSignal(show() ?? { signals: [] }, id)?.unit;
      return { text: `Set ${signal(id)} to ${value}${unit ? ` ${unit}` : ""}`, key: `signal/${id}` };
    }),
    commandCountdown: loggedNow(service.commandCountdown, (seconds, id, command) => ({
      text: `Countdown ${signal(id)}: ${command} at ${formatDuration(seconds)}`,
    })),
    video: loggedNow(service.video, (target, id, command) => ({ text: `Video ${target} on ${display(id)}: ${command}` })),

    createScreen: logged(service.createScreen, ({ id }) => ({ text: `Created screen ${screen(id)}` })),
    duplicateScreen: async (from: string, copy?: { id?: string; name?: string }) =>
      logged(service.duplicateScreen, ({ id }) => ({ text: `Copied screen ${screen(from)} to ${screen(id)}` }))(from, copy),
    applyOps: logged(service.applyOps, ({ id }) => ({ text: `Edited screen ${screen(id)}`, key: `edit/${id}` })),
    publish: logged(service.publish, ({ id, revision }) => ({ text: `Published screen ${screen(id)}, revision ${revision}` })),
    revert: logged(service.revert, ({ id }, _id, _base, to) => ({ text: `Restored revision ${to} of screen ${screen(id)}` })),
    deleteScreen: async (id: string) => {
      const name = screen(id);
      return logged(service.deleteScreen, () => ({ text: `Deleted screen ${name}` }))(id);
    },

    updateDisplay: logged(service.updateDisplay, (_value, id, patch) => {
      const changes = [
        ...(patch.screen === undefined ? [] : [patch.screen === null ? "shows the default screen" : `shows ${screen(patch.screen)}`]),
        ...(patch.name === undefined ? [] : [patch.name === null ? "has no name" : `is named “${patch.name}”`]),
        ...(patch.scale === undefined ? [] : [patch.scale === null ? "uses the show's size" : `is drawn at ${percent(patch.scale)}`]),
        ...(patch.inches === undefined ? [] : [patch.inches === null ? "uses the show's panel" : `is a ${patch.inches}″ panel`]),
      ];
      return { text: `Display ${patch.name === undefined ? display(id) : id} ${changes.join(", ") || "was saved"}` };
    }),
    forgetDisplay: async (id: string) => {
      const name = display(id);
      return logged(service.forgetDisplay, () => ({ text: `Forgot display ${name}` }))(id);
    },
    setPreview: loggedNow(service.setPreview, (_value, id, draft) => ({
      text: draft === null ? `Ended the draft preview on ${display(id)}` : `Previewed the draft of ${screen(draft)} on ${display(id)}`,
    })),

    updateSettings: logged(service.updateSettings, (_value, patch) => ({
      text: `Settings: ${Object.entries(patch).map(([name, on]) => `${name} ${on ? "on" : "off"}`).join(", ")}`,
    })),
    setTheme: logged(service.setTheme, ({ id, variant }) => ({ text: `Changed the look to ${id}${variant ? ` (${variant})` : ""}` })),
    setSoundPack: logged(service.setSoundPack, (pack) => ({ text: pack ? `Changed the sounds to ${pack}` : "Went back to the look's own sounds" })),
    setScale: logged(service.setScale, (scale) => ({ text: `Changed the size to ${percent(scale)}`, key: "scale" })),
    setPanel: logged(service.setPanel, ({ inches, buttonCm }) => ({ text: `Panels are ${inches}″ with ${buttonCm} cm buttons`, key: "panel" })),
    saveAsset: logged(service.saveAsset, (name) => ({ text: `Uploaded ${name}` })),
    deleteAsset: logged(service.deleteAsset, (name) => ({ text: `Deleted file ${name}` })),

    activateShow: async (id: string) => {
      const from = show();
      // Written first: switching back reads the log from disk again.
      await save();
      const result = await service.activateShow(id);
      if (result.ok && from?.id !== id) note({ text: `Switched to this show${from ? ` from “${from.name}”` : ""}` });
      return result;
    },
    createShow: logged(service.createShow, ({ name }) => ({ text: `Created show “${name}”` })),
    importShow: logged(service.importShow, ({ show: { name } }) => ({ text: `Imported show “${name}”` })),
    deleteShow: async (id: string) => {
      // Written first: a save after the folder moved to the trash would bring it back.
      await save();
      return logged(service.deleteShow, () => ({ text: `Deleted show ${id}` }))(id);
    },

    press: async (...[displayId, input]: Parameters<ShowService["press"]>): Promise<Action["do"][]> => {
      const { screen: shown } = service.screenForDisplay(displayId);
      const node = shown ? findNode(shown.root, input.nodeId)?.node : undefined;
      const ran = await service.press(displayId, input);
      if (ran.length > 0 && node?.type === "widget") {
        note(
          { text: `Used “${labelOf(node)}”: ${[...new Set(ran)].map((kind) => RAN[kind]).join(", ")}`, key: `press/${displayId}/${node.id}` },
          { kind: "display", display: displayId },
        );
      }
      return ran;
    },
  };
};

export type LoggedService = ReturnType<typeof withActivity>;
