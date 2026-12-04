import process from "node:process";
process.env.TZ = "UTC";
import { test } from "node:test";
import assert from "node:assert/strict";
import { withLimitsBlock } from "../scripts/wire/usage-limits.mjs";
import { withUpdatesBlock } from "../scripts/wire/mods-updates.mjs";

const layout = () => ({
  id: "root", type: "row", children: [{ id: "work", type: "column", children: [
    { id: "tabs", type: "block", content: { mod: "tabs" }, size: { px: 42 } },
    { id: "status", type: "block", content: { mod: "workspace-status" }, size: { px: 28 } },
  ] }],
});

const LIMITS = { id: "usage-limits", type: "block", content: { mod: "usage-limits" }, size: { weight: 2.2 }, min: 130 };
const UPDATES = { id: "status-updates", type: "block", content: { mod: "mods-updates" }, size: { px: 110 } };

test("layout: a plain status block becomes a row with usage-limits after workspace-status", () => {
  const out = withLimitsBlock(layout(), "my-main.json");
  const row = out.children[0].children[1];
  assert.deepEqual(row, {
    id: "status", type: "row", size: { px: 28 }, resizable: false,
    children: [
      { id: "status-main", type: "block", content: { mod: "workspace-status" }, size: { weight: 1 } },
      LIMITS,
    ],
  });
  assert.deepEqual(out.children[0].children[0], layout().children[0].children[0]);
});

test("layout: an existing status row gets usage-limits between workspace-status and the notifier", () => {
  const out = withLimitsBlock(withUpdatesBlock(layout(), "f"), "f");
  const row = out.children[0].children[1];
  assert.deepEqual(row.children.map((c) => c.id), ["status-main", "usage-limits", "status-updates"]);
  assert.deepEqual(row.children[1], LIMITS);
});

test("layout: a second run changes nothing (null)", () => {
  assert.equal(withLimitsBlock(withLimitsBlock(layout(), "f"), "f"), null);
});

test("layout: no status block fails naming the file", () => {
  assert.throws(() => withLimitsBlock({ id: "root", type: "row", children: [] }, "my-main.json"), /my-main\.json: status block not found/);
});

test("hooks are order-independent: both wirings end with the same status row", () => {
  const limitsFirst = withUpdatesBlock(withLimitsBlock(layout(), "f"), "f");
  const updatesFirst = withLimitsBlock(withUpdatesBlock(layout(), "f"), "f");
  const ids = (out) => out.children[0].children[1].children.map((c) => c.id);
  assert.deepEqual(ids(limitsFirst), ["status-main", "usage-limits", "status-updates"]);
  assert.deepEqual(ids(updatesFirst), ["status-main", "usage-limits", "status-updates"]);
  assert.deepEqual(limitsFirst.children[0].children[1], updatesFirst.children[0].children[1]);
});

test("notifier hook: a status row made by the usage-limits hook still gets its block", () => {
  const out = withUpdatesBlock(withLimitsBlock(layout(), "f"), "f");
  const row = out.children[0].children[1];
  assert.deepEqual(row.children[2], UPDATES);
  assert.equal(withUpdatesBlock(out, "f"), null, "second run is a no-op");
});

const STATUS_MAIN = { id: "status-main", type: "block", content: { mod: "workspace-status" }, size: { weight: 1 } };

const layout0120 = () => ({
  id: "root", type: "row", children: [
    { id: "sidebar", type: "column", size: { px: 268 }, children: [
      { id: "sidebar-footer", type: "block", size: { px: 32 }, content: { mod: "sheet-side", props: { part: "foot" } } },
    ] },
    { id: "work", type: "column", resizable: false, children: [
      { id: "tabs", type: "block", size: { px: 46 }, content: { mod: "sheet-tabs" } },
      { id: "work-body", type: "row", resizable: false, children: [] },
      { id: "work-bottom", type: "row", size: { px: 8 }, children: [] },
    ] },
  ],
});

test("layout 0.1.20: appends a 32 px status row after work-bottom with workspace-status and usage-limits", () => {
  const out = withLimitsBlock(layout0120(), "my-main.json");
  const work = out.children[1];
  assert.equal(work.children.length, 4);
  assert.equal(work.children[2].id, "work-bottom");
  assert.deepEqual(work.children[3], {
    id: "status", type: "row", size: { px: 32 }, resizable: false,
    children: [STATUS_MAIN, LIMITS],
  });
  assert.equal(withLimitsBlock(out, "my-main.json"), null, "second run is a no-op");
});

test("layout 0.1.20: hooks are order-independent, align at 32 px, and are idempotent", () => {
  const limitsFirst = withUpdatesBlock(withLimitsBlock(layout0120(), "f"), "f");
  const updatesFirst = withLimitsBlock(withUpdatesBlock(layout0120(), "f"), "f");
  const expected = {
    id: "status", type: "row", size: { px: 32 }, resizable: false,
    children: [STATUS_MAIN, LIMITS, UPDATES],
  };
  assert.deepEqual(limitsFirst.children[1].children[3], expected);
  assert.deepEqual(updatesFirst.children[1].children[3], expected);
  assert.deepEqual(limitsFirst, updatesFirst);
  assert.equal(withLimitsBlock(limitsFirst, "f"), null);
  assert.equal(withUpdatesBlock(limitsFirst, "f"), null);
});
