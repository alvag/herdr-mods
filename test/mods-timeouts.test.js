// Herdr 0.1.14 gave exec() a timeout: 30 s by default, 10 min at most. A call
// that reaches the network or launches a program says how long it may take:
// a slow network needs more than the default, and a launch that hangs should
// not wait forever.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const MODS = "mods";

// The calls that talk to the network or start a program.
const NETWORK_OR_LAUNCH = [/lsRemoteArgs\(/, /curlArgs\(/, /\bcmd, args\b/];

// Every exec(...) call in a source, with its arguments.
function execCalls(source) {
  const calls = [];
  for (let i = 0; i < source.length; i++) {
    if (!source.startsWith("exec(", i)) continue;
    if (/[\w.]/.test(source[i - 1] ?? "")) continue;   // not a call of its own
    let depth = 0, j = i + "exec(".length - 1;
    for (; j < source.length; j++) {
      if (source[j] === "(") depth++;
      else if (source[j] === ")") { depth--; if (!depth) break; }
    }
    calls.push(source.slice(i, j + 1));
    i = j;
  }
  return calls;
}

const FILES = [
  "mods-updates/main.js",
  "file-actions/main.js",
  "open-in-editor/main.js",
  "usage-limits/main.js",
];

test("every call to the network or to a program says how long it may take", () => {
  const missing = [];
  for (const file of FILES) {
    const source = readFileSync(join(MODS, file), "utf8");
    for (const call of execCalls(source)) {
      if (!NETWORK_OR_LAUNCH.some((re) => re.test(call))) continue;
      if (!/timeout/.test(call)) missing.push({ file, call });
    }
  }
  assert.deepEqual(missing, [], `exec() calls without a timeout: ${JSON.stringify(missing, null, 2)}`);
});

test("the scanner finds the calls it should", () => {
  const calls = execCalls(readFileSync(join(MODS, "mods-updates/main.js"), "utf8"));
  assert.ok(calls.some((c) => c.includes("lsRemoteArgs()")), "the ls-remote call");
  assert.ok(calls.some((c) => c.includes("curlArgs(")), "the GitHub request");
  assert.ok(calls.every((c) => c.startsWith("exec(") && c.endsWith(")")), "every call is read whole");
  assert.ok(calls.length >= 2, "both calls are found");
});
