import type { Action } from "../schema/action.ts";
import type { Node } from "../schema/node.ts";
import type { Screen } from "../schema/screen.ts";
import type { Show } from "../schema/show.ts";
import type { Binding, Bindings, SignalDef } from "../schema/signal.ts";
import { isCountdown, isSettable } from "../signals/sample.ts";

type ShowParts = Pick<Show, "states" | "signals" | "cues">;

// A show signal the new show lacks becomes a value that moves on its own the same way. Values people set and
// clocks have no such stand-in, so those props keep the value written on the widget.
const adaptBinding = (binding: Binding, from: readonly SignalDef[], to: ShowParts): Binding | undefined => {
  if (!("signal" in binding) || to.signals.some((signal) => signal.id === binding.signal)) return binding;
  const signal = from.find((each) => each.id === binding.signal);
  if (!signal || (signal.source.kind !== "walk" && signal.source.kind !== "wave")) return undefined;
  const byState = Object.entries(signal.byState ?? {}).flatMap(([state, { value: _value, ...change }]) =>
    to.states.some((each) => each.id === state) ? [[state, change] as const] : [],
  );
  return { ambient: signal.source, seed: signal.id, ...(byState.length > 0 ? { byState: Object.fromEntries(byState) } : {}) };
};

const works = (action: Action, to: ShowParts): boolean => {
  switch (action.do) {
    case "setState":
      return to.states.some((state) => state.id === action.state);
    case "setSignal":
      return to.signals.some((signal) => signal.id === action.signal && isSettable(signal));
    case "countdown":
      return to.signals.some((signal) => signal.id === action.signal && isCountdown(signal));
    case "cue":
      return to.cues.some((cue) => cue.id === action.cue);
    default:
      return true;
  }
};

const adaptNode = (node: Node, from: readonly SignalDef[], to: ShowParts): Node => {
  if (node.type === "container") {
    return { ...node, children: node.children.map((child) => ({ ...child, node: adaptNode(child.node, from, to) })) };
  }
  if (node.type !== "widget") return node;
  const { bind, actions, ...rest } = node;
  const live: Bindings = Object.fromEntries(
    Object.entries(bind ?? {}).flatMap(([prop, binding]) => {
      const adapted = adaptBinding(binding, from, to);
      return adapted ? [[prop, adapted] as const] : [];
    }),
  );
  const usable = (actions ?? []).filter((action) => works(action, to));
  return { ...rest, ...(Object.keys(live).length > 0 ? { bind: live } : {}), ...(usable.length > 0 ? { actions: usable } : {}) };
};

// A screen made for one show, ready to use in another: nothing on it follows a signal or sets a state, value or
// cue the other show does not have. Buttons that go to other screens stay, since those may be added later.
export const adaptScreen = (screen: Screen, from: Pick<Show, "signals">, to: ShowParts): Screen => ({
  ...screen,
  root: adaptNode(screen.root, from.signals, to) as Screen["root"],
});
