# Power Tools setup

A single-command installer that replicates the customized Herdr Power Tools setup on any machine.

## Install

Without cloning:

```sh
npx github:alvag/herdr-mods powertools
```

From a clone:

```sh
npm run install-powertools
```

Set `HERDR_APP_HOME` to install into another Herdr config directory (defaults to `~/.config/herdr-app`).

## Prerequisites

- `herdr-app` >= 0.1.20 on `PATH`
- `git` and `node` on `PATH`
- `rg` (ripgrep) — needed by `project-search` and `go-to-file` (the installer warns if missing)
- `gh` (GitHub CLI) — optional, used for GitHub PRs and CI in `git-panel` (the installer warns if missing)

## What it installs

All upstream repositories are shallow-cloned (`git clone --depth 1`) into a temporary directory, staged, and patched in full before writing anything to `~/.config/herdr-app`. If any clone, patch, layout, or JSON check fails, your Herdr home is left untouched.

### 14 Power Tools mods (`stefanoginella/herdr-powertools`)

- `back-and-forward`, `file-editor`, `editor-links`, `file-explorer`, `git-diff`, `git-panel`, `go-to-file`, `mark-agents-unread`, `powertools-settings`, `project-search`, `quick-actions`, `spaces-sidebar`, `tabs-names`, `pane-names`
- Excluded: `spotify-mini`, `hide-names`, `side-names`, `toast-names`, `agent-usage`. If any of those already exist in `~/.config/herdr-app/mods/`, the installer warns and leaves them untouched.

### 4 external mods

- `reviewer` (`vytasgavelis/herdr-reviewer`)
- `desktop-notifications` (`benjaminsicard/herdr-mods`)
- `image-viewer` (`dougcunha/herdr-mods`)
- `usage-limits` (`nozikov/herdr-usage-limits`)

### Custom patches

- `spaces-sidebar` (`main.js`, `menu.js`): allows filing individual linked worktrees into folders via drag & drop or the right-click menu (`Move to`, `Out of folder`, `New folder…`) without moving their parent repo, prevents linked worktrees from hijacking `projects[repo]` memory, and renders a branch icon plus a 2-letter repo badge colored with the parent repo's color when a worktree sits inside a folder.
- `tabs-names` (`main.js`): adds a **Review** toolbar button next to **Git** wired to `panel-body`'s `reviewer` child, including `TOOL_WIDTH.review` and `syncPanel` persistence.

### Layout (`layouts/powertools.json`)

Built from upstream `herdr-powertools.json` with:

- native `sheet-side` for `sidebar-top` and `sidebar-footer` (with `usage-side` removed from the sidebar)
- native `workspace-status` followed by `usage-limits` (`weight: 2.2`, `min: 130`) in the status row (without `spotify-status` or `toast-names`)
- `reviewer` added to `panel-body`
- `desktop-notifications` added as a 0 px root block
- `link_handlers: ["image-viewer", "editor-links"]`

The installer runs `herdr-app check` on all 18 mods and switches to the `powertools` layout. If the Herdr GUI is closed, the install still succeeds and prints a reminder to switch once Herdr is open.

### Keybindings (`keys.json`)

Merges upstream Power Tools bindings into `~/.config/herdr-app/keys.json` while:

- excluding `cmd-shift-h` (`hide-names`), `cmd-shift-u` (`agent-usage`), and the 7 Spotify `ctrl-cmd-*` global shortcuts
- preserving every existing user binding without overwriting
- creating a timestamped backup (`keys.json.bak-<timestamp>`) only when an existing `keys.json` actually changes

## Update

Re-run the same command:

```sh
npx github:alvag/herdr-mods powertools
# or, from a clone:
git pull && npm run install-powertools
```

Each of the 18 managed mods is replaced cleanly from upstream with the custom patches re-applied. Unrelated user mods and `layouts/my-main.json` are never touched, and `keys.json` is left alone (no extra backup) when no new bindings are added.

## Switching back to `my-main`

Press `Cmd+Shift+L` in Herdr and pick `my-main`, or run:

```sh
herdr-app do layout.switch '{"name":"my-main"}'
```
