import { randomBytes } from "node:crypto";
import { createReadStream, createWriteStream, type ReadStream } from "node:fs";
import { mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { type Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { AssetNameSchema, IdSchema } from "@interactive-displays/core";
import { type Entry, openPromise, type ZipFile as ZipReader } from "yauzl";
import { ZipFile } from "yazl";
import { exists } from "./files.ts";

// A show as one .zip: show.json, the drafts with their history, the published copies, the assets and the show's
// recipes and blocks. Runtime state and the trash stay behind.

export const ASSET_LIMIT_BYTES = 100 * 1024 * 1024;
export const ARCHIVE_LIMIT_BYTES = 2 * 1024 ** 3;
const CONTENTS_LIMIT_BYTES = 4 * 1024 ** 3;
const JSON_LIMIT_BYTES = 10 * 1024 * 1024;
const MAX_ENTRIES = 50_000;

const jsonId = (name: string): boolean => name.endsWith(".json") && IdSchema.safeParse(name.slice(0, -".json".length)).success;

// Whether a path inside a show folder belongs in its archive. Everything else in a zip is ignored, so an archive can
// only ever write files the server itself would have written.
export const isShowFile = (file: string): boolean => {
  const [folder, second, third, fourth, ...rest] = file.split("/");
  if (rest.length > 0 || folder === undefined) return false;
  if (second === undefined) return folder === "show.json";
  if (third === undefined) {
    if (folder === "assets") return AssetNameSchema.safeParse(second).success;
    return (folder === "screens" || folder === "published" || folder === "content") && jsonId(second);
  }
  return (
    folder === "screens" &&
    second === ".history" &&
    IdSchema.safeParse(third).success &&
    fourth !== undefined &&
    /^\d{1,9}\.json$/.test(fourth)
  );
};

const showFiles = async (dir: string): Promise<string[]> =>
  (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"))
    .filter(isShowFile)
    .sort();

// Streams the archive, one file open at a time, so a show with gigabytes of video needs no memory.
export const archiveShow = async (dir: string): Promise<Readable> => {
  const zip = new ZipFile();
  let open: ReadStream | undefined;
  for (const file of await showFiles(dir)) {
    // Images and video are compressed already.
    zip.addReadStreamLazy(file, { compress: file.endsWith(".json") || file.endsWith(".svg") }, (done) => {
      open = createReadStream(path.join(dir, file));
      done(null, open);
    });
  }
  // Typed as the bare interface, but always a PassThrough.
  const output = zip.outputStream as Readable;
  // A file that vanished half way breaks the download, rather than leaving a zip that only looks complete.
  zip.on("error", (error: Error) => output.destroy(error));
  output.once("close", () => open?.destroy());
  zip.end();
  return output;
};

export type Extracted = { ok: true } | { ok: false; status: 413 | 422; message: string };

const refuse = (message: string, status: 413 | 422 = 422): Extracted => ({ ok: false, status, message });

const upTo = (limit: number, onExceeded: () => void) => {
  let received = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      received += chunk.length;
      if (received <= limit) {
        done(null, chunk);
        return;
      }
      onExceeded();
      done(new Error("Too large"));
    },
  });
};

const entriesOf = async (zip: ZipReader): Promise<Entry[]> => {
  const entries: Entry[] = [];
  for await (const entry of zip.eachEntry()) entries.push(entry);
  return entries;
};

// Archives made by zipping a show's folder by hand have everything one folder down.
const rootOf = (entries: readonly Entry[]): string | undefined =>
  entries
    .map((entry) => entry.fileName)
    .filter((name) => /^([^/]+\/)?show\.json$/.test(name))
    .sort((a, b) => a.length - b.length)[0]
    ?.slice(0, -"show.json".length);

const isDiskError = (error: unknown): boolean => error instanceof Error && "code" in error && typeof error.code === "string" && /^E(NOSPC|IO|ACCES|ROFS|DQUOT|MFILE|NFILE|PERM)$/.test(error.code);

// Unpacks an uploaded archive into `dir`, which must not exist yet. The caller checks the documents and, when the
// answer is not ok, removes the folder.
export const extractShow = async (upload: Readable, dir: string): Promise<Extracted> => {
  await mkdir(dir, { recursive: true });
  const file = path.join(path.dirname(dir), `${path.basename(dir)}-${randomBytes(4).toString("hex")}.zip`);
  let tooLarge = false;
  let zip: ZipReader | undefined;
  try {
    try {
      await pipeline(upload, upTo(ARCHIVE_LIMIT_BYTES, () => (tooLarge = true)), createWriteStream(file));
    } catch (error) {
      if (tooLarge) return refuse("Show files can be at most 2 GB", 413);
      throw error;
    }

    zip = await openPromise(file, { autoClose: false });
    if (zip.entryCount > MAX_ENTRIES) return refuse("The file holds too many files to be a show");
    const entries = await entriesOf(zip);
    const root = rootOf(entries);
    if (root === undefined) return refuse("This is not a show file: it has no show.json");

    const wanted = entries.flatMap((entry) => {
      const name = entry.fileName.startsWith(root) ? entry.fileName.slice(root.length) : "";
      return isShowFile(name) ? [{ entry, name }] : [];
    });
    for (const { entry, name } of wanted) {
      const limit = name.startsWith("assets/") ? ASSET_LIMIT_BYTES : JSON_LIMIT_BYTES;
      if (entry.uncompressedSize > limit) return refuse(`${name} is too large`, 413);
    }
    if (wanted.reduce((sum, { entry }) => sum + entry.uncompressedSize, 0) > CONTENTS_LIMIT_BYTES) {
      return refuse("The show is larger than 4 GB unpacked", 413);
    }

    for (const { entry, name } of wanted) {
      const target = path.join(dir, ...name.split("/"));
      await mkdir(path.dirname(target), { recursive: true });
      // yauzl fails the stream when an entry unpacks to more than it declared, so the limits above hold.
      await pipeline(await zip.openReadStreamPromise(entry), createWriteStream(target, { flags: "wx" }));
    }
    return { ok: true };
  } catch (error) {
    // The upload broke off, or the disk failed: not the file's fault.
    if (isDiskError(error) || !(await exists(file)) || !upload.readableEnded) throw error;
    return refuse("The file is damaged or is not a .zip");
  } finally {
    zip?.close();
    await rm(file, { force: true });
  }
};
