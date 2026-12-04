// Unit tests for Power Tools config, layout builder, and keys.json merger.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ALL_MOD_NAMES,
  EXCLUDED_GLOBAL_KEYS,
  EXCLUDED_MODS,
  EXTERNAL_MODS,
  LAYOUT_NAME,
  POWERTOOLS_MODS,
  POWERTOOLS_REPO,
} from "../scripts/powertools/config.mjs";
import {
  buildPowertoolsLayout,
  mergePowertoolsKeys,
} from "../scripts/powertools/layout.mjs";

const LAYOUT_FIXTURE = {
  id: "root",
  title: "Power Tools",
  type: "row",
  children: [
    {
      id: "sidebar",
      type: "column",
      children: [
        { id: "sidebar-top", type: "block", content: { mod: "side-names", props: { part: "top" } } },
        { id: "usage-side", type: "block", size: { px: 62 }, content: { mod: "agent-usage", props: { role: "side" } } },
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
    "cmd-shift-u": "mod.open:agent-usage",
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
    "cmd-shift-h": "file-editor.replace-in-file",
  },
  "mod:project-search": {
    "alt-up": "project-search.older",
  },
};

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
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

test("config exports expected 14 powertools mods, 4 external mods, and exclusion lists", () => {
  assert.equal(LAYOUT_NAME, "powertools");
  assert.equal(POWERTOOLS_REPO, "stefanoginella/herdr-powertools");
  assert.equal(POWERTOOLS_MODS.length, 14);
  assert.equal(EXTERNAL_MODS.length, 4);
  assert.equal(ALL_MOD_NAMES.length, 18);
  assert.equal(new Set(ALL_MOD_NAMES).size, 18);
  assert.ok(
    EXTERNAL_MODS.some(
      (m) => m.name === "usage-limits" && m.repo === "nozikov/herdr-usage-limits" && m.sourcePath === "mods/usage-limits",
    ),
    "usage-limits must be configured in EXTERNAL_MODS",
  );
  assert.ok(EXCLUDED_MODS.includes("agent-usage"), "agent-usage must be in EXCLUDED_MODS");
  for (const excluded of EXCLUDED_MODS) {
    assert.ok(!ALL_MOD_NAMES.includes(excluded), `excluded mod ${excluded} must not be in ALL_MOD_NAMES`);
  }
  assert.equal(EXCLUDED_GLOBAL_KEYS.length, 9);
  assert.ok(EXCLUDED_GLOBAL_KEYS.includes("cmd-shift-u"));
});

test("buildPowertoolsLayout transforms upstream layout without mutating input and is idempotent", () => {
  const snapshot = structuredClone(LAYOUT_FIXTURE);
  const out = buildPowertoolsLayout(LAYOUT_FIXTURE, "herdr-powertools.json");

  assert.deepEqual(LAYOUT_FIXTURE, snapshot, "input layout must not be mutated");
  assert.equal("toast" in out, false);
  assert.equal(findNode(out, "sidebar-top").content.mod, "sheet-side");
  assert.deepEqual(findNode(out, "sidebar-top").content.props, { part: "top" });
  assert.equal(findNode(out, "sidebar-footer").content.mod, "sheet-side");
  assert.deepEqual(findNode(out, "sidebar-footer").content.props, { part: "foot" });
  assert.ok(!findNode(out, "sidebar").children.some((c) => c.id === "usage-side"));
  assert.equal(findNode(out, "status").content.mod, "workspace-status");

  const statusRow = findNode(out, "status-row");
  assert.ok(!statusRow.children.some((c) => c.id === "spotify-status"));
  assert.deepEqual(
    statusRow.children.map((c) => c.id),
    ["status", "usage-limits", "back-forward"],
  );
  assert.deepEqual(statusRow.children[1], {
    id: "usage-limits",
    type: "block",
    content: { mod: "usage-limits" },
    size: { weight: 2.2 },
    min: 130,
  });

  const panelBody = findNode(out, "panel-body");
  assert.deepEqual(
    panelBody.children.find((c) => c.id === "reviewer"),
    { id: "reviewer", type: "block", content: { mod: "reviewer" } },
  );

  assert.deepEqual(
    out.children.find((c) => c.id === "desktop-notifications"),
    { id: "desktop-notifications", type: "block", content: { mod: "desktop-notifications" }, size: { px: 0 } },
  );
  assert.deepEqual(out.link_handlers, ["image-viewer", "editor-links"]);

  const twice = buildPowertoolsLayout(out, "herdr-powertools.json");
  assert.deepEqual(twice, out);
  assert.equal(findNode(twice, "panel-body").children.filter((c) => c.id === "reviewer").length, 1);
  assert.equal(findNode(twice, "status-row").children.filter((c) => c.id === "usage-limits").length, 1);
  assert.equal(twice.children.filter((c) => c.id === "desktop-notifications").length, 1);
});

test("buildPowertoolsLayout throws naming the file when any required anchor node is missing", () => {
  for (const requiredId of ["sidebar", "sidebar-top", "sidebar-footer", "status-row", "status", "panel-body"]) {
    const broken = structuredClone(LAYOUT_FIXTURE);
    const removeById = (node) => {
      if (!node.children) return;
      node.children = node.children.filter((c) => c.id !== requiredId);
      for (const child of node.children) removeById(child);
    };
    removeById(broken);
    assert.throws(
      () => buildPowertoolsLayout(broken, "custom/herdr-powertools.json"),
      (err) => err instanceof Error && err.message.includes("custom/herdr-powertools.json") && err.message.includes(`"${requiredId}"`),
    );
  }
});

test("mergePowertoolsKeys excludes hide-names and Spotify global keys, preserves user bindings, and is idempotent", () => {
  const current = {
    global: {
      "cmd-o": "custom.user-action",
      "cmd-t": "tab.new",
    },
    terminal: {
      "cmd-c": "terminal.copy",
    },
  };
  const snapshot = structuredClone(current);
  const first = mergePowertoolsKeys(current, UPSTREAM_KEYS_FIXTURE);

  assert.deepEqual(current, snapshot, "currentKeys must not be mutated");
  assert.equal(first.changed, true);
  assert.equal(first.keys.global["cmd-o"], "custom.user-action", "existing user binding must never be overwritten");
  assert.equal(first.keys.global["cmd-t"], "tab.new");
  assert.equal(first.keys.global["cmd-shift-e"], "tabs-names.toggle-editor");
  for (const excluded of EXCLUDED_GLOBAL_KEYS) {
    assert.equal(Object.hasOwn(first.keys.global, excluded), false, `${excluded} must be excluded from global`);
  }
  // Excluded global key names are only excluded under "global", not mod sections.
  assert.equal(first.keys["mod:file-editor"]["cmd-s"], "file-editor.save");
  assert.equal(first.keys["mod:file-editor"]["cmd-shift-h"], "file-editor.replace-in-file");
  assert.equal(first.keys["mod:project-search"]["alt-up"], "project-search.older");
  assert.deepEqual(first.keys.terminal, { "cmd-c": "terminal.copy" });
  assert.deepEqual(first.added, [
    { section: "global", key: "cmd-shift-e", action: "tabs-names.toggle-editor" },
    { section: "mod:file-editor", key: "cmd-s", action: "file-editor.save" },
    { section: "mod:file-editor", key: "cmd-shift-h", action: "file-editor.replace-in-file" },
    { section: "mod:project-search", key: "alt-up", action: "project-search.older" },
  ]);

  const second = mergePowertoolsKeys(first.keys, UPSTREAM_KEYS_FIXTURE);
  assert.equal(second.changed, false);
  assert.deepEqual(second.added, []);
  assert.deepEqual(second.keys, first.keys);
});

test("mergePowertoolsKeys handles null, undefined, and empty currentKeys", () => {
  for (const empty of [null, undefined, {}]) {
    const res = mergePowertoolsKeys(empty, UPSTREAM_KEYS_FIXTURE);
    assert.equal(res.changed, true);
    assert.equal(res.keys.global["cmd-o"], "mod.open:go-to-file");
    assert.equal(res.keys.global["cmd-shift-e"], "tabs-names.toggle-editor");
    for (const excluded of EXCLUDED_GLOBAL_KEYS) {
      assert.equal(Object.hasOwn(res.keys.global, excluded), false);
    }
    assert.equal(res.keys["mod:file-editor"]["cmd-s"], "file-editor.save");
  }
});

const UPSTREAM_ROOT = "/Users/max/Personal/repos/herdr-powertools";
const upstreamLayoutText = tryRead(join(UPSTREAM_ROOT, "layouts/herdr-powertools.json"));
const upstreamKeysText = tryRead(join(UPSTREAM_ROOT, "keys.json"));

test("buildPowertoolsLayout applies cleanly to real upstream herdr-powertools.json", { skip: !upstreamLayoutText }, () => {
  const upstream = JSON.parse(upstreamLayoutText);
  const out = buildPowertoolsLayout(upstream, join(UPSTREAM_ROOT, "layouts/herdr-powertools.json"));
  assert.equal("toast" in out, false);
  assert.equal(findNode(out, "sidebar-top").content.mod, "sheet-side");
  assert.equal(findNode(out, "sidebar-footer").content.mod, "sheet-side");
  assert.ok(!findNode(out, "sidebar").children.some((c) => c.id === "usage-side"));
  assert.equal(findNode(out, "status").content.mod, "workspace-status");
  const statusRow = findNode(out, "status-row");
  assert.ok(!statusRow.children.some((c) => c.id === "spotify-status"));
  const statusIdx = statusRow.children.findIndex((c) => c.id === "status");
  assert.equal(statusRow.children[statusIdx + 1]?.id, "usage-limits");
  assert.ok(findNode(out, "panel-body").children.some((c) => c.id === "reviewer" && c.content?.mod === "reviewer"));
  assert.ok(out.children.some((c) => c.id === "desktop-notifications" && c.size?.px === 0));
  assert.deepEqual(out.link_handlers, ["image-viewer", "editor-links"]);
  assert.deepEqual(buildPowertoolsLayout(out), out);
});

test("mergePowertoolsKeys applies cleanly to real upstream keys.json", { skip: !upstreamKeysText }, () => {
  const upstreamKeys = JSON.parse(upstreamKeysText);
  const first = mergePowertoolsKeys({}, upstreamKeys);
  assert.equal(first.changed, true);
  for (const excluded of EXCLUDED_GLOBAL_KEYS) {
    assert.equal(Object.hasOwn(first.keys.global, excluded), false);
  }
  assert.equal(first.keys.global["cmd-o"], "mod.open:go-to-file");
  assert.equal(first.keys["mod:file-editor"]["cmd-s"], "file-editor.save");
  assert.equal(mergePowertoolsKeys(first.keys, upstreamKeys).changed, false);
});
