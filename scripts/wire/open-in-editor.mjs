// Wires open-in-editor into the space right-click menu.
//
// Herdr's own `sheet-side` mod is read-only, so this clones it as
// `my-sheet-side`, and clones the `main` layout as `my-main` with only its
// `spaces` block pointing at `my-sheet-side`. Clones don't receive Herdr's updates.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const MOD = "open-in-editor";
export const SHEET_SIDE = "my-sheet-side";
const LAYOUT = "my-main";

const find = (node, test) => test(node) ? node : (node.children ?? []).reduce((hit, c) => hit ?? find(c, test), null);

// The patches to my-sheet-side/menus.js, in order. Each one is [marker, from, to]:
// a source that already has the marker is left alone (installing again is safe),
// `from` is the text it replaces.
export function menusPatches({ mod = MOD, fileManager } = {}) {
  const patches = [
    [`mod: "${mod}", kind: "dialog"`,
      `    const { space: id } = this.options;`,
      `    const { space: id } = this.options;
    const openIn = (label, editor) => ({ label, icon: \`mods/${mod}/\${editor}.svg\`, action: () => {
      closeOverlay(props().overlay);
      openOverlay({ mod: "${mod}", kind: "dialog", width: 460, height: 112, props: { editor, space: id } });
    } });`],
    [`openIn("Open in VS Code", "vscode")`,
      `      { ...command("Close", "x", "space.close"), separated: true },`,
      `      openIn("Open in VS Code", "vscode"),
      openIn("Open in WebStorm", "webstorm"),
      { ...command("Close", "x", "space.close"), separated: true },`],
    [`item.icon.includes("/") ? svg(item.icon)`,
      `.child(icon(item.icon, 14).text_color(t.muted))`,
      `.child((item.icon.includes("/") ? svg(item.icon).size(14).flex_none() : icon(item.icon, 14)).text_color(t.muted))`],
  ];
  if (fileManager) {
    patches.push(
      [`openIn("Open in ${fileManager}", "finder")`,
        `      openIn("Open in WebStorm", "webstorm"),`,
        `      openIn("Open in WebStorm", "webstorm"),
      openIn("Open in ${fileManager}", "finder"),`],
    );
  }
  return patches;
}

// The patches to my-sheet-side/spaces.js, in order.
export function spacesPatches({ sheetSide = SHEET_SIDE, fileManager } = {}) {
  const height = fileManager ? 400 : 368;
  return [
    [`mod: "${sheetSide}", kind: "popup", width: 216,`,
      `openOverlay({ mod: "sheet-side", kind: "popup", width: 216,`,
      `openOverlay({ mod: "${sheetSide}", kind: "popup", width: 216,`],
    [`mod: "${sheetSide}", kind: "popup", width: 216, height: ${height}, props: { menu: "space"`,
      `mod: "${sheetSide}", kind: "popup", width: 216, height: 260, props: { menu: "space"`,
      `mod: "${sheetSide}", kind: "popup", width: 216, height: ${height}, props: { menu: "space"`],
  ];
}

// The layout with only the `spaces` block switched to `my-sheet-side`, or null when already switched.
export function withSpacesMod(layout, file, { sheetSide = SHEET_SIDE } = {}) {
  const node = find(layout, (n) => n.id === "spaces");
  if (!node) throw new Error(`${file}: spaces block not found, Herdr changed it`);
  if (node.content?.mod === sheetSide) return null;
  if (node.content?.mod !== "sheet-side") {
    throw new Error(`${file}: expected spaces block mod "sheet-side", found ${JSON.stringify(node.content?.mod)}`);
  }
  const out = structuredClone(layout);
  find(out, (n) => n.id === "spaces").content.mod = sheetSide;
  return out;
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
  if (!existsSync(join(home, "mods", SHEET_SIDE))) herdr("do", "mod.clone", JSON.stringify({ name: "sheet-side", as: SHEET_SIDE }));
  // layout.clone also switches the window to the clone.
  if (!existsSync(join(home, "layouts", `${LAYOUT}.json`))) herdr("do", "layout.clone", JSON.stringify({ name: "main", as: LAYOUT }));

  const fileManager = { darwin: "Finder", win32: "Explorer" }[process.platform];

  const menus = join(home, "mods", SHEET_SIDE, "menus.js");
  for (const p of menusPatches({ fileManager })) patch(menus, ...p);

  const spaces = join(home, "mods", SHEET_SIDE, "spaces.js");
  for (const p of spacesPatches({ fileManager })) patch(spaces, ...p);

  const file = join(home, "layouts", `${LAYOUT}.json`);
  const next = withSpacesMod(JSON.parse(readFileSync(file, "utf8")), file);
  if (next) {
    writeFileSync(file, JSON.stringify(next, null, 2) + "\n");
    console.log(`patched ${file}`);
  }

  herdr("do", "layout.switch", JSON.stringify({ name: LAYOUT }));
  return { checks: [SHEET_SIDE], note: `right-click a space in the sidebar of layout "${LAYOUT}".` };
}
