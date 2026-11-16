// Wires open-in-editor into the space right-click menu.
//
// Herdr's own `menu` and `spaces` mods are read-only, so this clones them as
// `my-menu` and `my-spaces`, and clones the `main` layout as `my-main` with
// its sidebar pointing at `my-spaces`. Clones don't receive Herdr's updates.
import { existsSync } from "node:fs";
import { join } from "node:path";

export const MOD = "open-in-editor";
export const MENU = "my-menu";
export const SPACES = "my-spaces";
const LAYOUT = "my-main";

// The patches to the menu mod, in order. Each one is [marker, from, to]:
// a source that already has the marker is left alone (installing again is
// safe), `from` is the text it replaces.
export function menuPatches({ mod = MOD, menu = MENU, fileManager } = {}) {
  const patches = [
    // The Open in VS Code / WebStorm rows, the dialog overlay, and the icon.
    [`"${mod}", { editor: "vscode"`,
      `        ["Close", "space.close", { id: tg.id }],`,
      `        ["Open in VS Code", "${mod}", { editor: "vscode", space: tg.id }],
        ["Open in WebStorm", "${mod}", { editor: "webstorm", space: tg.id }],
        ["Close", "space.close", { id: tg.id }],`],
    [`mod: "${mod}", kind: "dialog"`,
      `    else run(it[1], it[2]);`,
      `    else if (it[1] === "${mod}") openOverlay({ mod: "${mod}", kind: "dialog", width: 460, height: 112, props: it[2] });
    else run(it[1], it[2]);`],
    [`\`mods/${mod}/\${it[2].editor}.svg\``,
      `svg(menuIcon(it[1]))`,
      `svg(it[1] === "${mod}" ? \`mods/${mod}/\${it[2].editor}.svg\` : menuIcon(it[1]))`],
  ];
  if (fileManager) {
    patches.push(
      [`editor: "finder"`,
        `        ["Open in WebStorm", "${mod}", { editor: "webstorm", space: tg.id }],`,
        `        ["Open in WebStorm", "${mod}", { editor: "webstorm", space: tg.id }],
        ["Open in ${fileManager}", "${mod}", { editor: "finder", space: tg.id }],`],
    );
  }
  return patches;
}

// The patches to the spaces mod, in order.
export function spacesPatches({ menu = MENU, fileManager } = {}) {
  const height = fileManager ? 361 : 330;
  const patches = [
    [`mod: "${menu}"`,
      `openOverlay({ mod: "menu", kind: "popup", width: 200, height: 260,`,
      `openOverlay({ mod: "${menu}", kind: "popup", width: 200, height: ${height},`],
  ];
  if (fileManager) {
    patches.push(
      [`width: 200, height: 361,`, `width: 200, height: 330,`, `width: 200, height: 361,`],
    );
  }
  return patches;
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
  if (!existsSync(join(home, "mods", MENU))) herdr("do", "mod.clone", JSON.stringify({ name: "menu", as: MENU }));
  if (!existsSync(join(home, "mods", SPACES))) herdr("do", "mod.clone", JSON.stringify({ name: "spaces", as: SPACES }));
  // layout.clone also switches the window to the clone.
  if (!existsSync(join(home, "layouts", `${LAYOUT}.json`))) herdr("do", "layout.clone", JSON.stringify({ name: "main", as: LAYOUT }));

  const fileManager = { darwin: "Finder", win32: "Explorer" }[process.platform];

  const menu = join(home, "mods", MENU, "main.js");
  for (const p of menuPatches({ fileManager })) patch(menu, ...p);

  const spaces = join(home, "mods", SPACES, "main.js");
  for (const p of spacesPatches({ fileManager })) patch(spaces, ...p);

  patch(join(home, "layouts", `${LAYOUT}.json`), `"mod": "${SPACES}"`,
    `"mod": "spaces"`,
    `"mod": "${SPACES}"`);

  herdr("do", "layout.switch", JSON.stringify({ name: LAYOUT }));
  return { checks: [MENU, SPACES], note: `right-click a space in the sidebar of layout "${LAYOUT}".` };
}
