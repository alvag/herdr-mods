// Marker-guarded source patches for Power Tools mods (spaces-sidebar and tabs-names).

const normalizeLineEndings = (text) => text.replace(/\r\n?/g, "\n");

// Applies [marker, from, to] patches in order. A marker already present means
// the patch is applied; a missing anchor throws naming `label` when provided.
export function applyPatches(source, patches, label) {
  let out = normalizeLineEndings(source);
  for (const [marker, from, to] of patches) {
    const normMarker = normalizeLineEndings(marker);
    const normFrom = normalizeLineEndings(from);
    const normTo = normalizeLineEndings(to);
    if (out.includes(normMarker)) continue;
    if (!out.includes(normFrom)) {
      const prefix = label ? `${label}: ` : "";
      throw new Error(`${prefix}anchor not found, upstream changed it:\n${normFrom}`);
    }
    out = out.replace(normFrom, () => normTo);
  }
  return out;
}

// Patches for spaces-sidebar/main.js:
// - allow filing individual linked worktrees into folders independently of their main repo
// - keep linked worktrees from hijacking projects[repo] folder memory
// - render a branch icon + 2-letter parent-colored repo badge when a worktree is inside a folder
export function spacesSidebarMainPatches() {
  return [
    [
      "function repoBadge(name)",
      `function spaceAvatar(name) {
  return EMOJI.exec(name)?.[0] ?? ([...name][0]?.toUpperCase() ?? "?");
}`,
      `function spaceAvatar(name) {
  return EMOJI.exec(name)?.[0] ?? ([...name][0]?.toUpperCase() ?? "?");
}

function repoBadge(name) {
  const parts = String(name ?? "").split(/[-_.\\s/]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name ?? "?").slice(0, 2).toUpperCase() || "?";
}`,
    ],
    [
      "if (g) return g.linked ? null : `repo:${g.repo}`;",
      `  // What a space's place in the folders is remembered by: its repo, else its folder; nothing at home.
  // \`loc\`: its spaceLocations() entry.
  projectKey(w, loc) {
    const k = loc.key;
    const g = this.git[k];
    if (g) return \`repo:\${g.repo}\`;`,
      `  // What a space's place in the folders is remembered by: its repo, else its folder; nothing at home.
  // Linked worktrees return null so filing a single worktree into a task folder doesn't hijack its repo.
  // \`loc\`: its spaceLocations() entry.
  projectKey(w, loc) {
    const k = loc.key;
    const g = this.git[k];
    if (g) return g.linked ? null : \`repo:\${g.repo}\`;`,
    ],
    [
      "this.mainSpaceByRepo = mainByRepo;",
      `    const byId = new Map(list.map((r) => [r.w.id, r]));
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => Boolean(r.g?.linked && mains.has(r.g.repo));
    const keys = {};
    for (const r of list) keys[r.w.id] = this.projectKey(r.w, loc(r.w));
    this.keys = keys;
    this.stackMap = {};
    for (const r of list) this.stackMap[r.w.id] = this.stacksOf(r.w, r.g?.top ?? loc(r.w).cwd);

    const m = model.load();`,
      `    const byId = new Map(list.map((r) => [r.w.id, r]));
    const m = model.load();
    const mainByRepo = new Map();
    for (const r of list) if (r.g && !r.g.linked && !mainByRepo.has(r.g.repo)) mainByRepo.set(r.g.repo, r.w.id);
    this.mainSpaceByRepo = mainByRepo;
    const mains = new Set(mainByRepo.keys());
    const mainFolder = (repo) => model.folderOf(m, mainByRepo.get(repo))?.id ?? null;
    const nested = (r) => {
      if (!r.g?.linked || !mains.has(r.g.repo)) return false;
      if (!model.has(m, r.w.id)) return true;
      return (model.folderOf(m, r.w.id)?.id ?? null) === mainFolder(r.g.repo);
    };
    const keys = {};
    for (const r of list) keys[r.w.id] = this.projectKey(r.w, loc(r.w));
    this.keys = keys;
    this.stackMap = {};
    for (const r of list) this.stackMap[r.w.id] = this.stacksOf(r.w, r.g?.top ?? loc(r.w).cwd);
`,
    ],
    [
      "(d.id === w.id || (!tree && d.id === at.node))",
      `      .when(Boolean(o) && d?.kind === "space" && d.id === at.node, (el) => el.opacity(0.5))`,
      `      .when(Boolean(o) && d?.kind === "space" && (d.id === w.id || (!tree && d.id === at.node)), (el) => el.opacity(0.5))`,
    ],
    [
      "id: tree ? w.id : at.node, kids: tree ? [] : at.kids, fixed: false",
      `        // A worktree row stays under its repo's space: it's clicked, never dragged.
        this.drag = { kind: "space", id: at.node, kids: at.kids, fixed: Boolean(tree), row: w.id, on: w.machine ?? null };`,
      `        // A worktree row drags on its own so it can be filed into a task folder without its repo.
        this.drag = { kind: "space", id: tree ? w.id : at.node, kids: tree ? [] : at.kids, fixed: false, row: w.id, on: w.machine ?? null };`,
    ],
    [
      ".when(!tree && Boolean(at.folder && g?.linked), el => {",
      `          .when(!tree && letters, el => el.child(div().relative().size(18).flex_none()
            .child(this.letterMark(label, fill))
            .when(sessions > 0, el => el.child(this.sessionBadge(sessions, urgent, on, t)))))
          .when(!tree && !letters, el => el.child(this.dotMark(emoji, fill, sessions > 0 ? this.sessionBadge(sessions, urgent, on, t, "dot") : null)))`,
      `          .when(!tree && Boolean(at.folder && g?.linked), el => {
            const parentId = this.mainSpaceByRepo?.get(g.repo);
            const badgeFill = markFill(t, (shared("space.colors") ?? {})[parentId ?? w.id], true);
            return el.gap(6)
              .child(svg("mods/workspace-chrome/branch.svg").size(13).flex_none().text_color(t.dim))
              .child(div().relative().flex_none()
                .child(h_flex().h(17).min_w(22).px(4).rounded(4).bg(badgeFill).items_center().justify_center()
                  .text_size(9.5).font_bold().text_color("#ffffff").child(repoBadge(names.repo(g.name))))
                .when(sessions > 0, el => el.child(this.sessionBadge(sessions, urgent, on, t))));
          })
          .when(!tree && !(at.folder && g?.linked) && letters, el => el.child(div().relative().size(18).flex_none()
            .child(this.letterMark(label, fill))
            .when(sessions > 0, el => el.child(this.sessionBadge(sessions, urgent, on, t)))))
          .when(!tree && !(at.folder && g?.linked) && !letters, el => el.child(this.dotMark(emoji, fill, sessions > 0 ? this.sessionBadge(sessions, urgent, on, t, "dot") : null)))`,
    ],
  ];
}

// Patches for spaces-sidebar/menu.js:
// - always show Move to / Out of folder / New folder… even on nested worktrees
export function spacesSidebarMenuPatches() {
  return [
    [
      "// Allow filing any space (including individual worktrees) into folders.",
      `      // A worktree space drawn under its repo's goes where that one goes.
      ...(tg.nested ? [] : [
        { section: "Move to", rule: true },
        ...model.foldersOn(m, model.machineOf(tg.id)).filter((f) => f.id !== at?.id).map((f) => ({ key: f.id, label: fake?.get(f.id) ?? f.name, icon: "folder", many: true, act: move({ folder: f.id }) })),
        ...(at ? [{ label: "Out of folder", icon: "minus", act: move({ folder: null, after: at.id }) }] : []),
        { label: "New folder…", icon: "folder-plus", act: () => naming({ title: "New folder", around: tg.id, ...opts }) },
      ]),`,
      `      // Allow filing any space (including individual worktrees) into folders.
      { section: "Move to", rule: true },
      ...model.foldersOn(m, model.machineOf(tg.id)).filter((f) => f.id !== at?.id).map((f) => ({ key: f.id, label: fake?.get(f.id) ?? f.name, icon: "folder", many: true, act: move({ folder: f.id }) })),
      ...(at ? [{ label: "Out of folder", icon: "minus", act: move({ folder: null, after: at.id }) }] : []),
      { label: "New folder…", icon: "folder-plus", act: () => naming({ title: "New folder", around: tg.id, ...opts }) },`,
    ],
  ];
}

// Patches for tabs-names/main.js:
// - add Review toolbar button wired to panel-body's reviewer child
export function tabsNamesPatches() {
  return [
    [
      "review: 76",
      "const TOOL_WIDTH = { editor: 71, files: 64, search: 78, git: 54, changes: 86 };",
      "const TOOL_WIDTH = { editor: 71, files: 64, search: 78, git: 54, changes: 86, review: 76 };",
    ],
    [
      'const reviewer = findNode(body, "reviewer")?.content?.mod === "reviewer";',
      `    const git = findNode(body, "changes")?.content?.mod === "git-panel";
    const editor = Boolean(this.hasEditor && selected);
    const editorOpen = editor && allPanes.some(p => p.tab === selected && p.mod === "file-editor");
    const tools = [
      editor && "editor",
      enabled.includes("files") && "files",
      search && "search",
      enabled.includes("changes") && (git ? "git" : "changes"),
    ].filter(Boolean);`,
      `    const git = findNode(body, "changes")?.content?.mod === "git-panel";
    const reviewer = findNode(body, "reviewer")?.content?.mod === "reviewer";
    const editor = Boolean(this.hasEditor && selected);
    const editorOpen = editor && allPanes.some(p => p.tab === selected && p.mod === "file-editor");
    const tools = [
      editor && "editor",
      enabled.includes("files") && "files",
      search && "search",
      enabled.includes("changes") && (git ? "git" : "changes"),
      reviewer && "review",
    ].filter(Boolean);`,
    ],
    [
      'reviewer ? [...enabled, "reviewer"] : enabled',
      "    this.syncPanel(space, panel, body, enabled, cx);",
      '    this.syncPanel(space, panel, body, reviewer ? [...enabled, "reviewer"] : enabled, cx);',
    ],
    [
      'panelButton("reviewer", "Review", "mods/reviewer/comment.svg")',
      '        .when(panelIcons && enabled.includes("changes"), el => el.child(panelButton("changes", git ? "Git" : "Changes", "mods/changes/changes.svg")))',
      `        .when(panelIcons && enabled.includes("changes"), el => el.child(panelButton("changes", git ? "Git" : "Changes", "mods/changes/changes.svg")))
        .when(panelIcons && reviewer, el => el.child(panelButton("reviewer", "Review", "mods/reviewer/comment.svg")))`,
    ],
  ];
}
