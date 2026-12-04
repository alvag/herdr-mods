# open-in-editor

Inspired by [CacaoRick/herdr-open-vscode](https://github.com/CacaoRick/herdr-open-vscode).

## Install

```sh
npx github:alvag/herdr-mods open-in-editor          # without cloning
npm run install-mod -- open-in-editor               # from a clone
```

Run it again to update; patches already applied are skipped.

## What it does

Right-click a space (or worktree) in the sidebar to get more rows:

- **Open in VS Code**
- **Open in WebStorm**
- **Open in Finder** (macOS) / **Open in Explorer** (Windows); no row on Linux

The folder is the git top level of where the space is now (its first terminal's live folder, else where it was made). Outside git, that folder itself.

A small dialog says `Opening in <Editor>…` and closes by itself. On failure it stays with the reason; Esc closes it.

## Wiring (`scripts/wire/open-in-editor.mjs`)

1. Clones Herdr 0.1.20's read-only `sheet-side` mod as `my-sheet-side`, and the `main` layout as `my-main`, if they don't exist yet.
2. Patches them: adds the editor rows and SVG path icon rendering in `my-sheet-side/menus.js`, raises the space menu popup height in `my-sheet-side/spaces.js` (260 px in Herdr becomes 368 px, or 400 px when the file-manager row is added) targeting `my-sheet-side`, and rewrites only the `spaces` block (`id: "spaces"`) in `my-main.json` to `my-sheet-side` (leaving `sidebar-top`, `agents`, and `sidebar-footer` on shipped `sheet-side`).
3. Switches to `my-main`; the installer then checks `my-sheet-side` too.

`my-main` is shared with [`file-actions`](file-actions.md); each one patches only its own part.

If a Herdr update changes the anchors it patches, it stops and names the file.

## Other ways to start it

| From | How |
|---|---|
| A key | `"cmd-g": "mod.open:open-in-editor"` under `global` in `keys.json` (VS Code, focused terminal's folder) |
| A shell | `herdr-app do mod.open --name open-in-editor` |
| Your own mod | `openOverlay({ mod: "open-in-editor", kind: "dialog", width: 460, height: 112, props: { editor: "webstorm", space } })`; `editor` is `vscode`, `webstorm` or `finder` |

## How it launches

- macOS: `open -a "Visual Studio Code" <folder>` / `open -a WebStorm <folder>`, else the `code` / `webstorm` CLI.
- Linux: the `code` / `webstorm` CLI. Windows: `code.cmd` / `webstorm.cmd`, else without `.cmd`.
- File manager: `open <folder>` on macOS, `explorer.exe <folder>` on Windows (backslashes; its exit code is ignored, it returns 1 even when it opens).

## Maintenance: the clones don't receive Herdr's updates

> **Known restriction.** `my-sheet-side` is a frozen copy of Herdr's `sheet-side` mod as it was in Herdr 0.1.20, when it was cloned. When Herdr ships a new version of `sheet-side`, the clone keeps the old code.
>
> So this mod depends on checking, from time to time and after each Herdr update, whether `sheet-side` changed, and if it did, cloning it again.

Check after updating Herdr:

```sh
H=~/.config/herdr-app
herdr-app --version                                  # the running version
grep -A3 cloned_from $H/mods/my-sheet-side/mod.json  # the version my-sheet-side was cloned from
diff $H/mods/sheet-side/menus.js $H/mods/my-sheet-side/menus.js
diff $H/mods/sheet-side/spaces.js $H/mods/my-sheet-side/spaces.js
diff $H/layouts/main.json $H/layouts/my-main.json
```

The first two diffs should show only this mod's patches: the `openIn` helper, `Open in VS Code` / `Open in WebStorm` rows (and `Open in Finder` / `Open in Explorer` on macOS / Windows), and SVG path icon rendering in `menus.js`, plus the `my-sheet-side` space menu popup with its taller height in `spaces.js`. The third diff should show only `my-main`'s `spaces` block using `my-sheet-side` (plus any other mods wired into `my-main`). Anything else means Herdr changed `sheet-side` or the `main` layout. Then clone it again:

```sh
H=~/.config/herdr-app
mkdir -p $H/mods-backups
mv $H/mods/my-sheet-side $H/mods-backups/my-sheet-side-$(date +%Y-%m-%dT%H-%M-%S) # keep the old one aside
npx github:alvag/herdr-mods open-in-editor
```

The installer clones the new `sheet-side` and patches it again. If it stops with `anchor not found`, Herdr changed the lines it patches: update `scripts/wire/open-in-editor.mjs` to the new code.

## Limits

- Folders on this computer only. A space on another machine shows an error.
- The clones (`my-sheet-side`, `my-main`) don't receive Herdr's updates. To go back: `ctrl-shift-l` or `herdr-app do layout.switch '{"name":"main"}'`.

## Uninstall

Point `my-main`'s `spaces` block back at Herdr's `sheet-side`, then delete the mod and its clone:

```sh
H=~/.config/herdr-app
sed -i '' 's/"mod": "my-sheet-side"/"mod": "sheet-side"/' $H/layouts/my-main.json   # Linux: sed -i '…'
rm -rf $H/mods/{open-in-editor,my-sheet-side}
```

If no other mod uses `my-main` ([`file-actions`](file-actions.md) does), also go back to `main` and delete it:

```sh
herdr-app do layout.switch '{"name":"main"}'
rm ~/.config/herdr-app/layouts/my-main.json
```
