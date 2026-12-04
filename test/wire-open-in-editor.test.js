// The patches and layout transform the open-in-editor hook applies to Herdr 0.1.20's
// sheet-side mod (cloned as my-sheet-side) and main layout (cloned as my-main).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import wire, {
  SHEET_SIDE,
  applyPatches,
  menusPatches,
  spacesPatches,
  withSpacesMod,
} from "../scripts/wire/open-in-editor.mjs";

// Herdr 0.1.20's mods/sheet-side/menus.js, trimmed to the lines the hook patches.
const MENUS_FIXTURE = `import { div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { closeOverlay, exec, keys, machines, openOverlay, panes, props, run, setShared, shared, spaces, window } from "herdr";
import { coreMachines, DEFAULT_COLOR, PALETTE, markFill, place } from "./spaces.js";

export function icon(name, size) {
  return svg(\`mods/workspace-chrome/\${name}.svg\`).size(size).flex_none();
}

export class SidebarMenu {
  spaceItems() {
    const { space: id } = this.options;
    const command = (label, icon, name) => ({ label, icon, hint: "", action: () => {
      closeOverlay(props().overlay);
      run(name, { id });
    } });
    const worktree = (label, action) => ({ label, icon: "git-branch", action: () => {
      closeOverlay(props().overlay);
      openOverlay({ mod: "worktree", kind: "dialog",
        ...(action === "open" ? { width: 560, height: 480 } : { width: 440, height: 260 }),
        props: { space: id, action } });
    } });
    return [
      command("Rename", "square-pen", "space.rename"),
      ...(this.git ? [worktree("New worktree", "new"), worktree("Open worktree", "open")] : []),
      ...(this.git === "linked" ? [worktree("Remove worktree", "remove")] : []),
      { label: "Color", icon: "circle-check", action: () => { this.colors = !this.colors; this.colorAt = -1; } },
      { ...command("Close", "x", "space.close"), separated: true },
    ];
  }

  render(t) {
    const menu = this.spaceItems();
    return v_flex()
      .children(menu.flatMap((item, i) => {
        const row = h_flex().id(\`menu-item-\${i}\`)
          .child(icon(item.icon, 14).text_color(t.muted))
          .child(div().flex_1().truncate().child(item.label));
        return [row];
      }));
  }
}
`;

// Herdr 0.1.20's mods/sheet-side/spaces.js, trimmed to the space menu opener.
const SPACES_FIXTURE = `import { openOverlay } from "herdr";

export class SpaceList {
  menu(w) {
    openOverlay({ mod: "sheet-side", kind: "popup", width: 216, height: 260, props: { menu: "space", space: w.id } });
  }
}
`;

// Herdr 0.1.20's layouts/main.json, trimmed to the sidebar and work tree.
const LAYOUT_FIXTURE = {
  id: "root",
  type: "row",
  children: [
    {
      id: "sidebar",
      type: "column",
      children: [
        { id: "sidebar-top", type: "block", content: { mod: "sheet-side", props: { part: "top" } } },
        {
          id: "sidebar-lists",
          type: "column",
          children: [
            { id: "spaces", type: "block", content: { mod: "sheet-side", props: { part: "spaces" } } },
            { id: "agents", type: "block", content: { mod: "sheet-side", props: { part: "agents" } } },
          ],
        },
        { id: "sidebar-footer", type: "block", content: { mod: "sheet-side", props: { part: "foot" } } },
      ],
    },
    { id: "work", type: "column", children: [] },
  ],
};

function findNode(node, id) {
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
}

function tryRead(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

function assertValidJs(source, prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  try {
    const file = join(dir, "out.mjs");
    writeFileSync(file, source);
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const INSTALLED_MENUS = join(homedir(), ".config", "herdr-app", "mods", "sheet-side", "menus.js");
const INSTALLED_SPACES = join(homedir(), ".config", "herdr-app", "mods", "sheet-side", "spaces.js");
const INSTALLED_LAYOUT = join(homedir(), ".config", "herdr-app", "layouts", "main.json");
const fileManager = { darwin: "Finder", win32: "Explorer" }[process.platform];

test("menusPatches adds editor and file-manager items before Close and renders path icons", () => {
  const out = applyPatches(MENUS_FIXTURE, menusPatches({ fileManager: "Finder" }));
  assert.match(out, /icon: `mods\/open-in-editor\/\$\{editor\}\.svg`/);
  assert.match(out, /openOverlay\(\{ mod: "open-in-editor", kind: "dialog", width: 460, height: 112, props: \{ editor, space: id \} \}\)/);
  assert.match(out, /closeOverlay\(props\(\)\.overlay\)/);
  assert.match(out, /Open in VS Code/);
  assert.match(out, /Open in WebStorm/);
  assert.match(out, /Open in Finder/);
  assert.ok(out.indexOf("Open in VS Code") < out.indexOf("Open in WebStorm"));
  assert.ok(out.indexOf("Open in WebStorm") < out.indexOf("Open in Finder"));
  assert.ok(out.indexOf("Open in Finder") < out.indexOf('command("Close", "x", "space.close")'));
  assert.match(out, /svg\(item\.icon\)\.size\(14\)\.flex_none\(\)/);
  assert.match(out, /icon\(item\.icon, 14\)/);
  assertValidJs(out, "my-sheet-side-menus-");
});

test("menusPatches omits file-manager item when fileManager is unset", () => {
  const out = applyPatches(MENUS_FIXTURE, menusPatches({}));
  assert.match(out, /Open in VS Code/);
  assert.match(out, /Open in WebStorm/);
  assert.doesNotMatch(out, /Open in Finder|Open in Explorer|"finder"/);
  assertValidJs(out, "my-sheet-side-menus-linux-");
});

test("menusPatches is idempotent and reports missing anchors", () => {
  const once = applyPatches(MENUS_FIXTURE, menusPatches({ fileManager: "Explorer" }));
  const twice = applyPatches(once, menusPatches({ fileManager: "Explorer" }));
  assert.equal(twice, once);

  const brokenClose = MENUS_FIXTURE.replace("space.close", "space.close.changed");
  assert.throws(() => applyPatches(brokenClose, menusPatches({ fileManager: "Finder" })), /anchor not found/);

  const brokenIcon = MENUS_FIXTURE.replace("icon(item.icon, 14)", "icon(item.icon, 16)");
  assert.throws(() => applyPatches(brokenIcon, menusPatches({ fileManager: "Finder" })), /anchor not found/);
});

test("spacesPatches raises popup height and targets my-sheet-side for both shipped and cloned sources", () => {
  const shippedMac = applyPatches(SPACES_FIXTURE, spacesPatches({ fileManager: "Finder" }));
  assert.match(shippedMac, /mod: "my-sheet-side", kind: "popup", width: 216, height: 400, props: \{ menu: "space"/);
  assertValidJs(shippedMac, "my-sheet-side-spaces-");

  const shippedLinux = applyPatches(SPACES_FIXTURE, spacesPatches({}));
  assert.match(shippedLinux, /mod: "my-sheet-side", kind: "popup", width: 216, height: 368, props: \{ menu: "space"/);

  const cloned = SPACES_FIXTURE.replace('mod: "sheet-side"', `mod: "${SHEET_SIDE}"`);
  const clonedMac = applyPatches(cloned, spacesPatches({ fileManager: "Finder" }));
  assert.equal(clonedMac, shippedMac);

  const clonedLinux = applyPatches(cloned, spacesPatches({}));
  assert.equal(clonedLinux, shippedLinux);
});

test("spacesPatches is idempotent and reports missing anchors", () => {
  const once = applyPatches(SPACES_FIXTURE, spacesPatches({ fileManager: "Finder" }));
  const twice = applyPatches(once, spacesPatches({ fileManager: "Finder" }));
  assert.equal(twice, once);

  const brokenHeight = SPACES_FIXTURE.replace("height: 260", "height: 300");
  assert.throws(() => applyPatches(brokenHeight, spacesPatches({ fileManager: "Finder" })), /anchor not found/);

  const brokenWidth = SPACES_FIXTURE.replace("width: 216", "width: 240");
  assert.throws(() => applyPatches(brokenWidth, spacesPatches({ fileManager: "Finder" })), /anchor not found/);
});

test("withSpacesMod switches only id: spaces and leaves other sheet-side blocks untouched", () => {
  const snapshot = structuredClone(LAYOUT_FIXTURE);
  const next = withSpacesMod(LAYOUT_FIXTURE, "my-main.json");
  assert.deepEqual(LAYOUT_FIXTURE, snapshot, "input layout must not be mutated");
  assert.equal(findNode(next, "spaces").content.mod, SHEET_SIDE);
  assert.equal(findNode(next, "sidebar-top").content.mod, "sheet-side");
  assert.equal(findNode(next, "agents").content.mod, "sheet-side");
  assert.equal(findNode(next, "sidebar-footer").content.mod, "sheet-side");
  assert.equal(withSpacesMod(next, "my-main.json"), null, "second call must be a no-op");
});

test("withSpacesMod throws naming the file when id: spaces is missing or unexpected", () => {
  const noSpaces = { id: "root", type: "row", children: [] };
  assert.throws(() => withSpacesMod(noSpaces, "/tmp/my-main.json"), /\/tmp\/my-main\.json/);

  const wrongMod = structuredClone(LAYOUT_FIXTURE);
  findNode(wrongMod, "spaces").content.mod = "spaces";
  assert.throws(() => withSpacesMod(wrongMod, "/tmp/legacy.json"), /\/tmp\/legacy\.json/);
});

test("wire clones sheet-side, patches menus/spaces/layout, and returns my-sheet-side check", () => {
  const home = mkdtempSync(join(tmpdir(), "herdr-home-"));
  const calls = [];
  const herdr = (...args) => {
    calls.push(args);
    if (args[0] === "do" && args[1] === "mod.clone") {
      const { as } = JSON.parse(args[2]);
      mkdirSync(join(home, "mods", as), { recursive: true });
      writeFileSync(join(home, "mods", as, "menus.js"), MENUS_FIXTURE);
      writeFileSync(join(home, "mods", as, "spaces.js"), SPACES_FIXTURE.replace('mod: "sheet-side"', `mod: "${as}"`));
    }
    if (args[0] === "do" && args[1] === "layout.clone") {
      const { as } = JSON.parse(args[2]);
      mkdirSync(join(home, "layouts"), { recursive: true });
      writeFileSync(join(home, "layouts", `${as}.json`), JSON.stringify(LAYOUT_FIXTURE, null, 2) + "\n");
    }
  };
  const patch = (file, marker, from, to) => {
    const text = readFileSync(file, "utf8");
    if (text.includes(marker)) return;
    if (!text.includes(from)) throw new Error(`${file}: anchor not found:\n${from}`);
    writeFileSync(file, text.replace(from, to));
  };
  try {
    const result = wire({ home, herdr, patch });
    assert.deepEqual(result.checks, [SHEET_SIDE]);
    assert.match(result.note, /my-main/);
    assert.ok(calls.some((c) => c[1] === "mod.clone" && JSON.parse(c[2]).name === "sheet-side" && JSON.parse(c[2]).as === SHEET_SIDE));
    assert.ok(calls.some((c) => c[1] === "layout.switch" && JSON.parse(c[2]).name === "my-main"));

    const layout = JSON.parse(readFileSync(join(home, "layouts", "my-main.json"), "utf8"));
    assert.equal(findNode(layout, "spaces").content.mod, SHEET_SIDE);
    assert.equal(findNode(layout, "sidebar-top").content.mod, "sheet-side");
    assert.equal(findNode(layout, "agents").content.mod, "sheet-side");
    assert.equal(findNode(layout, "sidebar-footer").content.mod, "sheet-side");

    // Running wire a second time is safe and does not clone again.
    calls.length = 0;
    const second = wire({ home, herdr, patch });
    assert.deepEqual(second.checks, [SHEET_SIDE]);
    assert.ok(!calls.some((c) => c[1] === "mod.clone" || c[1] === "layout.clone"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

const installedMenus = tryRead(INSTALLED_MENUS);
const installedSpaces = tryRead(INSTALLED_SPACES);
const installedLayout = tryRead(INSTALLED_LAYOUT);

test("patches apply cleanly and idempotently to installed sheet-side mod", { skip: !installedMenus || !installedSpaces }, () => {
  const menusOnce = applyPatches(installedMenus, menusPatches({ fileManager }));
  assert.match(menusOnce, /Open in VS Code/);
  assert.match(menusOnce, /Open in WebStorm/);
  if (fileManager) assert.match(menusOnce, new RegExp(`Open in ${fileManager}`));
  assert.equal(applyPatches(menusOnce, menusPatches({ fileManager })), menusOnce);
  assertValidJs(menusOnce, "installed-menus-");

  const spacesOnce = applyPatches(installedSpaces, spacesPatches({ fileManager }));
  assert.match(spacesOnce, new RegExp(`mod: "${SHEET_SIDE}", kind: "popup", width: 216, height: ${fileManager ? 400 : 368},`));
  assert.equal(applyPatches(spacesOnce, spacesPatches({ fileManager })), spacesOnce);
  assertValidJs(spacesOnce, "installed-spaces-");
});

test("withSpacesMod applies cleanly to installed main layout", { skip: !installedLayout }, () => {
  const layout = JSON.parse(installedLayout);
  const next = withSpacesMod(layout, INSTALLED_LAYOUT);
  assert.equal(findNode(next, "spaces").content.mod, SHEET_SIDE);
  assert.equal(findNode(next, "sidebar-top").content.mod, "sheet-side");
  assert.equal(findNode(next, "agents").content.mod, "sheet-side");
  assert.equal(findNode(next, "sidebar-footer").content.mod, "sheet-side");
  assert.equal(withSpacesMod(next, INSTALLED_LAYOUT), null);
});
