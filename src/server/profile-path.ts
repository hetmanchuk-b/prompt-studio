import { lstatSync, mkdirSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export interface ProfileEnvironment {
  LOCALAPPDATA?: string;
  PROMPT_STUDIO_PROFILE_DIR?: string;
}

const checkout = realpathSync.native(
  fileURLToPath(new URL("../../", import.meta.url)),
);

function requireOutsideCheckout(path: string) {
  const suffix = relative(checkout, path);
  if (
    suffix !== ".." &&
    !suffix.startsWith(".." + sep) &&
    !isAbsolute(suffix)
  ) {
    throw new Error("The profile must be outside the checkout.");
  }
}

function prepareDirectory(env: ProfileEnvironment) {
  const override = env.PROMPT_STUDIO_PROFILE_DIR;
  const base = override ?? env.LOCALAPPDATA;
  if (
    !base ||
    !isAbsolute(base) ||
    (process.platform === "win32" && !/^[a-z]:[\\/]/i.test(base))
  ) {
    throw new Error("Set an absolute profile directory.");
  }

  const target =
    override === undefined ? resolve(base, "PromptStudio") : resolve(base);
  requireOutsideCheckout(target);

  // Resolve junctions before creating any missing descendants.
  let parent = target;
  while (!lstatSync(parent, { throwIfNoEntry: false })) {
    const next = dirname(parent);
    if (parent === next) throw new Error("Profile drive unavailable.");
    parent = next;
  }
  const canonical = realpathSync.native(parent);
  // A network alias can hide the checkout behind a different root.
  if (process.platform === "win32" && !/^[a-z]:[\\/]/i.test(canonical)) {
    throw new Error("Use a drive-rooted profile directory.");
  }
  requireOutsideCheckout(canonical);
  const directory = join(canonical, relative(parent, target));
  requireOutsideCheckout(directory);
  mkdirSync(directory, { recursive: true });
  const actual = realpathSync.native(directory);
  requireOutsideCheckout(actual);
  return actual;
}

export function databasePath(env: ProfileEnvironment) {
  const file = join(prepareDirectory(env), "studio.sqlite");
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    const entry = lstatSync(file + suffix, { throwIfNoEntry: false });
    if (entry && (!entry.isFile() || entry.nlink !== 1)) {
      throw new Error("Unsafe profile file.");
    }
  }
  return file;
}
