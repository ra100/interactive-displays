import {
  type CountdownCommand,
  isCountdown,
  isSettable,
  isTicking,
  manualStart,
  nextManualValue,
  roundValue,
  sampleSource,
  seedOf,
  type Show,
  type SignalDef,
  type SignalValue,
  type SignalValues,
  sourceInState,
} from "@interactive-displays/core";

// The server's half of the live values. Manual signals hold the value someone set (or their initial value);
// ticking ones are worked out from the clock, and only changes go out. Ambient signals never reach the
// server: every display computes its own.
export const createSignals = (saved: Readonly<Record<string, number>>) => {
  const manual = new Map(Object.entries(saved));
  const lastTicked = new Map<string, SignalValue>();
  // When each running countdown reaches zero; a held one keeps its seconds left in `manual`.
  const endsAt = new Map<string, number>();

  const top = (signal: SignalDef): number => (signal.source.kind === "countdown" ? signal.source.seconds : 0);

  // Exact seconds left; what displays get is rounded up, so 0 means it is over.
  const secondsLeft = (signal: SignalDef, now: number): number => {
    const end = endsAt.get(signal.id);
    const left = end === undefined ? (manual.get(signal.id) ?? top(signal)) : (end - now) / 1000;
    return Math.min(top(signal), Math.max(0, left));
  };

  const manualValue = (signal: SignalDef): number => {
    const stored = manual.get(signal.id);
    if (signal.source.kind !== "manual") return 0;
    return stored === undefined ? manualStart(signal.source) : (nextManualValue(signal, stored, { value: stored }) ?? stored);
  };

  const tickedValue = (signal: SignalDef, state: string, now: number): SignalValue =>
    roundValue(sampleSource(sourceInState(signal, state), seedOf(signal.id), now));

  return {
    // Every server-owned value right now, for snapshots and overviews.
    values: (show: Show, state: string, now: number): SignalValues => {
      const values: SignalValues = {};
      for (const signal of show.signals) {
        if (isSettable(signal)) values[signal.id] = manualValue(signal);
        else if (isCountdown(signal)) values[signal.id] = Math.ceil(secondsLeft(signal, now));
        else if (isTicking(signal)) values[signal.id] = lastTicked.get(signal.id) ?? tickedValue(signal, state, now);
      }
      return values;
    },

    // Moves the ticking signals on to `now`; returns the ones that changed.
    tick: (show: Show, state: string, now: number): SignalValues => {
      const changed: SignalValues = {};
      for (const signal of show.signals) {
        if (!isTicking(signal)) continue;
        const value = tickedValue(signal, state, now);
        if (lastTicked.get(signal.id) === value) continue;
        lastTicked.set(signal.id, value);
        changed[signal.id] = value;
      }
      return changed;
    },

    // Moves the running countdowns on; returns the ones whose second changed and the ones that just reached zero.
    count: (show: Show, now: number): { changed: SignalValues; finished: SignalDef[] } => {
      const changed: SignalValues = {};
      const finished: SignalDef[] = [];
      for (const signal of show.signals) {
        if (!isCountdown(signal) || !endsAt.has(signal.id)) continue;
        const left = secondsLeft(signal, now);
        const value = Math.ceil(left);
        if (lastTicked.get(signal.id) !== value) {
          lastTicked.set(signal.id, value);
          changed[signal.id] = value;
        }
        if (left > 0) continue;
        endsAt.delete(signal.id);
        manual.set(signal.id, 0);
        finished.push(signal);
      }
      return { changed, finished };
    },

    // Tells a countdown what to do; returns the seconds it shows now.
    command: (signal: SignalDef, command: CountdownCommand, now: number): number => {
      const left = command === "start" || command === "hold" ? secondsLeft(signal, now) : top(signal);
      const from = command === "start" && left === 0 ? top(signal) : left;
      manual.set(signal.id, from);
      if (command === "start" || command === "restart") endsAt.set(signal.id, now + from * 1000);
      else endsAt.delete(signal.id);
      lastTicked.set(signal.id, Math.ceil(from));
      return Math.ceil(from);
    },

    // Ids of the countdowns running now.
    running: (): string[] => [...endsAt.keys()],

    // Sets a manual signal, clamped to its range and snapped to its step; undefined when nothing changed.
    set: (signal: SignalDef, change: { value?: number; delta?: number }): number | undefined => {
      const current = manualValue(signal);
      const next = nextManualValue(signal, current, change);
      if (next === undefined || next === current) return undefined;
      manual.set(signal.id, next);
      return next;
    },

    current: (signal: SignalDef): number => manualValue(signal),

    // After the show's signals were redefined: forget values of signals that are gone or no longer manual.
    prune: (show: Show): void => {
      const kept = new Set(show.signals.filter((signal) => isSettable(signal) || isCountdown(signal)).map((signal) => signal.id));
      const counting = new Set(show.signals.filter(isCountdown).map((signal) => signal.id));
      for (const id of manual.keys()) if (!kept.has(id)) manual.delete(id);
      for (const id of endsAt.keys()) if (!counting.has(id)) endsAt.delete(id);
      lastTicked.clear();
    },

    // What runtime.json keeps. A countdown comes back held at the seconds it had left.
    saved: (show: Show, now: number): Record<string, number> =>
      Object.fromEntries(
        show.signals.flatMap((signal) => {
          if (!manual.has(signal.id)) return [];
          if (isSettable(signal)) return [[signal.id, manualValue(signal)]];
          return isCountdown(signal) ? [[signal.id, Math.ceil(secondsLeft(signal, now))]] : [];
        }),
      ),
  };
};
