import type { ActivityEntry, Actor, ShowOverview } from "@interactive-displays/core";
import { useEffect, useState } from "react";
import { api } from "../tools/api.ts";
import { timeAgo } from "../tools/timeAgo.ts";

const REFRESH_MS = 3000;

const ACTOR_LABELS: Record<Actor["kind"], string> = {
  operator: "Operator",
  editor: "Editor",
  ai: "AI",
  api: "Script",
  display: "Display",
  timer: "By itself",
};

const actorLabel = (by: Actor, overview: ShowOverview): string =>
  by.display ? (overview.displays.find((display) => display.id === by.display)?.name ?? by.display) : ACTOR_LABELS[by.kind];

const Entries = ({ overview }: { overview: ShowOverview }) => {
  const [entries, setEntries] = useState<ActivityEntry[] | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const result = await api<{ entries: ActivityEntry[] }>("GET", "/api/activity");
      if (!active) return;
      setError(result.ok ? undefined : result.error);
      if (result.ok) setEntries(result.data.entries);
    };
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  if (error) return <p className="tool-error">{error}</p>;
  if (!entries) return null;
  if (entries.length === 0) return <p className="operator__hint">Nothing has changed yet.</p>;
  return (
    <ol className="activity-list" aria-label="Changes, newest first">
      {entries.map((entry, index) => (
        <li key={`${entry.at}-${entries.length - index}`} className="activity-row">
          <span className="tool-chip" data-tone={entry.by.kind === "ai" ? "warning" : entry.by.kind === "display" ? "info" : undefined}>
            {actorLabel(entry.by, overview)}
          </span>
          <span className="activity-row__text">
            {entry.text}
            {entry.count > 1 ? <span className="activity-row__meta"> ×{entry.count}</span> : null}
          </span>
          <time className="activity-row__meta" dateTime={entry.at} title={new Date(entry.at).toLocaleString()}>
            {timeAgo(entry.at)}
          </time>
        </li>
      ))}
    </ol>
  );
};

// What changed in this show, when, and from which tool or display. Read only while it is open.
export const ActivityPanel = ({ overview }: { overview: ShowOverview }) => {
  const [open, setOpen] = useState(false);
  return (
    <section className="operator__section" aria-label="Change log">
      <button type="button" className="tool-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide what changed" : "What changed"}
      </button>
      {open ? <Entries overview={overview} /> : null}
    </section>
  );
};
