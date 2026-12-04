// Configuration for the portable Herdr Power Tools installation.

export const LAYOUT_NAME = "powertools";
export const POWERTOOLS_REPO = "stefanoginella/herdr-powertools";

export const POWERTOOLS_MODS = [
  { name: "back-and-forward", sourcePath: "packages/back-and-forward/mods/back-and-forward" },
  { name: "file-editor", sourcePath: "packages/file-editor/mods/file-editor" },
  { name: "editor-links", sourcePath: "packages/file-editor/mods/editor-links" },
  { name: "file-explorer", sourcePath: "packages/file-explorer/mods/file-explorer" },
  { name: "git-diff", sourcePath: "packages/git-diff/mods/git-diff" },
  { name: "git-panel", sourcePath: "packages/git-panel/mods/git-panel" },
  { name: "go-to-file", sourcePath: "packages/go-to-file/mods/go-to-file" },
  { name: "mark-agents-unread", sourcePath: "packages/mark-agents-unread/mods/mark-agents-unread" },
  { name: "powertools-settings", sourcePath: "packages/powertools-settings/mods/powertools-settings" },
  { name: "project-search", sourcePath: "packages/project-search/mods/project-search" },
  { name: "quick-actions", sourcePath: "packages/quick-actions/mods/quick-actions" },
  { name: "spaces-sidebar", sourcePath: "packages/spaces-sidebar/mods/spaces-sidebar" },
  { name: "tabs-names", sourcePath: "packages/hide-names/mods/tabs-names" },
  { name: "pane-names", sourcePath: "packages/hide-names/mods/pane-names" },
];

export const EXTERNAL_MODS = [
  { name: "reviewer", repo: "vytasgavelis/herdr-reviewer", sourcePath: "mods/reviewer" },
  { name: "desktop-notifications", repo: "benjaminsicard/herdr-mods", sourcePath: "desktop-notifications/mods/desktop-notifications" },
  { name: "image-viewer", repo: "dougcunha/herdr-mods", sourcePath: "image-viewer-app/mods/image-viewer" },
  { name: "usage-limits", repo: "nozikov/herdr-usage-limits", sourcePath: "mods/usage-limits" },
];

export const EXCLUDED_MODS = ["spotify-mini", "hide-names", "side-names", "toast-names", "agent-usage"];

export const EXCLUDED_GLOBAL_KEYS = [
  "cmd-shift-h",
  "cmd-shift-u",
  "ctrl-cmd-m",
  "ctrl-cmd-p",
  "ctrl-cmd-left",
  "ctrl-cmd-right",
  "ctrl-cmd-up",
  "ctrl-cmd-down",
  "ctrl-cmd-l",
];

export const ALL_MOD_NAMES = [...POWERTOOLS_MODS, ...EXTERNAL_MODS].map((m) => m.name);
