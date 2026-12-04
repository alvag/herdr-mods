#!/usr/bin/env node
// Installs mods from this repo into the Herdr app home.
//
//   node scripts/install.mjs                 every mod in mods/
//   node scripts/install.mjs open-in-editor  only the named ones
//   npx github:alvag/herdr-mods [names]      same, without cloning this repo
//   node scripts/install.mjs powertools      install the portable Power Tools setup
//   node scripts/install.mjs track <name> <owner/repo> <path>   watch someone else's mod
//   node scripts/install.mjs untrack <name>                     stop watching it
//
// mods-updates (the status bar's update notice) is always installed with the
// selection; the installer records the installed mods and their commits in its
// version.js, in the installed copy only.
//
// Each mod folder is copied to <home>/mods/. A mod that needs more than its
// folder (clones, menu rows, layouts) has a hook in scripts/wire/<name>.mjs,
// run only when that mod is installed. Safe to run again: patches already
// applied are skipped.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { contentsUrl, parseLsRemote, parseTree } from "../mods/mods-updates/check.js";
import { addEntry, parseRegistry, parseTrackArgs, removeEntry } from "./external.mjs";
import { installPowertools } from "./powertools/install.mjs";
import { selectMods, withNotifier } from "./select.mjs";
import { commitFromLock, parseVersion, recordedMods, renderVersion } from "./version.mjs";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const home = process.env.HERDR_APP_HOME ?? join(homedir(), ".config", "herdr-app");

const herdr = (...args) => execFileSync("herdr-app", args, { stdio: "inherit" });

// Replaces `from` with `to` once; skips when `marker` is already there.
function patch(file, marker, from, to) {
  const text = readFileSync(file, "utf8");
  if (text.includes(marker)) return;
  if (!text.includes(from)) throw new Error(`${file}: anchor not found, Herdr changed it:\n${from}`);
  writeFileSync(file, text.replace(from, to));
  console.log(`patched ${file}`);
}

const registryFile = join(home, "herdr-mods.external.json");
const readRegistry = () => parseRegistry(existsSync(registryFile) ? readFileSync(registryFile, "utf8") : "");
const versionFile = join(home, "mods", "mods-updates", "version.js");
const readVersion = () => parseVersion(existsSync(versionFile) ? readFileSync(versionFile, "utf8") : "");
const writeIfChanged = (file, text) => { if (!existsSync(file) || readFileSync(file, "utf8") !== text) writeFileSync(file, text); };

// powertools / track / untrack: subcommands handled before normal mod selection.
const [command, ...rest] = process.argv.slice(2);
if (command === "powertools") {
  try {
    installPowertools({ home, args: rest });
    process.exit(0);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
if (command === "track" || command === "untrack") {
  try {
    const previous = readVersion();
    if (!previous) throw new Error(`${versionFile} not found: install mods-updates first.`);
    let registry = readRegistry();
    if (command === "track") {
      const { name, repo, path } = parseTrackArgs(rest);
      const res = await fetch(contentsUrl(repo, path), { headers: { Accept: "application/vnd.github+json" } });
      if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${contentsUrl(repo, path)}`);
      const tree = parseTree(await res.text(), path);
      if (!tree) throw new Error(`Folder not found: ${repo} ${path}`);
      registry = addEntry(registry, name, { repo, path, tree });
      console.log(`tracking ${name}: ${repo} ${path} at tree ${tree}`);
    } else {
      if (rest.length !== 1) throw new Error("Usage: untrack <name>");
      registry = removeEntry(registry, rest[0]);
      console.log(`untracked ${rest[0]}`);
    }
    writeFileSync(registryFile, JSON.stringify(registry, null, 2) + "\n");
    writeIfChanged(versionFile, renderVersion({ ...previous, external: registry }));
    process.exit(0);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

const available = readdirSync(join(repo, "mods"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(repo, "mods", d.name, "main.js")))
  .map((d) => d.name);

let selected;
try {
  selected = withNotifier(selectMods(available, process.argv.slice(2)));
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

const checks = [];
const notes = [];
for (const name of selected) {
  // Keeps the recorded version.js: the default one would only be rewritten below.
  const keep = join(home, "mods", name, "version.js");
  cpSync(join(repo, "mods", name), join(home, "mods", name), { recursive: true, filter: (src) => !(name === "mods-updates" && basename(src) === "version.js" && existsSync(keep)) });
  console.log(`copied mods/${name}`);
  checks.push(name);
  const hook = join(repo, "scripts", "wire", `${name}.mjs`);
  if (!existsSync(hook)) continue;
  const { default: wire } = await import(pathToFileURL(hook).href);
  const result = wire({ home, herdr, patch }) ?? {};
  checks.push(...(result.checks ?? []));
  if (result.note) notes.push(`${name}: ${result.note}`);
}

// What was installed, so mods-updates can tell when GitHub has something newer.
const git = (...args) => { try { return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { return ""; } };
const clone = existsSync(join(repo, ".git"));
const lock = join(repo, "..", "..", "package-lock.json");
const commit = (clone ? git("-C", repo, "rev-parse", "HEAD").trim() : commitFromLock(existsSync(lock) ? readFileSync(lock, "utf8") : null))
  || parseLsRemote(git("ls-remote", "https://github.com/alvag/herdr-mods.git", "refs/heads/main")) || null;
const previous = readVersion();
const existing = readdirSync(join(home, "mods"));
const version = renderVersion({ mods: recordedMods(previous?.mods, selected, existing, commit, available), source: clone ? { kind: "clone", path: repo } : { kind: "npx" }, external: readRegistry() });
writeIfChanged(versionFile, version);

for (const m of checks) herdr("check", join(home, "mods", m));
console.log(`installed: ${selected.join(", ")}`);
for (const n of notes) console.log(n);
