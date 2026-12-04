// Portable installer for the customized Herdr Power Tools setup.
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import {
  ALL_MOD_NAMES,
  EXCLUDED_MODS,
  EXTERNAL_MODS,
  LAYOUT_NAME,
  POWERTOOLS_MODS,
  POWERTOOLS_REPO,
} from "./config.mjs";
import { buildPowertoolsLayout, mergePowertoolsKeys } from "./layout.mjs";
import {
  applyPatches,
  spacesSidebarMainPatches,
  spacesSidebarMenuPatches,
  tabsNamesPatches,
} from "./patches.mjs";

export function buildCloneArgs(repo, destDir) {
  return [
    "clone",
    "-c",
    "core.autocrlf=false",
    "-c",
    "core.eol=lf",
    "--depth",
    "1",
    `https://github.com/${repo}.git`,
    destDir,
  ];
}

function defaultFetchRepo(repo, destDir) {
  try {
    execFileSync("git", buildCloneArgs(repo, destDir), {
      stdio: "pipe",
    });
  } catch (err) {
    const detail = err?.stderr ? String(err.stderr).trim() : err?.message ?? String(err);
    throw new Error(`Failed to clone ${repo}: ${detail}`);
  }
}

function defaultHerdr(...args) {
  execFileSync("herdr-app", args, { stdio: "inherit" });
}

function defaultHasTool(cmd) {
  try {
    execFileSync(process.platform === "win32" ? "where" : "which", [cmd], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function readJsonObject(filePath, label) {
  if (!existsSync(filePath)) {
    throw new Error(`${label} not found at ${filePath}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(filePath, "utf8"));
  } catch (err) {
    throw new Error(`Invalid JSON in ${label} (${filePath}): ${err.message}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Expected JSON object in ${label} (${filePath})`);
  }
  return parsed;
}

export function installPowertools({
  home,
  args = [],
  fetchRepo = defaultFetchRepo,
  herdr = defaultHerdr,
  hasTool = defaultHasTool,
  log = console.log,
  warn = console.warn,
} = {}) {
  if (args.length > 0) {
    throw new Error("Usage: herdr-mods powertools");
  }

  const targetHome = home ?? process.env.HERDR_APP_HOME ?? join(homedir(), ".config", "herdr-app");
  const warnings = [];
  const emitWarning = (message) => {
    warnings.push(message);
    warn(message);
  };

  const tmpDir = mkdtempSync(join(tmpdir(), "herdr-powertools-install-"));
  try {
    const reposRoot = join(tmpDir, "repos");
    const stagedModsDir = join(tmpDir, "staged-mods");
    mkdirSync(reposRoot, { recursive: true });
    mkdirSync(stagedModsDir, { recursive: true });

    const uniqueRepos = [...new Set([POWERTOOLS_REPO, ...EXTERNAL_MODS.map((m) => m.repo)])];
    const repoDirs = new Map();
    for (let i = 0; i < uniqueRepos.length; i++) {
      const repo = uniqueRepos[i];
      const destDir = join(reposRoot, String(i));
      fetchRepo(repo, destDir);
      repoDirs.set(repo, destDir);
    }

    const stageMod = (repo, sourcePath, name) => {
      const src = join(repoDirs.get(repo), sourcePath);
      if (!existsSync(src) || !statSync(src).isDirectory()) {
        throw new Error(`Upstream mod "${name}" not found at ${repo}:${sourcePath}`);
      }
      cpSync(src, join(stagedModsDir, name), { recursive: true });
    };

    for (const mod of POWERTOOLS_MODS) {
      stageMod(POWERTOOLS_REPO, mod.sourcePath, mod.name);
    }
    for (const mod of EXTERNAL_MODS) {
      stageMod(mod.repo, mod.sourcePath, mod.name);
    }

    const patchStagedFile = (relPath, patches) => {
      const filePath = join(stagedModsDir, relPath);
      if (!existsSync(filePath)) {
        throw new Error(`Expected staged file not found for patching: ${relPath}`);
      }
      const patched = applyPatches(readFileSync(filePath, "utf8"), patches, relPath);
      writeFileSync(filePath, patched);
    };

    patchStagedFile("spaces-sidebar/main.js", spacesSidebarMainPatches());
    patchStagedFile("spaces-sidebar/menu.js", spacesSidebarMenuPatches());
    patchStagedFile("tabs-names/main.js", tabsNamesPatches());

    const powertoolsDir = repoDirs.get(POWERTOOLS_REPO);
    const upstreamLayout = readJsonObject(
      join(powertoolsDir, "layouts", "herdr-powertools.json"),
      "layouts/herdr-powertools.json",
    );
    const layout = buildPowertoolsLayout(upstreamLayout, "herdr-powertools.json");

    const upstreamKeys = readJsonObject(join(powertoolsDir, "keys.json"), "keys.json");
    const keysPath = join(targetHome, "keys.json");
    const hadKeysFile = existsSync(keysPath);
    const currentKeys = hadKeysFile ? readJsonObject(keysPath, keysPath) : null;
    const mergedKeys = mergePowertoolsKeys(currentKeys, upstreamKeys);

    // Validate all staged mods before mutating targetHome.
    for (const name of ALL_MOD_NAMES) {
      herdr("check", join(stagedModsDir, name));
    }

    // Commit staged files with a rollback guard so partial writes restore prior state.
    const modsDir = join(targetHome, "mods");
    const layoutsDir = join(targetHome, "layouts");
    const layoutPath = join(layoutsDir, `${LAYOUT_NAME}.json`);
    const rollbackRoot = join(tmpDir, "rollback");
    const rollbackModsDir = join(rollbackRoot, "mods");
    const rollbackActions = [];
    let keysBackup = null;

    try {
      if (!existsSync(modsDir)) {
        rollbackActions.push(() => rmSync(modsDir, { recursive: true, force: true }));
        mkdirSync(modsDir, { recursive: true });
      }
      if (!existsSync(layoutsDir)) {
        rollbackActions.push(() => rmSync(layoutsDir, { recursive: true, force: true }));
        mkdirSync(layoutsDir, { recursive: true });
      }

      for (const name of ALL_MOD_NAMES) {
        const dst = join(modsDir, name);
        if (existsSync(dst)) {
          mkdirSync(rollbackModsDir, { recursive: true });
          const backup = join(rollbackModsDir, name);
          cpSync(dst, backup, { recursive: true });
          rollbackActions.push(() => {
            rmSync(dst, { recursive: true, force: true });
            cpSync(backup, dst, { recursive: true });
          });
          rmSync(dst, { recursive: true, force: true });
        } else {
          rollbackActions.push(() => rmSync(dst, { recursive: true, force: true }));
        }
        cpSync(join(stagedModsDir, name), dst, { recursive: true });
        log(`installed mods/${name}`);
      }

      if (existsSync(layoutPath)) {
        mkdirSync(rollbackRoot, { recursive: true });
        const layoutBackup = join(rollbackRoot, `${LAYOUT_NAME}.json`);
        copyFileSync(layoutPath, layoutBackup);
        rollbackActions.push(() => copyFileSync(layoutBackup, layoutPath));
      } else {
        rollbackActions.push(() => rmSync(layoutPath, { force: true }));
      }
      writeFileSync(layoutPath, JSON.stringify(layout, null, 2) + "\n");
      log(`wrote layouts/${LAYOUT_NAME}.json`);

      if (mergedKeys.changed) {
        if (hadKeysFile) {
          mkdirSync(rollbackRoot, { recursive: true });
          const keysRollbackCopy = join(rollbackRoot, "keys.json");
          copyFileSync(keysPath, keysRollbackCopy);
          const stamp = new Date().toISOString().replace(/[:.]/g, "-");
          const createdBackup = join(targetHome, `keys.json.bak-${stamp}`);
          keysBackup = createdBackup;
          rollbackActions.push(() => rmSync(createdBackup, { force: true }));
          copyFileSync(keysPath, createdBackup);
          log(`backed up keys.json to ${createdBackup}`);
          rollbackActions.push(() => copyFileSync(keysRollbackCopy, keysPath));
        } else {
          rollbackActions.push(() => rmSync(keysPath, { force: true }));
        }
        writeFileSync(keysPath, JSON.stringify(mergedKeys.keys, null, 2) + "\n");
        log(`updated keys.json (${mergedKeys.added.length} bindings added)`);
      }
    } catch (err) {
      for (let i = rollbackActions.length - 1; i >= 0; i--) {
        try {
          rollbackActions[i]();
        } catch {
          // Best-effort restore; preserve original commit error.
        }
      }
      throw err;
    }

    for (const excluded of EXCLUDED_MODS) {
      const excludedPath = join(modsDir, excluded);
      if (existsSync(excludedPath)) {
        emitWarning(`Excluded mod "${excluded}" already exists at ${excludedPath} (left untouched).`);
      }
    }

    let switched = false;
    try {
      herdr("do", "layout.switch", JSON.stringify({ name: LAYOUT_NAME }));
      switched = true;
    } catch {
      emitWarning(
        `Layout "${LAYOUT_NAME}" was installed, but could not switch automatically (Herdr may not be running). Switch later with Cmd+Shift+L or: herdr-app do layout.switch '{"name":"${LAYOUT_NAME}"}'`,
      );
    }

    if (!hasTool("rg")) {
      emitWarning('Optional tool "rg" (ripgrep) not found on PATH; needed by project-search and go-to-file.');
    }
    if (!hasTool("gh")) {
      emitWarning('Optional tool "gh" (GitHub CLI) not found on PATH; optional for GitHub PRs/CI in git-panel.');
    }

    return {
      layout: LAYOUT_NAME,
      mods: [...ALL_MOD_NAMES],
      keysChanged: mergedKeys.changed,
      keysBackup,
      switched,
      warnings,
    };
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}
