import type { ShowSummary } from "@interactive-displays/core";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { api, type ApiResult } from "../../tools/api.ts";
import { ConfirmDialog, Dialog } from "../../tools/Dialog.tsx";
import { timeAgo } from "../../tools/timeAgo.ts";

type Asking = { do: "switch" | "delete"; show: ShowSummary };

const screenCount = (count: number) => `${count} ${count === 1 ? "screen" : "screens"}`;

// Every show on the server: switch the displays to another one, start a new one, copy one, and move shows between
// machines (or keep a backup) as a single file.
export const ShowsDialog = ({ onClose }: { onClose: () => void }) => {
  const [shows, setShows] = useState<ShowSummary[] | undefined>(undefined);
  const [asking, setAsking] = useState<Asking | undefined>(undefined);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | undefined>(undefined);
  const [message, setMessage] = useState<{ text: string; error: boolean } | undefined>(undefined);

  const load = useCallback(async () => {
    const result = await api<{ shows: ShowSummary[] }>("GET", "/api/shows");
    if (result.ok) setShows(result.data.shows);
    else setMessage({ text: result.error, error: true });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // One change at a time; the list is read again afterwards, whatever happened.
  const run = async <T,>(doing: string, request: Promise<ApiResult<T>>, done: (data: T) => string): Promise<boolean> => {
    setBusy(doing);
    setMessage(undefined);
    const result = await request;
    setMessage(result.ok ? { text: done(result.data), error: false } : { text: result.issues?.[0]?.message ?? result.error, error: true });
    await load();
    setBusy(undefined);
    return result.ok;
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    const title = name.trim();
    if (!title) return;
    const created = await run("Creating", api<{ show: ShowSummary }>("POST", "/api/shows", { name: title }), ({ show }) => `Created ${show.name}`);
    if (created) setName("");
  };

  const copy = (show: ShowSummary) =>
    run("Copying", api<{ show: ShowSummary }>("POST", "/api/shows", { name: `${show.name.slice(0, 115)} copy`, copyOf: show.id }), (data) => `Created ${data.show.name}`);

  const importFile = (file: File) =>
    run(
      `Importing ${file.name}`,
      api<{ show: ShowSummary; skipped: number }>("POST", "/api/shows/import", undefined, { type: "application/zip", data: file }),
      ({ show, skipped }) => `Imported ${show.name}${skipped > 0 ? `; ${screenCount(skipped)} could not be read` : ""}`,
    );

  // Every open tool and display follows the switch by itself, this page included.
  const activate = (show: ShowSummary) => run("Switching", api("POST", `/api/shows/${show.id}/activate`), () => `${show.name} is running`);
  const remove = (show: ShowSummary) => run("Deleting", api("DELETE", `/api/shows/${show.id}`), () => `Deleted ${show.name}`);

  if (asking?.do === "switch") {
    return (
      <ConfirmDialog title={`Switch to ${asking.show.name}?`} confirm="Switch" onConfirm={() => void activate(asking.show)} onClose={() => setAsking(undefined)}>
        <p>Every display changes to this show at once. The running show keeps its state and values for when you come back.</p>
      </ConfirmDialog>
    );
  }
  if (asking?.do === "delete") {
    return (
      <ConfirmDialog title={`Delete ${asking.show.name}?`} confirm="Delete" danger onConfirm={() => void remove(asking.show)} onClose={() => setAsking(undefined)}>
        <p>The show and its {screenCount(asking.show.screens)} move to the trash folder on the server.</p>
      </ConfirmDialog>
    );
  }

  return (
    <Dialog title="Shows" onClose={onClose} wide>
      <ul className="show-list">
        {(shows ?? []).map((show) => (
          <li key={show.id} className="show-row" data-active={show.active || undefined} aria-label={show.name}>
            <div className="show-row__text">
              <strong>{show.name}</strong>
              <span className="show-row__meta">
                {show.id} · {screenCount(show.screens)} · changed {timeAgo(show.modified)}
              </span>
            </div>
            {show.active ? (
              <span className="tool-chip" data-tone="success">
                Running
              </span>
            ) : (
              <button type="button" className="tool-button tool-button--small tool-button--primary" disabled={Boolean(busy)} onClick={() => setAsking({ do: "switch", show })}>
                Switch to
              </button>
            )}
            <a className="tool-button tool-button--small" href={`/api/shows/${show.id}/export`} download>
              Download
            </a>
            <button type="button" className="tool-button tool-button--small" disabled={Boolean(busy)} onClick={() => void copy(show)}>
              Copy
            </button>
            <button
              type="button"
              className="tool-button tool-button--small tool-button--quiet"
              disabled={Boolean(busy) || show.active}
              title={show.active ? "Switch to another show first" : undefined}
              onClick={() => setAsking({ do: "delete", show })}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>

      {busy ? (
        <p className="show-status" role="status">
          {busy}…
        </p>
      ) : message ? (
        <p className={message.error ? "tool-error" : "show-status"} role={message.error ? "alert" : "status"}>
          {message.text}
        </p>
      ) : null}

      <form className="show-add" onSubmit={(event) => void create(event)}>
        <input className="tool-input" aria-label="New show name" placeholder="New show name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} />
        <button type="submit" className="tool-button" disabled={!name.trim() || Boolean(busy)}>
          Create empty show
        </button>
        <label className="tool-button show-add__file" data-disabled={Boolean(busy) || undefined}>
          Import a show file
          <input
            type="file"
            accept=".zip,application/zip"
            disabled={Boolean(busy)}
            onChange={(event) => {
              const [file] = event.target.files ?? [];
              // Cleared so the same file can be picked again.
              event.target.value = "";
              if (file) void importFile(file);
            }}
          />
        </label>
      </form>
      <p className="show-help">
        An empty show keeps this one's look, states, signals and displays. A downloaded file holds the whole show: screens
        with their history, images and video, cues and signals.
      </p>
    </Dialog>
  );
};
