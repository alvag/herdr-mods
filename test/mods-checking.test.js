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

    const chain = 'const el = () => new Proxy({}, { get: (_t, k) => k === "then" ? undefined : (..._a) => el() });';
    const pkg = (main) => JSON.stringify({ type: "module", main });
    for (const [name, main, exports] of [
      ["herdr", "index.js", herdrExports],
      ["gpui-kit", "index.js", `${chain}\nexport class View {}\nexport function div() { return el(); }\nexport function svg() { return el(); }\nexport function image() { return el(); }`],
      ["gpui-base", "index.js", `${chain}\nexport function h_flex() { return el(); }\nexport function v_flex() { return el(); }\nexport class HoverCard { static new() { return el(); } }`],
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

test("mods-updates pauses checks when window().visible is false and resumes on render", () => {
  const herdrExports = `
globalThis.__state = {};
globalThis.__execCalls = 0;
globalThis.__visible = false;
export async function exec() {
  globalThis.__execCalls++;
  return { code: 0, stdout: "b".repeat(40) + "\\trefs/heads/main\\n", stderr: "" };
}
export function notify() {}
export function run() {}
export function setShared(k, v) { globalThis.__state[k] = v; }
export function shared(k) { return globalThis.__state[k]; }
export function theme() { return {}; }
export const window = () => ({ platform: "macos", visible: globalThis.__visible });
export function checking() { return false; }
`;
  const out = runInIsolatedMod("mods-updates", herdrExports, (modDst) => `
import { writeFileSync } from "node:fs";
import { join } from "node:path";
writeFileSync(join("${modDst}", "version.js"), 'export default { mods: { "file-actions": "a".repeat(40) }, source: null, external: {} };');
const { default: Mod } = await import("${pathToFileURL(join(modDst, "main.js")).href}");
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
const timers = [];
const makeCx = () => ({
  spawn(fn) { fn(makeCx()); },
  timer: { after(ms, cb) { timers.push({ ms, cb }); return { cancel() {} }; } },
  notify() {},
});

// Case 1: starts hidden -> no check, no timer; resumes on render when visible.
const m = new Mod();
m.init({}, makeCx());
await flush();
const afterHiddenInit = { execs: globalThis.__execCalls, timers: timers.length };

m.render(makeCx());
await flush();
const afterHiddenRender = { execs: globalThis.__execCalls, timers: timers.length };

globalThis.__visible = true;
m.render(makeCx());
await flush();
const afterVisibleRender = { execs: globalThis.__execCalls, timers: timers.length };

// Case 2: timer fires while hidden -> pauses without checking or rescheduling.
globalThis.__state["herdr-mods.updates"].checked -= 25 * 60 * 60 * 1000;
globalThis.__visible = false;
const nextTimer = timers.shift();
nextTimer.cb();
await flush();
const afterHiddenWake = { execs: globalThis.__execCalls, timers: timers.length };

// Becoming visible again wakes the paused loop via render(cx).
globalThis.__visible = true;
m.render(makeCx());
await flush();
const afterResumeRender = { execs: globalThis.__execCalls, timers: timers.length };

// Extra render while already running must not duplicate checks.
m.render(makeCx());
await flush();
const afterSecondRender = { execs: globalThis.__execCalls, timers: timers.length };

console.log(JSON.stringify({
  afterHiddenInit,
  afterHiddenRender,
  afterVisibleRender,
  afterHiddenWake,
  afterResumeRender,
  afterSecondRender,
}));
`);
  const res = JSON.parse(out);
  assert.deepEqual(res.afterHiddenInit, { execs: 0, timers: 0 });
  assert.deepEqual(res.afterHiddenRender, { execs: 0, timers: 0 });
  assert.deepEqual(res.afterVisibleRender, { execs: 1, timers: 1 });
  assert.deepEqual(res.afterHiddenWake, { execs: 1, timers: 0 });
  assert.deepEqual(res.afterResumeRender, { execs: 2, timers: 1 });
  assert.deepEqual(res.afterSecondRender, { execs: 2, timers: 1 });
});

test("usage-limits skips ticks when window().visible is false and resumes due fetches on render", () => {
  const herdrExports = `
globalThis.__state = {};
globalThis.__execCalls = 0;
globalThis.__visible = false;
export async function exec() {
  globalThis.__execCalls++;
  return { code: 0, stdout: "{}", stderr: "" };
}
export function focused() { return { terminal: null }; }
export function theme() { return {}; }
export function props() { return {}; }
export function shared(k) { return globalThis.__state[k]; }
export function setShared(k, v) { globalThis.__state[k] = v; }
export function appHome() { return "/tmp"; }
export function checking() { return false; }
export const window = () => ({ platform: "macos", visible: globalThis.__visible });
`;
  const out = runInIsolatedMod("usage-limits", herdrExports, (modDst) => `
import Mod from "${pathToFileURL(join(modDst, "main.js")).href}";
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
let everyCb = null;
let notifies = 0;
const makeCx = () => ({
  spawn(fn) { fn(makeCx()); },
  timer: {
    every(_ms, cb) { everyCb = cb; return { cancel() {} }; },
    after(_ms, _cb) { return { cancel() {} }; },
  },
  notify() { notifies++; },
});

// Starts hidden: init must not fetch or notify.
const m = new Mod();
m.init({}, makeCx());
await flush();
const afterHiddenInit = { execs: globalThis.__execCalls, notifies };

// Render while still hidden stays idle.
m.render(makeCx());
await flush();
const afterHiddenRender = { execs: globalThis.__execCalls, notifies };

// Becomes visible: render resumes via tick(cx, false) and fetches initial providers.
globalThis.__visible = true;
m.render(makeCx());
await flush();
const afterVisibleRender = { execs: globalThis.__execCalls, notifies };

// Hidden tick does not fetch or notify.
globalThis.__visible = false;
everyCb(makeCx());
await flush();
const afterHiddenTick = { execs: globalThis.__execCalls, notifies };

// Becoming visible before interval elapsed notifies without re-fetching (force=false).
globalThis.__visible = true;
m.render(makeCx());
await flush();
const afterEarlyResume = { execs: globalThis.__execCalls, notifies };

// Age lastFetch beyond FETCH_EVERY while hidden: hidden tick still skips.
for (const k of Object.keys(m.lastFetch)) m.lastFetch[k] -= 400;
globalThis.__visible = false;
everyCb(makeCx());
await flush();
const afterStaleHiddenTick = { execs: globalThis.__execCalls, notifies };

// Becoming visible now fetches due providers.
globalThis.__visible = true;
m.render(makeCx());
await flush();
const afterDueResume = { execs: globalThis.__execCalls, notifies };

// Another render while visible and unpaused does not re-trigger tick.
m.render(makeCx());
await flush();
const afterExtraRender = { execs: globalThis.__execCalls, notifies };

console.log(JSON.stringify({
  afterHiddenInit,
  afterHiddenRender,
  afterVisibleRender,
  afterHiddenTick,
  afterEarlyResume,
  afterStaleHiddenTick,
  afterDueResume,
  afterExtraRender,
}));
`);
  const res = JSON.parse(out);
  assert.deepEqual(res.afterHiddenInit, { execs: 0, notifies: 0 });
  assert.deepEqual(res.afterHiddenRender, { execs: 0, notifies: 0 });
  assert.ok(res.afterVisibleRender.execs > 0, "expected initial provider fetches on resume");
  assert.deepEqual(res.afterHiddenTick, res.afterVisibleRender, "hidden tick must not fetch or notify");
  assert.equal(res.afterEarlyResume.execs, res.afterVisibleRender.execs, "early resume must not force-refetch");
  assert.ok(res.afterEarlyResume.notifies > res.afterHiddenTick.notifies, "early resume should still notify");
  assert.deepEqual(res.afterStaleHiddenTick, res.afterEarlyResume, "stale hidden tick must still skip");
  assert.ok(res.afterDueResume.execs > res.afterStaleHiddenTick.execs, "due resume must fetch elapsed providers");
  assert.deepEqual(res.afterExtraRender, res.afterDueResume, "extra render when not paused must not re-tick");
});
