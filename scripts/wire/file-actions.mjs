// Wires file-actions into the Files panel's rows (right-click).
//
// Herdr's own `files` mod is read-only, so this clones it as `my-files` and
// points the `my-main` layout (cloned from `main` if needed) at it. The clone
// doesn't receive Herdr's updates: see docs/file-actions.md.
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MOD = "file-actions";
const FILES = "my-files";
const LAYOUT = "my-main";
const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const CLICK = `        .on_click((_e, cx) => entry.dir ? this.toggle(path, cx) : this.show(path, cx))`;

// Previous versions of this wire kept `lastLocation` in module scope. Since
// Herdr 0.1.14 shares module scope between copies, the current wire stores it
// on the copy (`state.lastLocation`). Upgrade an old-patched clone before the
// current patch chain runs.
export function migrateLastLocation(source) {
  const decl = `let lastLocation = null;`;
  const oldViewer = `  if (pane?.mod === "${MOD}") { const v = viewerLocation(f?.tab, space?.id); if (v) return (lastLocation = v); }`;
  const oldKeep = `  if (pane?.mod === "${MOD}" && lastLocation?.space === space?.id) return lastLocation;`;
  const oldFallback = `  return (lastLocation = { cwd: pane?.cwd || f?.cwd || space?.folder, on, space: space?.id });`;
  const hasDecl = source.includes(decl);
  const hasUses = source.includes(oldViewer) && source.includes(oldKeep) && source.includes(oldFallback);
  if (!hasDecl && !hasUses) return source;
  if (!hasDecl || !hasUses) {
    throw new Error(`${FILES}/main.js was patched by an earlier installer but its lastLocation state is not in the expected form; remove the mod and install again.`);
  }
  return source
    .replace(`${decl}\nfunction location() {`, `function location() {`)
    .replace(oldViewer, `  if (pane?.mod === "${MOD}") { const v = viewerLocation(f?.tab, space?.id); if (v) return (state.lastLocation = v); }`)
    .replace(oldKeep, `  if (pane?.mod === "${MOD}" && state.lastLocation?.space === space?.id) return state.lastLocation;`)
    .replace(oldFallback, `  return (state.lastLocation = { cwd: pane?.cwd || f?.cwd || space?.folder, on, space: space?.id });`);
}

// The patches to the Files panel, in order. Each one is [marker, from, to]:
// a source that already has the marker is left alone (installing again is
// safe), `from` is the text it replaces.
//
// The folder a file tab came from is the copy's own state: a copy of the
// panel remembers the folder it was showing. Since Herdr 0.1.14 a mod's
// module scope runs once and is shared by all its copies, so that folder
// lives in the instance (this.lastLocation) and location()/key() take the
// copy as an argument.
export function filePatches({ mod = MOD, icons = false } = {}) {
  return [
    // The right-click popup, and the helpers it needs.
    [`from "./${mod}.js"`,
      `import { spaces, panes, focused, exec, readTextFile, watchFolder, theme, settings, window, props } from "herdr";`,
      `import { spaces, panes, focused, exec, readTextFile, watchFolder, theme, settings, window, props, openOverlay } from "herdr";
import { menuHeight } from "./${mod}.js";`],
    [`mod: "${mod}", kind: "popup"`, CLICK,
      `${CLICK}
        .on_mouse_down("right", () => openOverlay({ mod: "${mod}", kind: "popup", width: 230, height: menuHeight(window()?.platform, this.on),
          props: { root: this.root, path, dir: entry.dir, on: this.on } }))`],
    [`${mod}-panel.js`, `import { menuHeight } from "./${mod}.js";`,
      `import { menuHeight } from "./${mod}.js";
import { openFile } from "./${mod}-panel.js";`],
    [`viewerLocation }`, `import { openFile } from "./${mod}-panel.js";`,
      `import { openFile, viewerLocation } from "./${mod}-panel.js";`],
    // A click on a file opens it in a tab instead of the panel's small preview:
    // the space's preview tab, reused by the next click; a double click pins it.
    [`openFile(path,`, CLICK,
      `        .on_click((e, cx) => entry.dir ? this.toggle(path, cx) : openFile(path, entry.name, e.click_count === 2, this.root, this.on))`],
    // A viewer tab has no folder, so the panel would fall back to the space's:
    // keep showing the folder the file came from, per copy.
    [`function location(state) {`, `function location() {`, `function location(state) {`],
    [`state.lastLocation`, `  return { cwd: pane?.cwd || f?.cwd || space?.folder, on, space: space?.id };`,
      `  if (pane?.mod === "${mod}") { const v = viewerLocation(f?.tab, space?.id); if (v) return (state.lastLocation = v); }
  if (pane?.mod === "${mod}" && state.lastLocation?.space === space?.id) return state.lastLocation;
  return (state.lastLocation = { cwd: pane?.cwd || f?.cwd || space?.folder, on, space: space?.id });`],
    // location() and key() are module-level in Herdr's panel: they get the
    // copy as an argument, so each copy keeps its own folder.
    [`const key = (state) =>`, `const key = () => JSON.stringify(location());`,
      `const key = (state) => JSON.stringify(location(state));`],
    [`key(this) === context.key`, `    return this.context === context && key() === context.key;`,
      `    return this.context === context && key(this) === context.key;`],
    [`location(this), next = key(this)`, `    const { cwd, on } = location(), next = key();`,
      `    const { cwd, on } = location(this), next = key(this);`],
    [`key(this) !== this.context?.key`, `    if (key() !== this.context?.key) this.refresh(cx);`,
      `    if (key(this) !== this.context?.key) this.refresh(cx);`],
    [`this.lastLocation = null;`, `    this.entries = new Map(); this.folders = new Set(); this.pending = new Set(); this.marks = {};`,
      `    this.entries = new Map(); this.folders = new Set(); this.pending = new Set(); this.marks = {}; this.lastLocation = null;`],
    // Optional icons, from the file-icons mod (its icon table and SVGs stay where they are).
    ...(icons ? [
      [`from "./my-files-icons.js"`, `import { View, div, svg } from "gpui-kit";`,
        `import { View, div, svg, image } from "gpui-kit";
import { icon } from "./my-files-icons.js";`],
      [`.child(image(icon(`,
        `        .child(svg(\`mods/${FILES}/\${entry.dir ? "folder" : "file"}.svg\`).size(14).flex_none().text_color(t.muted))`,
        `        .child(image(icon(path, entry.dir, open, Boolean(settings().dark))).size(16).flex_none())`],
    ] : []),
  ];
}

// Applies the patches to a source. A marker already in the source means the
// patch is applied; a missing anchor is an error: Herdr changed the lines.
export function applyPatches(source, patches) {
  let out = source;
  for (const [marker, from, to] of patches) {
    if (out.includes(marker)) continue;
    if (!out.includes(from)) throw new Error(`anchor not found, Herdr changed it:\n${from}`);
    out = out.replace(from, to);
  }
  return out;
}

export default function wire({ home, herdr, patch }) {
  if (!existsSync(join(home, "mods", FILES))) herdr("do", "mod.clone", JSON.stringify({ name: "files", as: FILES }));
  // layout.clone also switches the window to the clone.
  if (!existsSync(join(home, "layouts", `${LAYOUT}.json`))) herdr("do", "layout.clone", JSON.stringify({ name: "main", as: LAYOUT }));

  // A mod can't import from another mod's folder: the clone gets its own copy,
  // refreshed on every install.
  cpSync(join(repo, "mods", MOD, "actions.js"), join(home, "mods", FILES, `${MOD}.js`));
  cpSync(join(repo, "mods", MOD, "panel.js"), join(home, "mods", FILES, `${MOD}-panel.js`));

  const files = join(home, "mods", FILES, "main.js");
  const table = join(home, "mods", "file-icons", "icons.js");
  const icons = existsSync(table);
  if (icons) {
    cpSync(table, join(home, "mods", FILES, "file-icons-table.js"));
    for (const f of ["my-files-icon-match.js", "my-files-icons.js"]) cpSync(join(repo, "scripts", "wire", f), join(home, "mods", FILES, f));
  }

  let source = readFileSync(files, "utf8");
  // Installed by an earlier version (one tab per click): put Herdr's line back first.
  const legacy = `
          : run("tab.new", { name: entry.name, mod: "${MOD}", props: { view: path, root: this.root, on: this.on } }))`;
  if (source.includes(legacy)) source = source.replace(`        .on_click((_e, cx) => entry.dir ? this.toggle(path, cx)${legacy}`, CLICK);
  try {
    source = applyPatches(migrateLastLocation(source), filePatches({ icons }));
  } catch (e) {
    throw new Error(`${files}: ${e.message}`);
  }
  if (source !== readFileSync(files, "utf8")) {
    writeFileSync(files, source);
    console.log(`patched ${files}`);
  }

  patch(join(home, "layouts", `${LAYOUT}.json`), `"mod": "${FILES}"`,
    `"mod": "files"`,
    `"mod": "${FILES}"`);

  herdr("do", "layout.switch", JSON.stringify({ name: LAYOUT }));
  const note = `right-click a file or folder in the Files panel of layout "${LAYOUT}".`;
  return { checks: [FILES], note: icons ? note : `${note} No file icons: they need mods/file-icons (herdr.dev/mods/cybertron288/file-icons), then install again.` };
}
