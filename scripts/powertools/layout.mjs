// Pure layout builder and keys.json merger for the Power Tools setup.
import { EXCLUDED_GLOBAL_KEYS } from "./config.mjs";

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
}

function requireNode(root, id, file) {
  const node = findNode(root, id);
  if (!node) throw new Error(`${file}: required node "${id}" not found, upstream layout changed`);
  return node;
}

// Builds the customized powertools layout from upstream herdr-powertools.json.
export function buildPowertoolsLayout(upstreamLayout, file = "herdr-powertools.json") {
  const layout = structuredClone(upstreamLayout);

  const sidebar = requireNode(layout, "sidebar", file);
  const sidebarTop = requireNode(layout, "sidebar-top", file);
  const sidebarFooter = requireNode(layout, "sidebar-footer", file);
  const statusRow = requireNode(layout, "status-row", file);
  const status = requireNode(layout, "status", file);
  const panelBody = requireNode(layout, "panel-body", file);

  delete layout.toast;

  sidebarTop.content = { ...sidebarTop.content, mod: "sheet-side" };
  sidebarFooter.content = { ...sidebarFooter.content, mod: "sheet-side" };
  sidebar.children = (sidebar.children ?? []).filter((c) => c.id !== "usage-side");
  status.content = { ...status.content, mod: "workspace-status" };

  statusRow.children = (statusRow.children ?? []).filter((c) => c.id !== "spotify-status");
  if (!statusRow.children.some((c) => c.id === "usage-limits")) {
    const statusIndex = statusRow.children.findIndex((c) => c.id === "status");
    const usageBlock = {
      id: "usage-limits",
      type: "block",
      content: { mod: "usage-limits" },
      size: { weight: 2.2 },
      min: 130,
    };
    if (statusIndex >= 0) statusRow.children.splice(statusIndex + 1, 0, usageBlock);
    else statusRow.children.unshift(usageBlock);
  }

  panelBody.children ??= [];
  if (!panelBody.children.some((c) => c.id === "reviewer")) {
    panelBody.children.push({
      id: "reviewer",
      type: "block",
      content: { mod: "reviewer" },
    });
  }

  layout.children ??= [];
  if (!layout.children.some((c) => c.id === "desktop-notifications")) {
    layout.children.push({
      id: "desktop-notifications",
      type: "block",
      content: { mod: "desktop-notifications" },
      size: { px: 0 },
    });
  }

  layout.link_handlers = ["image-viewer", "editor-links"];
  return layout;
}

// Merges upstream Power Tools keybindings into currentKeys without overwriting
// any existing binding and while skipping excluded global keys.
export function mergePowertoolsKeys(currentKeys, upstreamKeys, excludedGlobalKeys = EXCLUDED_GLOBAL_KEYS) {
  const keys = currentKeys ? structuredClone(currentKeys) : {};
  const excluded = new Set(excludedGlobalKeys);
  const added = [];

  for (const [section, bindings] of Object.entries(upstreamKeys ?? {})) {
    if (!bindings || typeof bindings !== "object" || Array.isArray(bindings)) continue;
    let target = keys[section];
    for (const [key, action] of Object.entries(bindings)) {
      if (section === "global" && excluded.has(key)) continue;
      if (target && Object.hasOwn(target, key)) continue;
      if (!target) {
        target = {};
        keys[section] = target;
      }
      target[key] = action;
      added.push({ section, key, action });
    }
  }

  return { keys, changed: added.length > 0, added };
}
