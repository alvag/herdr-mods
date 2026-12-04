// Wires mods-updates into the status bar of the my-main layout: a legacy
// `status` block becomes a row (workspace-status + 110 px notifier), and a
// Herdr 0.1.20 layout without `status` gets a 32 px `status` row appended to
// `work`. Edits the layout JSON, so it can run again.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MOD = "mods-updates";
const LAYOUT = "my-main";
const STATUS_ROW_PX = 32;

const find = (node, test) => test(node) ? node : (node.children ?? []).reduce((hit, c) => hit ?? find(c, test), null);
const statusMain = () => ({ id: "status-main", type: "block", content: { mod: "workspace-status" }, size: { weight: 1 } });
const updatesBlock = () => ({ id: "status-updates", type: "block", content: { mod: MOD }, size: { px: 110 } });

// The layout with the notifier added, or null when it's already there.
export function withUpdatesBlock(layout, file) {
  if (find(layout, (n) => n.content?.mod === MOD)) return null;
  const out = structuredClone(layout);
  const status = find(out, (n) => n.id === "status");
  if (!status) {
    const work = find(out, (n) => n.id === "work" && Array.isArray(n.children));
    if (!work) throw new Error(`${file}: status block not found, Herdr changed it`);
    work.children.push({
      id: "status", type: "row", size: { px: STATUS_ROW_PX }, resizable: false,
      children: [statusMain(), updatesBlock()],
    });
    return out;
  }
  // Another wire hook (usage-limits) may have made the status a row already.
  if (status.type === "row") {
    status.children.push(updatesBlock());
    return out;
  }
  const { size } = status;
  const main = { ...status, id: "status-main", size: { weight: 1 } };
  for (const k of Object.keys(status)) delete status[k];
  Object.assign(status, {
    id: "status", type: "row", size, resizable: false,
    children: [main, updatesBlock()],
  });
  return out;
}

export default function wire({ home, herdr }) {
  // layout.clone also switches the window to the clone.
  if (!existsSync(join(home, "layouts", `${LAYOUT}.json`))) herdr("do", "layout.clone", JSON.stringify({ name: "main", as: LAYOUT }));
  const file = join(home, "layouts", `${LAYOUT}.json`);
  const next = withUpdatesBlock(JSON.parse(readFileSync(file, "utf8")), file);
  if (next) {
    writeFileSync(file, JSON.stringify(next, null, 2) + "\n");
    console.log(`patched ${file}`);
  }
  return { note: `an indicator appears in the status bar of layout "${LAYOUT}" when herdr-mods has an update.` };
}
