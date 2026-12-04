// Unit tests for Power Tools mod patches (spaces-sidebar and tabs-names).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  applyPatches,
  spacesSidebarMainPatches,
  spacesSidebarMenuPatches,
  tabsNamesPatches,
} from "../scripts/powertools/patches.mjs";

// Minimal upstream spaces-sidebar/main.js fixture covering every patched anchor.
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

const rowHeight = ({ tree }) => (tree ? 28 : 30);
const SIDE_MIN = 48;
const INDENT = 14;

export default class Spaces extends View {
  // What a space's place in the folders is remembered by: its repo, else its folder; nothing at home.
  // \`loc\`: its spaceLocations() entry.
  projectKey(w, loc) {
    const k = loc.key;
    const g = this.git[k];
    if (g) return \`repo:\${g.repo}\`;
    const dir = (loc.cwd ?? "").replace(/\\/+$/, "");
    if (!dir || (!w.named && w.name === "~") || (!w.machine && dir === home().replace(/\\/+$/, ""))) return null;
    return \`dir:\${k}\`;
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
    const on = w.active;
    const d = this.drag, o = this.over;
    const aimed = o?.on === "space" && o.id === at.node;
    const inset = at.folder ? INDENT : 0;
    const letters = lettersOn();
    const fill = markFill(t, (shared("space.colors") ?? {})[w.id], letters);
    const own = this.stackMap[w.id] ?? [];
    const mine = agents().filter((a) => a.space === w.id);
    const sessions = mine.length;
    const urgent = "idle";
    const label = names.space(w.name);
    const emoji = null;
    const text = label;
    return v_flex()
      .when(Boolean(o) && d?.kind === "space" && d.id === at.node, (el) => el.opacity(0.5))
      .when(aimed && o.pos === "before" && at.first, (el) => el.child(this.line(t, "top", inset)))
      .on_mouse_down("left", () => {
        // A worktree row stays under its repo's space: it's clicked, never dragged.
        this.drag = { kind: "space", id: at.node, kids: at.kids, fixed: Boolean(tree), row: w.id, on: w.machine ?? null };
        this.over = null;
      })
      .child(
        h_flex()
          .gap(9)
          .items_center()
          .when(Boolean(tree), el => el.pl(22).child(svg("mods/workspace-chrome/branch.svg").size(13).flex_none().text_color(t.dim)))
          .when(!tree && letters, el => el.child(div().relative().size(18).flex_none()
            .child(this.letterMark(label, fill))
            .when(sessions > 0, el => el.child(this.sessionBadge(sessions, urgent, on, t)))))
          .when(!tree && !letters, el => el.child(this.dotMark(emoji, fill, sessions > 0 ? this.sessionBadge(sessions, urgent, on, t, "dot") : null)))
          .when(Boolean(tree) && sessions > 0, el => el.child(this.sessionBadge(sessions, urgent, on, t, "inline")))
          .child(div().flex_initial().min_w(SIDE_MIN).truncate().child(text))
          .child(own.length ? div() : div()),
      );
  }
}
`;

// Minimal upstream spaces-sidebar/menu.js fixture covering the patched anchor.
const SPACES_MENU_FIXTURE = `import * as model from "./model.js";

function rows(p) {
  const tg = p.target ?? {};
  const m = model.load();
  const fake = null;
  if (p.menu === "space") {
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
  return [];
}

export default rows;
`;

// Minimal upstream tabs-names/main.js fixture covering every patched anchor.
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
        .when(panelIcons && enabled.includes("files"), el => el.child(panelButton("files", "Files", "mods/files/file.svg")))
        .when(panelIcons && search, el => el.child(panelButton("search", "Search", "mods/workspace-chrome/search.svg")))
        .when(panelIcons && enabled.includes("changes"), el => el.child(panelButton("changes", git ? "Git" : "Changes", "mods/changes/changes.svg"))));
  }
}
`;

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

test("spacesSidebarMainPatches unlocks worktree filing, adds repoBadge, and produces valid JS", () => {
  const out = applyPatches(SPACES_MAIN_FIXTURE, spacesSidebarMainPatches(), "spaces-sidebar/main.js");
  assert.match(out, /function repoBadge\(name\)/);
  assert.match(out, /if \(g\) return g\.linked \? null : `repo:\$\{g\.repo\}`;/);
  assert.match(out, /this\.mainSpaceByRepo = mainByRepo;/);
  assert.match(out, /const mainFolder = \(repo\) => model\.folderOf\(m, mainByRepo\.get\(repo\)\)\?\.id \?\? null;/);
  assert.match(out, /\(d\.id === w\.id \|\| \(!tree && d\.id === at\.node\)\)/);
  assert.match(out, /id: tree \? w\.id : at\.node, kids: tree \? \[\] : at\.kids, fixed: false/);
  assert.match(out, /\.when\(!tree && Boolean\(at\.folder && g\?\.linked\), el => \{/);
  assert.match(out, /const parentId = this\.mainSpaceByRepo\?\.get\(g\.repo\);/);
  assert.match(out, /repoBadge\(names\.repo\(g\.name\)\)/);
  assertValidJs(out, "powertools-spaces-main-");

  // Verify extracted repoBadge logic directly.
  const badgeMatch = out.match(/function repoBadge\(name\) \{[\s\S]*?\n\}/);
  assert.ok(badgeMatch, "repoBadge function must be present");
  const repoBadge = new Function(`${badgeMatch[0]}; return repoBadge;`)();
  assert.equal(repoBadge("herdr-powertools"), "HP");
  assert.equal(repoBadge("my_cool.repo"), "MC");
  assert.equal(repoBadge("results"), "RE");
  assert.equal(repoBadge("x"), "X");
  assert.equal(repoBadge(""), "?");
  assert.equal(repoBadge(null), "?");
});

test("spacesSidebarMainPatches is idempotent and reports missing anchors with label", () => {
  const patches = spacesSidebarMainPatches();
  const once = applyPatches(SPACES_MAIN_FIXTURE, patches, "spaces-sidebar/main.js");
  const twice = applyPatches(once, patches, "spaces-sidebar/main.js");
  assert.equal(twice, once);

  const broken = SPACES_MAIN_FIXTURE.replace("fixed: Boolean(tree)", "fixed: true");
  assert.throws(
    () => applyPatches(broken, patches, "spaces-sidebar/main.js"),
    /spaces-sidebar\/main\.js.*anchor not found/,
  );
});

test("spacesSidebarMenuPatches exposes folder actions on worktrees and is idempotent", () => {
  const patches = spacesSidebarMenuPatches();
  const once = applyPatches(SPACES_MENU_FIXTURE, patches, "spaces-sidebar/menu.js");
  assert.doesNotMatch(once, /tg\.nested \? \[\]/);
  assert.match(once, /Allow filing any space/);
  assert.match(once, /section: "Move to"/);
  assert.match(once, /label: "Out of folder"/);
  assert.match(once, /label: "New folder…"/);
  assertValidJs(once, "powertools-spaces-menu-");

  const twice = applyPatches(once, patches, "spaces-sidebar/menu.js");
  assert.equal(twice, once);

  const broken = SPACES_MENU_FIXTURE.replace("tg.nested", "tg.changed");
  assert.throws(
    () => applyPatches(broken, patches, "spaces-sidebar/menu.js"),
    /spaces-sidebar\/menu\.js.*anchor not found/,
  );
  assert.throws(
    () => applyPatches(broken, patches),
    /^Error: anchor not found/,
  );
});

test("tabsNamesPatches wires Review toolbar button, TOOL_WIDTH.review, and syncPanel", () => {
  const patches = tabsNamesPatches();
  const once = applyPatches(TABS_NAMES_FIXTURE, patches, "tabs-names/main.js");
  assert.match(once, /review: 76/);
  assert.match(once, /const reviewer = findNode\(body, "reviewer"\)\?\.content\?\.mod === "reviewer";/);
  assert.match(once, /reviewer && "review",/);
  assert.match(once, /this\.syncPanel\(space, panel, body, reviewer \? \[\.\.\.enabled, "reviewer"\] : enabled, cx\);/);
  assert.match(once, /\.when\(panelIcons && reviewer, el => el\.child\(panelButton\("reviewer", "Review", "mods\/reviewer\/comment\.svg"\)\)\)/);
  assertValidJs(once, "powertools-tabs-names-");

  const twice = applyPatches(once, patches, "tabs-names/main.js");
  assert.equal(twice, once);

  const broken = TABS_NAMES_FIXTURE.replace("changes: 86", "changes: 90");
  assert.throws(
    () => applyPatches(broken, patches, "tabs-names/main.js"),
    /tabs-names\/main\.js.*anchor not found/,
  );
});

test("applyPatches normalizes CRLF inputs across all patch sets, stays idempotent on CRLF-patched input, and reports missing anchors", () => {
  const toCrlf = (text) => text.replace(/\r?\n/g, "\r\n");
  const cases = [
    [SPACES_MAIN_FIXTURE, spacesSidebarMainPatches(), "spaces-sidebar/main.js"],
    [SPACES_MENU_FIXTURE, spacesSidebarMenuPatches(), "spaces-sidebar/menu.js"],
    [TABS_NAMES_FIXTURE, tabsNamesPatches(), "tabs-names/main.js"],
  ];

  for (const [fixture, patches, label] of cases) {
    const lfOut = applyPatches(fixture, patches, label);
    const crlfOut = applyPatches(toCrlf(fixture), patches, label);
    assert.equal(crlfOut, lfOut, `${label}: CRLF output must match LF output`);
    assert.equal(crlfOut.includes("\r"), false, `${label}: output must use LF`);
    assert.equal(applyPatches(toCrlf(crlfOut), patches, label), lfOut, `${label}: CRLF re-run must be idempotent`);
  }

  const crlfPatch = [["mark\r\nline", "a\r\nb", "a\r\nmark\r\nline\r\nb"]];
  const patched = applyPatches("x\r\na\r\nb\r\ny", crlfPatch, "synthetic.js");
  assert.equal(patched, "x\na\nmark\nline\nb\ny");
  assert.equal(applyPatches(toCrlf(patched), crlfPatch, "synthetic.js"), patched);

  const brokenCrlf = toCrlf(SPACES_MAIN_FIXTURE.replace("fixed: Boolean(tree)", "fixed: true"));
  assert.throws(
    () => applyPatches(brokenCrlf, spacesSidebarMainPatches(), "spaces-sidebar/main.js"),
    /spaces-sidebar\/main\.js.*anchor not found/,
  );
});

const UPSTREAM_ROOT = "/Users/max/Personal/repos/herdr-powertools";
const upstreamSpacesMain = tryRead(join(UPSTREAM_ROOT, "packages/spaces-sidebar/mods/spaces-sidebar/main.js"));
const upstreamSpacesMenu = tryRead(join(UPSTREAM_ROOT, "packages/spaces-sidebar/mods/spaces-sidebar/menu.js"));
const upstreamTabsNames = tryRead(join(UPSTREAM_ROOT, "packages/hide-names/mods/tabs-names/main.js"));

test(
  "patches apply cleanly and idempotently to real upstream herdr-powertools files",
  { skip: !upstreamSpacesMain || !upstreamSpacesMenu || !upstreamTabsNames },
  () => {
    const spacesMainOnce = applyPatches(upstreamSpacesMain, spacesSidebarMainPatches(), "spaces-sidebar/main.js");
    assert.equal(applyPatches(spacesMainOnce, spacesSidebarMainPatches(), "spaces-sidebar/main.js"), spacesMainOnce);
    assertValidJs(spacesMainOnce, "upstream-spaces-main-");

    const spacesMenuOnce = applyPatches(upstreamSpacesMenu, spacesSidebarMenuPatches(), "spaces-sidebar/menu.js");
    assert.equal(applyPatches(spacesMenuOnce, spacesSidebarMenuPatches(), "spaces-sidebar/menu.js"), spacesMenuOnce);
    assertValidJs(spacesMenuOnce, "upstream-spaces-menu-");

    const tabsNamesOnce = applyPatches(upstreamTabsNames, tabsNamesPatches(), "tabs-names/main.js");
    assert.equal(applyPatches(tabsNamesOnce, tabsNamesPatches(), "tabs-names/main.js"), tabsNamesOnce);
    assertValidJs(tabsNamesOnce, "upstream-tabs-names-");
  },
);
