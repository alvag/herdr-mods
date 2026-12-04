// End-to-end tests for the portable Power Tools installer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import {
  ALL_MOD_NAMES,
  EXCLUDED_GLOBAL_KEYS,
  EXTERNAL_MODS,
  LAYOUT_NAME,
  POWERTOOLS_MODS,
  POWERTOOLS_REPO,
} from "../scripts/powertools/config.mjs";
import { buildCloneArgs, installPowertools } from "../scripts/powertools/install.mjs";

const SPACES_MAIN_FIXTURE = `import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, panes, agents, run, shared, home } from "herdr";
import * as model from "./model.js";
import * as names from "./names.js";
import { lettersOn, markFill } from "./colors.js";

const EMOJI = /^a/u;
function spaceAvatar(name) {
  return EMOJI.exec(name)?.[0] ?? ([...name][0]?.toUpperCase() ?? "?");
}

const SIDE_MIN = 48;
const INDENT = 14;

export default class Spaces extends View {
  // What a space's place in the folders is remembered by: its repo, else its folder; nothing at home.
  // \`loc\`: its spaceLocations() entry.
  projectKey(w, loc) {
    const k = loc.key;
    const g = this.git[k];
    if (g) return \`repo:\${g.repo}\`;
    return null;
  }

  arrange() {
    const sp = spaces();
    const loc = (w) => ({ key: w.id, cwd: w.folder });
    const list = sp.map((w, i) => ({ w, i, g: this.git[loc(w).key] ?? null }));
    const byId = new Map(list.map((r) => [r.w.id, r]));
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => Boolean(r.g?.linked && mains.has(r.g.repo));
    const keys = {};
    for (const r of list) keys[r.w.id] = this.projectKey(r.w, loc(r.w));
    this.keys = keys;
    this.stackMap = {};
    for (const r of list) this.stackMap[r.w.id] = this.stacksOf(r.w, r.g?.top ?? loc(r.w).cwd);

    const m = model.load();
    return { m, byId, nested };
  }

  row({ w, g, tree }, t, at) {
    const on = w.active, d = this.drag, o = this.over;
    const letters = lettersOn(), fill = markFill(t, (shared("space.colors") ?? {})[w.id], letters);
    const sessions = 0, urgent = "idle", label = names.space(w.name), emoji = null;
    return v_flex()
      .when(Boolean(o) && d?.kind === "space" && d.id === at.node, (el) => el.opacity(0.5))
      .on_mouse_down("left", () => {
        // A worktree row stays under its repo's space: it's clicked, never dragged.
        this.drag = { kind: "space", id: at.node, kids: at.kids, fixed: Boolean(tree), row: w.id, on: w.machine ?? null };
        this.over = null;
      })
      .child(
        h_flex()
          .when(!tree && letters, el => el.child(div().relative().size(18).flex_none()
            .child(this.letterMark(label, fill))
            .when(sessions > 0, el => el.child(this.sessionBadge(sessions, urgent, on, t)))))
          .when(!tree && !letters, el => el.child(this.dotMark(emoji, fill, sessions > 0 ? this.sessionBadge(sessions, urgent, on, t, "dot") : null)))
          .child(div().min_w(SIDE_MIN).child(label)),
      );
  }
}
`;

const SPACES_MENU_FIXTURE = `import * as model from "./model.js";

export default function rows(p) {
  const tg = p.target ?? {};
  const m = model.load();
  const fake = null;
  const at = model.folderOf(m, tg.id);
  const opts = { kids: tg.kids ?? [], keys: p.keys ?? {} };
  const move = (dest) => () => dest;
  const naming = (x) => x;
  return [
      // A worktree space drawn under its repo's goes where that one goes.
      ...(tg.nested ? [] : [
        { section: "Move to", rule: true },
        ...model.foldersOn(m, model.machineOf(tg.id)).filter((f) => f.id !== at?.id).map((f) => ({ key: f.id, label: fake?.get(f.id) ?? f.name, icon: "folder", many: true, act: move({ folder: f.id }) })),
        ...(at ? [{ label: "Out of folder", icon: "minus", act: move({ folder: null, after: at.id }) }] : []),
        { label: "New folder…", icon: "folder-plus", act: () => naming({ title: "New folder", around: tg.id, ...opts }) },
      ]),
  ];
}
`;

const TABS_NAMES_FIXTURE = `import { View } from "gpui-kit";
import { h_flex } from "gpui-base";
import { findNode } from "./sidebar.js";

const TOOL_WIDTH = { editor: 71, files: 64, search: 78, git: 54, changes: 86 };

export default class Tabs extends View {
  render(cx) {
    const space = null, panel = null, body = null, selected = null, allPanes = [];
    const enabled = ["files", "changes"];
    const search = findNode(body, "search")?.content?.mod === "project-search";
    const git = findNode(body, "changes")?.content?.mod === "git-panel";
    const editor = Boolean(this.hasEditor && selected);
    const editorOpen = editor && allPanes.some(p => p.tab === selected && p.mod === "file-editor");
    const tools = [
      editor && "editor",
      enabled.includes("files") && "files",
      search && "search",
      enabled.includes("changes") && (git ? "git" : "changes"),
    ].filter(Boolean);
    const panelIcons = true;
    const panelButton = (id, label, icon) => ({ id, label, icon });
    this.syncPanel(space, panel, body, enabled, cx);
    return h_flex()
      .child(h_flex()
        .when(panelIcons && enabled.includes("changes"), el => el.child(panelButton("changes", git ? "Git" : "Changes", "mods/changes/changes.svg"))));
  }
}
`;

const UPSTREAM_LAYOUT_FIXTURE = {
  id: "root",
  title: "Power Tools",
  type: "row",
  children: [
    {
      id: "sidebar",
      type: "column",
      children: [
        { id: "sidebar-top", type: "block", content: { mod: "side-names", props: { part: "top" } } },
        { id: "usage-side", type: "block", content: { mod: "agent-usage" } },
        { id: "sidebar-footer", type: "block", content: { mod: "side-names", props: { part: "foot" } } },
      ],
    },
    {
      id: "work",
      type: "column",
      children: [
        {
          id: "panel",
          type: "column",
          children: [
            {
              id: "panel-body",
              type: "stack",
              active: "files",
              children: [
                { id: "files", type: "block", content: { mod: "file-explorer" } },
                { id: "changes", type: "block", content: { mod: "git-panel" } },
                { id: "search", type: "block", content: { mod: "project-search" } },
              ],
            },
          ],
        },
        {
          id: "status-row",
          type: "row",
          children: [
            { id: "status", type: "block", content: { mod: "hide-names" }, size: { weight: 1 } },
            { id: "spotify-status", type: "block", content: { mod: "spotify-mini" }, size: { px: 32 } },
            { id: "back-forward", type: "block", content: { mod: "back-and-forward" }, size: { px: 76 } },
          ],
        },
      ],
    },
  ],
  link_handlers: ["editor-links"],
  toast: "toast-names",
};

const UPSTREAM_KEYS_FIXTURE = {
  global: {
    "cmd-o": "mod.open:go-to-file",
    "cmd-shift-e": "tabs-names.toggle-editor",
    "cmd-shift-h": "hide-names.toggle",
    "cmd-shift-u": "agent-usage.toggle",
    "ctrl-cmd-m": "mod.open:spotify-mini",
    "ctrl-cmd-p": "spotify-mini.toggle",
    "ctrl-cmd-left": "spotify-mini.previous",
    "ctrl-cmd-right": "spotify-mini.next",
    "ctrl-cmd-up": "spotify-mini.louder",
    "ctrl-cmd-down": "spotify-mini.quieter",
    "ctrl-cmd-l": "spotify-mini.like",
  },
  "mod:file-editor": {
    "cmd-s": "file-editor.save",
  },
};

function makeStubFetcher({ breakSpacesMain = false, crlf = false, fetched = [] } = {}) {
  const format = (text) => (crlf ? text.replace(/\r?\n/g, "\r\n") : text);
  return (repo, destDir) => {
    fetched.push(repo);
    mkdirSync(destDir, { recursive: true });
    if (repo === POWERTOOLS_REPO) {
      for (const mod of POWERTOOLS_MODS) {
        const modDir = join(destDir, mod.sourcePath);
        mkdirSync(modDir, { recursive: true });
        if (mod.name === "spaces-sidebar") {
          const mainSource = breakSpacesMain
            ? SPACES_MAIN_FIXTURE.replace("fixed: Boolean(tree)", "fixed: true")
            : SPACES_MAIN_FIXTURE;
          writeFileSync(join(modDir, "main.js"), format(mainSource));
          writeFileSync(join(modDir, "menu.js"), format(SPACES_MENU_FIXTURE));
        } else if (mod.name === "tabs-names") {
          writeFileSync(join(modDir, "main.js"), format(TABS_NAMES_FIXTURE));
        } else {
          writeFileSync(join(modDir, "main.js"), `// ${mod.name}\nexport default {};\n`);
        }
      }
      mkdirSync(join(destDir, "layouts"), { recursive: true });
      writeFileSync(
        join(destDir, "layouts", "herdr-powertools.json"),
        JSON.stringify(UPSTREAM_LAYOUT_FIXTURE, null, 2) + "\n",
      );
      writeFileSync(
        join(destDir, "keys.json"),
        JSON.stringify(UPSTREAM_KEYS_FIXTURE, null, 2) + "\n",
      );
      return;
    }

    const externalsForRepo = EXTERNAL_MODS.filter((m) => m.repo === repo);
    assert.ok(externalsForRepo.length > 0, `unexpected repo requested: ${repo}`);
    for (const mod of externalsForRepo) {
      const modDir = join(destDir, mod.sourcePath);
      mkdirSync(modDir, { recursive: true });
      writeFileSync(join(modDir, "main.js"), `// external ${mod.name}\nexport default {};\n`);
    }
  };
}

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
}

test("fresh home install creates dirs, copies 18 mods, applies patches, writes layout and keys, checks and switches", () => {
  const home = mkdtempSync(join(tmpdir(), "herdr-pt-fresh-"));
  try {
    const fetched = [];
    const herdrCalls = [];
    const logs = [];
    const warnings = [];

    const result = installPowertools({
      home,
      fetchRepo: makeStubFetcher({ fetched }),
      herdr: (...args) => {
        if (args[0] === "check") {
          assert.equal(existsSync(join(home, "mods")), false, "check must run before writing mods");
          assert.equal(existsSync(join(home, "layouts")), false, "check must run before writing layouts");
          assert.equal(existsSync(join(home, "keys.json")), false, "check must run before writing keys.json");
        }
        herdrCalls.push(args);
      },
      hasTool: () => true,
      log: (m) => logs.push(m),
      warn: (m) => warnings.push(m),
    });

    assert.equal(fetched.length, 5);
    assert.ok(fetched.includes("nozikov/herdr-usage-limits"));
    assert.equal(result.layout, LAYOUT_NAME);
    assert.deepEqual(result.mods, ALL_MOD_NAMES);
    assert.equal(result.keysChanged, true);
    assert.equal(result.keysBackup, null);
    assert.equal(result.switched, true);
    assert.deepEqual(result.warnings, []);
    assert.deepEqual(warnings, []);

    for (const name of ALL_MOD_NAMES) {
      assert.ok(existsSync(join(home, "mods", name, "main.js")), `missing installed mod ${name}`);
    }
    assert.match(readFileSync(join(home, "mods", "usage-limits", "main.js"), "utf8"), /external usage-limits/);
    assert.equal(existsSync(join(home, "mods", "agent-usage")), false);

    const spacesMain = readFileSync(join(home, "mods", "spaces-sidebar", "main.js"), "utf8");
    assert.match(spacesMain, /function repoBadge\(name\)/);
    assert.match(spacesMain, /fixed: false/);

    const spacesMenu = readFileSync(join(home, "mods", "spaces-sidebar", "menu.js"), "utf8");
    assert.doesNotMatch(spacesMenu, /tg\.nested \? \[\]/);

    const tabsMain = readFileSync(join(home, "mods", "tabs-names", "main.js"), "utf8");
    assert.match(tabsMain, /review: 76/);
    assert.match(tabsMain, /panelButton\("reviewer", "Review", "mods\/reviewer\/comment\.svg"\)/);

    const layoutPath = join(home, "layouts", `${LAYOUT_NAME}.json`);
    const layout = JSON.parse(readFileSync(layoutPath, "utf8"));
    assert.equal("toast" in layout, false);
    assert.equal(findNode(layout, "sidebar-top").content.mod, "sheet-side");
    assert.equal(findNode(layout, "sidebar-footer").content.mod, "sheet-side");
    assert.ok(!findNode(layout, "sidebar").children.some((c) => c.id === "usage-side"));
    assert.equal(findNode(layout, "status").content.mod, "workspace-status");
    const statusRow = findNode(layout, "status-row");
    assert.ok(!statusRow.children.some((c) => c.id === "spotify-status"));
    const statusIdx = statusRow.children.findIndex((c) => c.id === "status");
    assert.deepEqual(statusRow.children[statusIdx + 1], {
      id: "usage-limits",
      type: "block",
      content: { mod: "usage-limits" },
      size: { weight: 2.2 },
      min: 130,
    });
    assert.ok(findNode(layout, "panel-body").children.some((c) => c.id === "reviewer"));
    assert.ok(layout.children.some((c) => c.id === "desktop-notifications" && c.size?.px === 0));
    assert.deepEqual(layout.link_handlers, ["image-viewer", "editor-links"]);

    const keys = JSON.parse(readFileSync(join(home, "keys.json"), "utf8"));
    assert.equal(keys.global["cmd-o"], "mod.open:go-to-file");
    assert.equal(keys.global["cmd-shift-e"], "tabs-names.toggle-editor");
    assert.equal(Object.hasOwn(keys.global, "cmd-shift-u"), false);
    for (const excluded of EXCLUDED_GLOBAL_KEYS) {
      assert.equal(Object.hasOwn(keys.global, excluded), false);
    }
    assert.equal(keys["mod:file-editor"]["cmd-s"], "file-editor.save");
    assert.equal(readdirSync(home).filter((f) => f.startsWith("keys.json.bak-")).length, 0);

    const checkCalls = herdrCalls.filter((c) => c[0] === "check");
    assert.equal(checkCalls.length, 18);
    assert.deepEqual(
      checkCalls.map((c) => basename(c[1])),
      ALL_MOD_NAMES,
    );
    assert.ok(checkCalls.every((c) => !c[1].startsWith(home)));
    assert.deepEqual(herdrCalls.at(-1), ["do", "layout.switch", JSON.stringify({ name: LAYOUT_NAME })]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("existing home cleans stale files, preserves user mods and layouts, warns on excluded mods, and backs up keys.json", () => {
  const home = mkdtempSync(join(tmpdir(), "herdr-pt-existing-"));
  try {
    mkdirSync(join(home, "mods", "git-panel"), { recursive: true });
    writeFileSync(join(home, "mods", "git-panel", "stale.js"), "// old file\n");
    mkdirSync(join(home, "mods", "my-custom"), { recursive: true });
    writeFileSync(join(home, "mods", "my-custom", "main.js"), "// user custom\n");
    mkdirSync(join(home, "mods", "spotify-mini"), { recursive: true });
    writeFileSync(join(home, "mods", "spotify-mini", "main.js"), "// pre-existing excluded\n");
    mkdirSync(join(home, "mods", "agent-usage"), { recursive: true });
    writeFileSync(join(home, "mods", "agent-usage", "main.js"), "// pre-existing agent-usage\n");
    mkdirSync(join(home, "layouts"), { recursive: true });
    writeFileSync(join(home, "layouts", "my-main.json"), JSON.stringify({ id: "my-main" }) + "\n");

    const originalKeys = {
      global: {
        "cmd-o": "user.custom-open",
        "cmd-t": "tab.new",
      },
    };
    const originalKeysRaw = JSON.stringify(originalKeys, null, 2) + "\n";
    writeFileSync(join(home, "keys.json"), originalKeysRaw);

    const warnings = [];
    const result = installPowertools({
      home,
      fetchRepo: makeStubFetcher(),
      herdr: () => {},
      hasTool: () => true,
      log: () => {},
      warn: (m) => warnings.push(m),
    });

    assert.equal(existsSync(join(home, "mods", "git-panel", "stale.js")), false);
    assert.ok(existsSync(join(home, "mods", "git-panel", "main.js")));
    assert.equal(readFileSync(join(home, "mods", "my-custom", "main.js"), "utf8"), "// user custom\n");
    assert.equal(readFileSync(join(home, "mods", "spotify-mini", "main.js"), "utf8"), "// pre-existing excluded\n");
    assert.equal(readFileSync(join(home, "mods", "agent-usage", "main.js"), "utf8"), "// pre-existing agent-usage\n");
    assert.equal(readFileSync(join(home, "layouts", "my-main.json"), "utf8"), JSON.stringify({ id: "my-main" }) + "\n");

    assert.ok(warnings.some((w) => w.includes("spotify-mini")));
    assert.ok(warnings.some((w) => w.includes("agent-usage")));
    assert.equal(result.keysChanged, true);
    assert.ok(result.keysBackup && existsSync(result.keysBackup));
    assert.equal(readFileSync(result.keysBackup, "utf8"), originalKeysRaw);

    const mergedKeys = JSON.parse(readFileSync(join(home, "keys.json"), "utf8"));
    assert.equal(mergedKeys.global["cmd-o"], "user.custom-open");
    assert.equal(mergedKeys.global["cmd-t"], "tab.new");
    assert.equal(mergedKeys.global["cmd-shift-e"], "tabs-names.toggle-editor");
    assert.equal(mergedKeys["mod:file-editor"]["cmd-s"], "file-editor.save");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("idempotent re-run does not create a second keys.json backup when keys are unchanged", () => {
  const home = mkdtempSync(join(tmpdir(), "herdr-pt-idem-"));
  try {
    writeFileSync(join(home, "keys.json"), JSON.stringify({ global: { "cmd-t": "tab.new" } }) + "\n");
    const first = installPowertools({
      home,
      fetchRepo: makeStubFetcher(),
      herdr: () => {},
      hasTool: () => true,
      log: () => {},
      warn: () => {},
    });
    assert.equal(first.keysChanged, true);
    assert.ok(first.keysBackup);
    const backupsAfterFirst = readdirSync(home).filter((f) => f.startsWith("keys.json.bak-"));
    assert.equal(backupsAfterFirst.length, 1);

    const second = installPowertools({
      home,
      fetchRepo: makeStubFetcher(),
      herdr: () => {},
      hasTool: () => true,
      log: () => {},
      warn: () => {},
    });
    assert.equal(second.keysChanged, false);
    assert.equal(second.keysBackup, null);
    const backupsAfterSecond = readdirSync(home).filter((f) => f.startsWith("keys.json.bak-"));
    assert.deepEqual(backupsAfterSecond, backupsAfterFirst);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("atomicity: patch failure throws and leaves existing home completely untouched", () => {
  const home = mkdtempSync(join(tmpdir(), "herdr-pt-atomic-"));
  try {
    mkdirSync(join(home, "mods", "spaces-sidebar"), { recursive: true });
    writeFileSync(join(home, "mods", "spaces-sidebar", "main.js"), "// original spaces-sidebar\n");
    mkdirSync(join(home, "layouts"), { recursive: true });
    writeFileSync(join(home, "layouts", `${LAYOUT_NAME}.json`), '{"preserved":true}\n');
    writeFileSync(join(home, "keys.json"), '{"global":{"cmd-k":"keep"}}\n');

    const herdrCalls = [];
    assert.throws(
      () =>
        installPowertools({
          home,
          fetchRepo: makeStubFetcher({ breakSpacesMain: true }),
          herdr: (...args) => herdrCalls.push(args),
          hasTool: () => true,
          log: () => {},
          warn: () => {},
        }),
      /spaces-sidebar\/main\.js.*anchor not found/,
    );

    assert.deepEqual(herdrCalls, []);
    assert.deepEqual(readdirSync(join(home, "mods")), ["spaces-sidebar"]);
    assert.equal(readFileSync(join(home, "mods", "spaces-sidebar", "main.js"), "utf8"), "// original spaces-sidebar\n");
    assert.equal(readFileSync(join(home, "layouts", `${LAYOUT_NAME}.json`), "utf8"), '{"preserved":true}\n');
    assert.equal(readFileSync(join(home, "keys.json"), "utf8"), '{"global":{"cmd-k":"keep"}}\n');
    assert.equal(readdirSync(home).filter((f) => f.startsWith("keys.json.bak-")).length, 0);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("atomicity: corrupt existing keys.json throws and leaves home untouched", () => {
  const home = mkdtempSync(join(tmpdir(), "herdr-pt-corrupt-keys-"));
  try {
    writeFileSync(join(home, "keys.json"), "{not-valid-json");
    assert.throws(
      () =>
        installPowertools({
          home,
          fetchRepo: makeStubFetcher(),
          herdr: () => {},
          hasTool: () => true,
          log: () => {},
          warn: () => {},
        }),
      /Invalid JSON/,
    );
    assert.deepEqual(readdirSync(home), ["keys.json"]);
    assert.equal(readFileSync(join(home, "keys.json"), "utf8"), "{not-valid-json");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("atomicity: herdr check failure throws and leaves existing home completely untouched", () => {
  const home = mkdtempSync(join(tmpdir(), "herdr-pt-check-fail-"));
  try {
    mkdirSync(join(home, "mods", "spaces-sidebar"), { recursive: true });
    writeFileSync(join(home, "mods", "spaces-sidebar", "main.js"), "// original spaces-sidebar\n");
    mkdirSync(join(home, "layouts"), { recursive: true });
    writeFileSync(join(home, "layouts", `${LAYOUT_NAME}.json`), '{"preserved":true}\n');
    writeFileSync(join(home, "keys.json"), '{"global":{"cmd-k":"keep"}}\n');

    assert.throws(
      () =>
        installPowertools({
          home,
          fetchRepo: makeStubFetcher(),
          herdr: (...args) => {
            if (args[0] === "check" && basename(args[1]) === "git-panel") {
              throw new Error("herdr-app check failed for git-panel");
            }
          },
          hasTool: () => true,
          log: () => {},
          warn: () => {},
        }),
      /herdr-app check failed for git-panel/,
    );

    assert.deepEqual(readdirSync(join(home, "mods")), ["spaces-sidebar"]);
    assert.equal(readFileSync(join(home, "mods", "spaces-sidebar", "main.js"), "utf8"), "// original spaces-sidebar\n");
    assert.equal(readFileSync(join(home, "layouts", `${LAYOUT_NAME}.json`), "utf8"), '{"preserved":true}\n');
    assert.equal(readFileSync(join(home, "keys.json"), "utf8"), '{"global":{"cmd-k":"keep"}}\n');
    assert.equal(readdirSync(home).filter((f) => f.startsWith("keys.json.bak-")).length, 0);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("rollback: mid-commit layout write failure restores pre-existing mods and removes newly created mods", () => {
  const home = mkdtempSync(join(tmpdir(), "herdr-pt-rollback-layout-"));
  const layoutsDir = join(home, "layouts");
  try {
    mkdirSync(join(home, "mods", "git-panel"), { recursive: true });
    writeFileSync(join(home, "mods", "git-panel", "original.js"), "// original git-panel\n");
    mkdirSync(join(home, "mods", "my-custom"), { recursive: true });
    writeFileSync(join(home, "mods", "my-custom", "main.js"), "// user custom\n");
    mkdirSync(layoutsDir, { recursive: true });
    writeFileSync(join(home, "keys.json"), '{"global":{"cmd-k":"keep"}}\n');
    chmodSync(layoutsDir, 0o555);

    assert.throws(() =>
      installPowertools({
        home,
        fetchRepo: makeStubFetcher(),
        herdr: () => {},
        hasTool: () => true,
        log: () => {},
        warn: () => {},
      }),
    );

    assert.deepEqual(readdirSync(join(home, "mods")).sort(), ["git-panel", "my-custom"]);
    assert.deepEqual(readdirSync(join(home, "mods", "git-panel")), ["original.js"]);
    assert.equal(readFileSync(join(home, "mods", "git-panel", "original.js"), "utf8"), "// original git-panel\n");
    assert.equal(readFileSync(join(home, "mods", "my-custom", "main.js"), "utf8"), "// user custom\n");
    assert.deepEqual(readdirSync(layoutsDir), []);
    assert.equal(readFileSync(join(home, "keys.json"), "utf8"), '{"global":{"cmd-k":"keep"}}\n');
    assert.equal(readdirSync(home).filter((f) => f.startsWith("keys.json.bak-")).length, 0);
  } finally {
    chmodSync(layoutsDir, 0o755);
    rmSync(home, { recursive: true, force: true });
  }
});

test("rollback: keys.json write failure restores mods, layout, and removes keys backup", () => {
  const home = mkdtempSync(join(tmpdir(), "herdr-pt-rollback-keys-"));
  const keysPath = join(home, "keys.json");
  try {
    mkdirSync(join(home, "mods", "git-panel"), { recursive: true });
    writeFileSync(join(home, "mods", "git-panel", "original.js"), "// original git-panel\n");
    mkdirSync(join(home, "layouts"), { recursive: true });
    writeFileSync(join(home, "layouts", `${LAYOUT_NAME}.json`), '{"preserved":true}\n');
    writeFileSync(keysPath, '{"global":{"cmd-k":"keep"}}\n');
    chmodSync(keysPath, 0o444);

    assert.throws(() =>
      installPowertools({
        home,
        fetchRepo: makeStubFetcher(),
        herdr: () => {},
        hasTool: () => true,
        log: () => {},
        warn: () => {},
      }),
    );

    assert.deepEqual(readdirSync(join(home, "mods")), ["git-panel"]);
    assert.deepEqual(readdirSync(join(home, "mods", "git-panel")), ["original.js"]);
    assert.equal(readFileSync(join(home, "mods", "git-panel", "original.js"), "utf8"), "// original git-panel\n");
    assert.equal(readFileSync(join(home, "layouts", `${LAYOUT_NAME}.json`), "utf8"), '{"preserved":true}\n');
    assert.equal(readFileSync(keysPath, "utf8"), '{"global":{"cmd-k":"keep"}}\n');
    assert.equal(readdirSync(home).filter((f) => f.startsWith("keys.json.bak-")).length, 0);
  } finally {
    chmodSync(keysPath, 0o644);
    rmSync(home, { recursive: true, force: true });
  }
});

test("graceful fallback when layout.switch throws (Herdr GUI closed)", () => {
  const home = mkdtempSync(join(tmpdir(), "herdr-pt-closed-"));
  try {
    const warnings = [];
    const result = installPowertools({
      home,
      fetchRepo: makeStubFetcher(),
      herdr: (...args) => {
        if (args[0] === "do" && args[1] === "layout.switch") {
          throw new Error("Herdr GUI is not running");
        }
      },
      hasTool: () => true,
      log: () => {},
      warn: (m) => warnings.push(m),
    });

    assert.equal(result.switched, false);
    assert.ok(warnings.some((w) => w.includes("Cmd+Shift+L") && w.includes("layout.switch")));
    assert.ok(existsSync(join(home, "layouts", `${LAYOUT_NAME}.json`)));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("missing optional tools (rg, gh) emit warnings without failing install", () => {
  const home = mkdtempSync(join(tmpdir(), "herdr-pt-tools-"));
  try {
    const warnings = [];
    const result = installPowertools({
      home,
      fetchRepo: makeStubFetcher(),
      herdr: () => {},
      hasTool: () => false,
      log: () => {},
      warn: (m) => warnings.push(m),
    });

    assert.equal(result.switched, true);
    assert.ok(warnings.some((w) => w.includes("rg") && w.includes("project-search")));
    assert.ok(warnings.some((w) => w.includes("gh") && w.includes("git-panel")));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("CLI dispatch rejects unexpected arguments without touching HERDR_APP_HOME", () => {
  const home = mkdtempSync(join(tmpdir(), "herdr-pt-cli-"));
  try {
    writeFileSync(join(home, "keys.json"), '{"global":{}}\n');
    const res = spawnSync(process.execPath, ["scripts/install.mjs", "powertools", "--bogus"], {
      encoding: "utf8",
      env: { ...process.env, HERDR_APP_HOME: home },
    });

    assert.equal(res.status, 1);
    assert.match(res.stderr, /Usage: herdr-mods powertools/);
    assert.deepEqual(readdirSync(home), ["keys.json"]);
    assert.equal(readFileSync(join(home, "keys.json"), "utf8"), '{"global":{}}\n');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("buildCloneArgs disables core.autocrlf and forces core.eol=lf", () => {
  assert.deepEqual(buildCloneArgs("owner/repo", "/tmp/dest"), [
    "clone",
    "-c",
    "core.autocrlf=false",
    "-c",
    "core.eol=lf",
    "--depth",
    "1",
    "https://github.com/owner/repo.git",
    "/tmp/dest",
  ]);
});

test("installPowertools patches CRLF upstream files cleanly and writes LF output", () => {
  const home = mkdtempSync(join(tmpdir(), "herdr-pt-crlf-"));
  try {
    const result = installPowertools({
      home,
      fetchRepo: makeStubFetcher({ crlf: true }),
      herdr: () => {},
      hasTool: () => true,
      log: () => {},
      warn: () => {},
    });

    assert.deepEqual(result.mods, ALL_MOD_NAMES);

    const spacesMain = readFileSync(join(home, "mods", "spaces-sidebar", "main.js"), "utf8");
    assert.match(spacesMain, /function repoBadge\(name\)/);
    assert.match(spacesMain, /fixed: false/);
    assert.equal(spacesMain.includes("\r"), false);

    const spacesMenu = readFileSync(join(home, "mods", "spaces-sidebar", "menu.js"), "utf8");
    assert.doesNotMatch(spacesMenu, /tg\.nested \? \[\]/);
    assert.equal(spacesMenu.includes("\r"), false);

    const tabsMain = readFileSync(join(home, "mods", "tabs-names", "main.js"), "utf8");
    assert.match(tabsMain, /review: 76/);
    assert.match(tabsMain, /panelButton\("reviewer", "Review", "mods\/reviewer\/comment\.svg"\)/);
    assert.equal(tabsMain.includes("\r"), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
