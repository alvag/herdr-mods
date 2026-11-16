// Herdr 0.1.16 added checking(): true while herdr-app check loads a mod.
// Our mods that run programs or hit the network must stay idle during a check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = join(fileURLToPath(import.meta.url), "..", "..");

function runInIsolatedMod(modName, herdrExports, runnerSource) {
  const tmp = mkdtempSync(join(tmpdir(), `${modName}-check-`));
  try {
    const modSrc = join(repo, "mods", modName);
    const modDst = join(tmp, modName);
    cpSync(modSrc, modDst, { recursive: true });

    const pkg = (main) => JSON.stringify({ type: "module", main });
    for (const [name, main, exports] of [
      ["herdr", "index.js", herdrExports],
      ["gpui-kit", "index.js", "export class View {}\nexport function div() { return {}; }\nexport function svg() { return {}; }\nexport function image() { return {}; }"],
      ["gpui-base", "index.js", "export function h_flex() { return {}; }\nexport function v_flex() { return {}; }\nexport class HoverCard { static new() { return {}; } }"],
    ]) {
      mkdirSync(join(modDst, "node_modules", name), { recursive: true });
      writeFileSync(join(modDst, "node_modules", name, "package.json"), pkg(main));
      writeFileSync(join(modDst, "node_modules", name, main), exports);
    }

    writeFileSync(join(tmp, "run.mjs"), runnerSource(modDst));
    return execFileSync(process.execPath, ["run.mjs"], { cwd: tmp, encoding: "utf8" });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

test("mods-updates does not run git, curl or version checks during herdr-app check", () => {
  const herdrExports = `
export function exec() { throw new Error("exec called during check"); }
export function notify() {}
export function run() {}
export function setShared() {}
export function shared() { return {}; }
export function theme() { return {}; }
export const window = () => ({ platform: "macos" });
export function checking() { return true; }
`;
  const out = runInIsolatedMod("mods-updates", herdrExports, (modDst) => `
import { writeFileSync } from "node:fs";
import { join } from "node:path";
// Give the mod something to check, otherwise it returns early for a different reason.
writeFileSync(join("${modDst}", "version.js"), 'export default { mods: { "file-actions": "a".repeat(40) }, source: null, external: {} };');
const { default: Mod } = await import("${pathToFileURL(join(modDst, "main.js")).href}");
const m = new Mod();
const result = await m.check();
console.log(JSON.stringify({ result }));
`);
  assert.equal(JSON.parse(out).result, true);
});

test("usage-limits does not run provider scripts or session.sh during herdr-app check", () => {
  const herdrExports = `
export function exec() { throw new Error("exec called during check"); }
export function focused() { return {}; }
export function theme() { return {}; }
export function props() { return {}; }
export function shared() { return {}; }
export function setShared() {}
export function appHome() { return "/tmp"; }
export function checking() { return true; }
`;
  const out = runInIsolatedMod("usage-limits", herdrExports, (modDst) => `
import Mod from "${pathToFileURL(join(modDst, "main.js")).href}";
const m = new Mod();
m.tick({ spawn: () => {}, timer: { every: () => {} }, notify: () => {} }, true);
m.fetch({ id: "claude", helper: "helpers/claude-usage.sh", parse: (x) => x }, { spawn: () => {}, timer: { after: () => () => {} }, notify: () => {} });
m.readSession({ spawn: () => {}, timer: { after: () => () => {} }, notify: () => {} });
console.log(JSON.stringify({ ok: true }));
`);
  assert.equal(JSON.parse(out).ok, true);
});
