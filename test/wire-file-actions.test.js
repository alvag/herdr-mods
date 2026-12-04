// The patches the file-actions hook applies to Herdr's Files panel (the
// my-files clone). They must survive a Herdr update and keep the panel's
// state per copy: since Herdr 0.1.14 a mod's module scope is shared by all
// its copies, so the folder a file tab came from belongs to the copy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { applyPatches, filePatches, migrateLastLocation } from "../scripts/wire/file-actions.mjs";

// Herdr 0.1.20's mods/files/main.js, trimmed to the lines the hook patches.
// The text is the real shipped source, so the anchors are the ones Herdr ships.
// The clone itself has `mods/my-files/` paths, which the icon test normalizes.
const UPSTREAM = `// A lazy file browser for the focused pane's folder, with bounded read-only previews.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState } from "gpui-base";
import { spaces, panes, focused, exec, readTextFile, watchFolder, theme, settings, window, props } from "herdr";

function location() {
  const space = spaces().find(s => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on, space: space?.id };
}
const key = () => JSON.stringify(location());
const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", toml: "yaml", jsonc: "json", svelte: "html", vue: "html" };
const PER_FOLDER = 500, TOTAL = 5000;

export default class Files extends View {
  init(_props, cx) {
    this.saved = new Map();
    this.entries = new Map(); this.folders = new Set(); this.pending = new Set(); this.marks = {};
    this.refresh(cx);
    cx.timer.every(10000, cx => this.refresh(cx));
  }

  current(context) {
    return this.context === context && key() === context.key;
  }

  refresh(cx) {
    const { cwd, on } = location(), next = key();
    this.context = { key: next, cwd, on };
  }

  rows(prefix, depth, out, t) {
    if (out.length >= TOTAL || depth > 40) return out;
    for (const entry of this.entries.get(prefix) ?? []) {
      if (out.length >= TOTAL) break;
      const path = prefix ? \`\${prefix}/\${entry.name}\` : entry.name, open = this.folders.has(path), mark = this.marks[\`\${this.root}/\${path}\`];
      out.push(h_flex().id(\`file-\${path}\`).h(28).flex_none().pl(8 + depth * 18).pr(8).gap(7).items_center().rounded(7).cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_e, cx) => entry.dir ? this.toggle(path, cx) : this.show(path, cx))
        .child(entry.dir ? svg(\`mods/files/chevron-\${open ? "down" : "right"}.svg\`).size(12).flex_none().text_color(t.dim) : div().w(12).flex_none())
        .child(svg(\`mods/files/\${entry.dir ? "folder" : "file"}.svg\`).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().min_w(0).truncate().child(entry.name))
        .when(Boolean(mark), el => el.child(div().text_size(11).text_color(mark === "A" ? t.ansi2 : mark === "D" || mark === "U" ? t.ansi1 : t.blocked).child(mark))));
      if (entry.dir && open) this.rows(path, depth + 1, out, t);
    }
    return out;
  }

  render(cx) {
    if (key() !== this.context?.key) this.refresh(cx);
    const t = theme();
    const bare = props()?.bare === true;
    return v_flex().id("files").size_full()
      .when(!bare, el => el.rounded(10).bg(t.background).border_1().border_color(t.border));
  }
}
`;

// The real thing, when this machine has Herdr installed: the patches must
// apply to the Files mod as it ships.
const installed = join(homedir(), ".config", "herdr-app", "mods", "files", "main.js");

test("the folder a file tab came from lives in the copy, not in the module scope", () => {
  const out = applyPatches(UPSTREAM, filePatches());
  assert.doesNotMatch(
    out,
    /^(let|var)\s/m,
    "the patched clone must not keep module-level state: Herdr shares it between copies",
  );
  assert.match(out, /import \{[^}]*\bprops\b[^}]*\bopenOverlay\b[^}]*\} from "herdr";/);
  assert.match(out, /const bare = props\(\)\?\.bare === true;/);
  assert.match(out, /function location\(state\) \{/);
  assert.match(out, /state\.lastLocation/);
  assert.match(out, /this\.lastLocation = null;/);
  assert.match(out, /const key = \(state\) => JSON\.stringify\(location\(state\)\);/);
});

test("every call to location() and key() passes the copy", () => {
  const out = applyPatches(UPSTREAM, filePatches());
  assert.doesNotMatch(out, /key\(\)/, "key() must carry the copy's state");
  assert.doesNotMatch(out, /location\(\)/, "location() must carry the copy's state");
});

test("the patched clone is valid JavaScript", () => {
  const dir = mkdtempSync(join(tmpdir(), "my-files-"));
  const file = join(dir, "main.mjs");
  writeFileSync(file, applyPatches(UPSTREAM, filePatches()));
  execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
});

test("installing again changes nothing", () => {
  const once = applyPatches(UPSTREAM, filePatches());
  const twice = applyPatches(once, filePatches());
  assert.equal(twice, once);
});

test("a missing anchor is named instead of applied wrongly", () => {
  assert.throws(
    () => applyPatches("const key = () => 1;\n", filePatches()),
    /anchor not found/,
  );
});

test("a changed patched line is reported as a missing anchor", () => {
  const broken = UPSTREAM.replace(
    "const key = () => JSON.stringify(location());",
    "const key = () => JSON.stringify(location()) + 'x';",
  );
  assert.throws(() => applyPatches(broken, filePatches()), /anchor not found/);
});

test("the patches apply to Herdr's Files mod as installed", { skip: !existsSync(installed) }, () => {
  const out = applyPatches(readFileSync(installed, "utf8"), filePatches());
  assert.doesNotMatch(out, /^(let|var)\s/m);
  assert.match(out, /state\.lastLocation/);
  assert.doesNotMatch(out, /key\(\)/, "key() must carry the copy's state");
  assert.doesNotMatch(out, /location\(\)/, "location() must carry the copy's state");
});

test("the icon patches apply to Herdr's Files mod as installed", { skip: !existsSync(installed) }, () => {
  const oldSvgIcon = `        .child(svg(\`mods/my-files/\${entry.dir ? "folder" : "file"}.svg\`).size(14).flex_none().text_color(t.muted))`;
  const newImageIcon = `        .child(image(icon(path, entry.dir, open, Boolean(settings().dark))).size(16).flex_none())`;

  const source = readFileSync(installed, "utf8").replaceAll("mods/files/", "mods/my-files/");
  assert.ok(source.includes(oldSvgIcon), "normalized source has the svg icon anchor line");

  const out = applyPatches(source, filePatches({ icons: true }));
  assert.match(out, /\.child\(image\(icon\(/);
  assert.ok(!out.includes(oldSvgIcon), "the old svg icon line is replaced");
  assert.ok(out.includes(newImageIcon), "the icon anchor patch replaced the svg line with image(icon(...))");
});

// Build the shape the previous wire (origin/main) left in my-files/main.js:
// module-level `let lastLocation = null;` and bare `lastLocation` assignments.
function previousWireLocationPatch(source) {
  let s = source.replace(
    `function location() {`,
    `let lastLocation = null;\nfunction location() {`
  );
  s = s.replace(
    `  return { cwd: pane?.cwd || f?.cwd || space?.folder, on, space: space?.id };`,
    `  if (pane?.mod === "file-actions" && lastLocation?.space === space?.id) return lastLocation;\n  return (lastLocation = { cwd: pane?.cwd || f?.cwd || space?.folder, on, space: space?.id });`
  );
  s = s.replace(
    `  if (pane?.mod === "file-actions" && lastLocation?.space === space?.id) return lastLocation;`,
    `  if (pane?.mod === "file-actions") { const v = viewerLocation(f?.tab, space?.id); if (v) return (lastLocation = v); }\n  if (pane?.mod === "file-actions" && lastLocation?.space === space?.id) return lastLocation;`
  );
  return s;
}

test("a clone patched by the previous wire upgrades to the current form", () => {
  const oldSource = previousWireLocationPatch(UPSTREAM);
  const out = applyPatches(migrateLastLocation(oldSource), filePatches());
  assert.doesNotMatch(out, /let lastLocation = null;/, "module-level lastLocation declaration must be removed");
  assert.match(out, /import \{[^}]*\bprops\b[^}]*\bopenOverlay\b[^}]*\} from "herdr";/);
  assert.match(out, /const bare = props\(\)\?\.bare === true;/);
  assert.match(out, /function location\(state\) \{/);
  assert.match(out, /state\.lastLocation/);
  assert.match(out, /this\.lastLocation = null;/);
});

test("upgrading an old clone equals patching a fresh clone", () => {
  const oldSource = previousWireLocationPatch(UPSTREAM);
  const upgraded = applyPatches(migrateLastLocation(oldSource), filePatches());
  const fresh = applyPatches(UPSTREAM, filePatches());
  assert.equal(upgraded, fresh);
});

test("the upgraded result is idempotent", () => {
  const oldSource = previousWireLocationPatch(UPSTREAM);
  const upgraded = applyPatches(migrateLastLocation(oldSource), filePatches());
  const again = applyPatches(upgraded, filePatches());
  assert.equal(again, upgraded);
});

test("migration is a no-op on a fresh clone", () => {
  assert.equal(migrateLastLocation(UPSTREAM), UPSTREAM);
});

test("migration is a no-op on a clone already in the current form", () => {
  const current = applyPatches(UPSTREAM, filePatches());
  assert.equal(migrateLastLocation(current), current);
});

test("a partial old clone is reported as a migration failure, not Herdr changed it", () => {
  const partial = UPSTREAM.replace(
    `function location() {`,
    `let lastLocation = null;\nfunction location() {`
  );
  assert.throws(
    () => migrateLastLocation(partial),
    /lastLocation.*not in the expected form|cannot migrate/,
  );
});
