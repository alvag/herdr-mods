# herdr-mods

Personal [Herdr](https://herdr.dev) mods, each installed on its own so every computer gets only the ones it wants.

| Mod | What it does |
|---|---|
| [`open-in-editor`](docs/open-in-editor.md) | Opens a space's folder in VS Code, WebStorm or Finder/Explorer, from the space right-click menu |
| [`file-actions`](docs/file-actions.md) | Click a file in the Files panel to read it in a tab (preview tab, double-click pins; ⌘C then ⌘⌥C copies with file and lines); images (PNG, JPEG, GIF, WebP, BMP, SVG, ICO, TIFF) open in the image-viewer mod instead when it's installed; right-click a file or folder: copy its path, reveal it, open it in an editor, send it to an agent, create a file or folder, move it to the Trash; optional file icons |
| [`mods-updates`](docs/mods-updates.md) | Always installed with the others: a small block in the status bar that shows `herdr-mods ↑` (and a notification) when GitHub has a newer version, once a day; click it to update |
| [`usage-limits`](docs/usage-limits.md) | Every Claude Code / Codex / OpenCode Go limit window in the status bar, with one panel on hover; forked from [`nozikov/herdr-usage-limits`](https://github.com/nozikov/herdr-usage-limits) (MIT) with our OpenCode Go provider added |

## Third-party mods

Mods we use that are not in this repo. The live registry (repo, path, pinned
tree sha) is `~/.config/herdr-app/herdr-mods.external.json`, managed with
[`track`/`untrack`](docs/mods-updates.md#other-peoples-mods); `mods-updates`
shows `↑` when GitHub has a newer tree. This installer never installs them:
 copy each one in once, then `track` it.

| Mod | Origin | Role here |
|---|---|---|
| `usage-limits` (forked in) | [`nozikov/herdr-usage-limits`](https://github.com/nozikov/herdr-usage-limits) (MIT) | Vendored at `mods/usage-limits`: upstream's Claude/Codex providers unchanged, our OpenCode Go provider added. Updates come from this repo, not upstream — re-vendor by hand to take upstream changes |
| `image-viewer` | [`dougcunha/herdr-mods`](https://github.com/dougcunha/herdr-mods/tree/main/image-viewer-app) | Tracked external. [`file-actions`](docs/file-actions.md) opens images from the Files panel in it when installed; without it images keep the text tab |
| `file-icons` | [`cybertron288/herdr-mods`](https://github.com/cybertron288/herdr-mods) | Tracked external, optional: VS Code Material icons in the Files panel; `file-actions` picks it up when present |
| `desktop-notifications` | [`benjaminsicard/herdr-mods`](https://github.com/benjaminsicard/herdr-mods) | Tracked external: agents' "needs you" / "finished" alerts in the system notification center |
| `reviewer` | [`vytasgavelis/herdr-reviewer`](https://github.com/vytasgavelis/herdr-reviewer) (MIT) | Tracked external: a pull-request style review of the working tree (foldable diff, per-line comments, "submit review" to an agent). It takes the place of the `changes` panel in `my-main`; the layout swap is done by hand, see the mod's own README |

## Install

Without cloning (needs Node and `herdr-app` on the `PATH`):

```sh
npx github:alvag/herdr-mods                  # every mod
npx github:alvag/herdr-mods open-in-editor   # only the named ones
```

From a clone:

```sh
npm test                                # unit tests
npm run install-mod                     # every mod in mods/
npm run install-mod -- open-in-editor   # only the named ones
```

An unknown name stops before copying anything and lists the available mods.

## Power Tools setup

To install the customized Power Tools setup (14 Power Tools mods + `reviewer`, `desktop-notifications`, `image-viewer`, and `usage-limits` from `nozikov/herdr-usage-limits`, custom `spaces-sidebar` and `tabs-names` patches, `layouts/powertools.json`, and safe `keys.json` merge):

```sh
npx github:alvag/herdr-mods powertools   # without cloning
npm run install-powertools               # from a clone
```

See [`docs/powertools.md`](docs/powertools.md) for prerequisites, included mods, updating, and switching back to `my-main`.

## Update

Run the same install command again. There is no separate update step: the mods are copied again and patches already applied are skipped.

```sh
npx github:alvag/herdr-mods file-actions                 # gets main's latest commit each time
git pull && npm run install-mod -- file-actions          # from a clone
```

- `npx` checks GitHub on every run, so it installs `main`'s latest commit even with an older copy in its cache. To install a given version, add its commit: `npx github:alvag/herdr-mods#5241310 file-actions`.
- Installing again reloads the mod: Herdr closes the tabs it had open (such as `file-actions`' file tabs).
- Clones of Herdr's own mods and layouts (`my-files`, `my-main`, `my-sheet-side`) are made only when missing, so updating keeps them as they are and they don't get Herdr's updates. To take a newer Herdr version of one, move the clone out of `~/.config/herdr-app/` and install again; each mod's page in [`docs/`](docs/) says when and how.

An indicator appears in the status bar of `my-main` when GitHub's `main` is ahead of what is installed here ([`mods-updates`](docs/mods-updates.md)); click it to run the update for the mods you have. It can also notify you of updates to other people's mods (`npx github:alvag/herdr-mods track <name> <owner/repo> <path>`); see [`mods-updates`](docs/mods-updates.md#other-peoples-mods).

Herdr loads every folder in `~/.config/herdr-app/mods/`; there is no on/off switch, so choosing happens here. `HERDR_APP_HOME` picks another home.

## Layout

```
mods/<name>/             copied as-is to ~/.config/herdr-app/mods/<name>/
scripts/wire/<name>.mjs  optional: what the mod needs beyond its folder
scripts/install.mjs      copies the selected mods, runs their hooks, checks them
```

A hook default-exports `wire({ home, herdr, patch })` and returns `{ checks, note }`: extra mod folders to `herdr-app check`, and a line to print. It runs only when its mod is installed. `patch(file, marker, from, to)` replaces once and skips when `marker` is already there, so installing again is safe.

Each mod's page in [`docs/`](docs/) says how to install and uninstall it on its own, and what its hook creates.
