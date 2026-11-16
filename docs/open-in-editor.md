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

1. Clones Herdr 0.1.16's read-only `menu` and `spaces` mods as `my-menu` and `my-spaces`, and the `main` layout as `my-main`, if they don't exist yet.
2. Patches them: the rows in the space menu, the sidebar opening `my-menu` with a taller popup (260 px in Herdr becomes 330 px, or 361 px when the file-manager row is added), and `my-main` using `my-spaces`.
3. Switches to `my-main`; the installer then checks `my-menu` and `my-spaces` too.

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

> **Known restriction.** `my-menu` and `my-spaces` are frozen copies of Herdr's `menu` and `spaces` mods as they were in Herdr 0.1.16, when they were cloned. When Herdr ships a new version of those mods, the clones keep the old code.
>
> So this mod depends on checking, from time to time and after each Herdr update, whether `menu` or `spaces` changed, and if one did, cloning it again.

Check after updating Herdr:

```sh
H=~/.config/herdr-app
herdr-app --version                          # the running version
grep -A3 cloned_from $H/mods/my-menu/mod.json   # the version my-menu was cloned from
grep -A3 cloned_from $H/mods/my-spaces/mod.json # the version my-spaces was cloned from
diff $H/mods/menu/main.js $H/mods/my-menu/main.js
diff $H/mods/spaces/main.js $H/mods/my-spaces/main.js
diff $H/layouts/main.json $H/layouts/my-main.json
```

The first two diffs should show only this mod's patches: the `Open in VS Code` / `Open in WebStorm` rows (and `Open in Finder` / `Open in Explorer` on macOS / Windows), the `openOverlay({ mod: "open-in-editor", kind: "dialog" … })` branch, and the `my-menu` overlay in the sidebar with its taller height. The third diff should show only `my-main` using `my-spaces`. Anything else means Herdr changed the menu, spaces, or main layout. Then clone it again:

```sh
H=~/.config/herdr-app
mkdir -p $H/mods-backups
mv $H/mods/my-menu $H/mods-backups/my-menu-$(date +%Y-%m-%dT%H-%M-%S)     # keep the old one aside
mv $H/mods/my-spaces $H/mods-backups/my-spaces-$(date +%Y-%m-%dT%H-%M-%S) # keep the old one aside
npx github:alvag/herdr-mods open-in-editor
```

The installer clones the new `menu` and `spaces` and patches them again. If it stops with `anchor not found`, Herdr changed the lines it patches: update `scripts/wire/open-in-editor.mjs` to the new code.

## Limits

- Folders on this computer only. A space on another machine shows an error.
- The clones (`my-menu`, `my-spaces`, `my-main`) don't receive Herdr's updates. To go back: `ctrl-shift-l` or `herdr-app do layout.switch '{"name":"main"}'`.

## Uninstall

Point `my-main` back at Herdr's sidebar, then delete the mod and its clones:

```sh
H=~/.config/herdr-app
sed -i '' 's/"mod": "my-spaces"/"mod": "spaces"/' $H/layouts/my-main.json   # Linux: sed -i '…'
rm -rf $H/mods/{open-in-editor,my-menu,my-spaces}
```

If no other mod uses `my-main` ([`file-actions`](file-actions.md) does), also go back to `main` and delete it:

```sh
herdr-app do layout.switch '{"name":"main"}'
rm ~/.config/herdr-app/layouts/my-main.json
```
