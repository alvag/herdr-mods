// The patches the open-in-editor hook applies to Herdr's menu and spaces mods.
// They must survive a Herdr update and keep the space right-click menu working.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { applyPatches, menuPatches, spacesPatches } from "../scripts/wire/open-in-editor.mjs";

const MENU = join(homedir(), ".config", "herdr-app", "mods", "menu", "main.js");
const SPACES = join(homedir(), ".config", "herdr-app", "mods", "spaces", "main.js");
const fileManager = { darwin: "Finder", win32: "Explorer" }[process.platform];
const installed = existsSync(MENU) && existsSync(SPACES);

test("the patches apply to Herdr's installed menu and spaces mods", { skip: !installed }, () => {
  const menuOut = applyPatches(readFileSync(MENU, "utf8"), menuPatches({ fileManager }));
  assert.match(menuOut, /\["Open in VS Code", "open-in-editor"/);
  assert.match(menuOut, /\["Open in WebStorm", "open-in-editor"/);
  assert.match(menuOut, /openOverlay\(\{ mod: "open-in-editor", kind: "dialog"/);
  assert.match(menuOut, /`mods\/open-in-editor\/\$\{it\[2\]\.editor\}\.svg`/);
  if (fileManager) assert.match(menuOut, new RegExp(`\\["Open in ${fileManager}", "open-in-editor"`));

  const spacesOut = applyPatches(readFileSync(SPACES, "utf8"), spacesPatches({ fileManager }));
  assert.match(spacesOut, /mod: "my-menu"/);
  assert.match(spacesOut, new RegExp(`width: 200, height: ${fileManager ? 361 : 330},`));
});

test("installing the open-in-editor patches again changes nothing", { skip: !installed }, () => {
  const menuOnce = applyPatches(readFileSync(MENU, "utf8"), menuPatches({ fileManager }));
  const menuTwice = applyPatches(menuOnce, menuPatches({ fileManager }));
  assert.equal(menuTwice, menuOnce);

  const spacesOnce = applyPatches(readFileSync(SPACES, "utf8"), spacesPatches({ fileManager }));
  const spacesTwice = applyPatches(spacesOnce, spacesPatches({ fileManager }));
  assert.equal(spacesTwice, spacesOnce);
});

test("a missing anchor in the menu mod is named instead of applied wrongly", { skip: !installed }, () => {
  const broken = readFileSync(MENU, "utf8").replace(
    /\["Close", "space\.close", \{ id: tg\.id \}\],/,
    '["Close", "space.close.changed", { id: tg.id }],',
  );
  assert.throws(() => applyPatches(broken, menuPatches({ fileManager })), /anchor not found/);
});
