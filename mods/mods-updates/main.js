// A small block for the right of the status bar (layout my-main): says when
// GitHub's main has a newer herdr-mods than the one installed here.
//
// Checks on start and once a day with one `git ls-remote`, plus one GitHub API
// request per tracked mod of someone else's (version.js `external`; those are
// only announced, never updated). Any failure stays silent. The last answers
// are kept in shared("herdr-mods.updates") as
// { checked, installed, remote, notified, external: {name: tree}, extNotified: {name: tree} },
// where `installed` is what version.js said at that check: a new install checks again at once.
// version.js is written by the installer.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, notify, run, setShared, shared, theme, window as appWindow } from "herdr";
import * as herdr from "herdr";
import { contentsUrl, curlArgs, externalNotice, folderUrl, idleLabel, installedKey, isOutdated, label, lsRemoteArgs, needsCheck, nextCheckMs, openCommand, outdatedExternal, parseLsRemote, parseTree, updatePlan, waitMs } from "./check.js";
import version from "./version.js";

const KEY = "herdr-mods.updates";
const state = () => shared(KEY) ?? {};
const INSTALLED = installedKey(version);
const isHidden = () => appWindow()?.visible === false;

// Herdr's exec has a timeout (30 s by default): the network needs more than
// that on a slow line, a launch needs only a moment.
const NET_TIMEOUT_MS = 120_000;
const LAUNCH_TIMEOUT_MS = 30_000;

export default class ModsUpdates extends View {
  init(_props, cx) {
    this.paused = false;
    this.looping = false;
    this.startLoop(cx);
  }

  startLoop(cx) {
    if (this.looping) return;
    if (isHidden()) {
      this.paused = true;
      return;
    }
    this.paused = false;
    this.looping = true;
    cx.spawn(async (cx) => {
      try {
        for (;;) {
          if (isHidden()) {
            this.paused = true;
            return;
          }
          const wait = state().installed === INSTALLED ? waitMs(state().checked ?? null, Date.now()) : 0;
          if (wait) await new Promise((done) => cx.timer.after(wait, done));
          if (isHidden()) {
            this.paused = true;
            return;
          }
          const answered = await this.check();
          cx.notify();
          if (isHidden()) {
            this.paused = true;
            return;
          }
          await new Promise((done) => cx.timer.after(nextCheckMs(answered), done));
        }
      } finally {
        this.looping = false;
      }
    });
  }

  plan() {
    return updatePlan(version.source, Object.keys(version.mods), appWindow()?.platform);
  }

  // Resolves false when nothing answered (offline), so the loop tries again sooner.
  async check() {
    if (typeof herdr.checking === "function" && herdr.checking()) return true;
    const ext = version.external ?? {};
    if (!(Object.keys(version.mods).length || Object.keys(ext).length) || !needsCheck(state(), Date.now(), INSTALLED)) return true;
    const was = state();
    const next = { ...was };
    let answered = false;
    const r = Object.keys(version.mods).length ? await exec("git", lsRemoteArgs(), { timeout: NET_TIMEOUT_MS }).catch(() => null) : null;
    const remote = r?.code === 0 ? parseLsRemote(r.stdout) : null;
    if (remote) {
      answered = true;
      next.remote = remote;
      const plan = this.plan();
      if (isOutdated(version.mods, remote) && plan && was.notified !== remote) {
        next.notified = remote;
        notify({ title: "herdr-mods has an update", body: "Click to update your installed mods.", action: { name: "tab.new", args: plan } });
      }
    }
    next.external = {};
    next.extNotified = { ...was.extNotified };
    const curl = appWindow()?.platform === "windows" ? "curl.exe" : "curl";
    for (const [name, { repo, path }] of Object.entries(ext)) {
      const e = await exec(curl, curlArgs(contentsUrl(repo, path)), { timeout: NET_TIMEOUT_MS }).catch(() => null);
      const tree = e?.code === 0 ? parseTree(e.stdout, path) : null;
      next.external[name] = tree ?? was.external?.[name];
      if (tree) answered = true;
      if (tree && tree !== ext[name].tree && was.extNotified?.[name] !== tree) {
        next.extNotified[name] = tree;
        notify(externalNotice(name, ext[name]));
      }
    }
    if (!answered) return false;
    next.checked = Date.now();
    next.installed = INSTALLED;
    setShared(KEY, next);
    return true;
  }

  open(names, plan) {
    const platform = appWindow()?.platform;
    for (const n of names) {
      const [cmd, args] = openCommand(platform, folderUrl(version.external[n].repo, version.external[n].path));
      exec(cmd, args, { timeout: LAUNCH_TIMEOUT_MS }).catch(() => {});
    }
    if (plan) run("tab.new", plan);
  }

  render(cx) {
    if (this.paused && !isHidden()) this.startLoop(cx);
    const t = theme();
    const bar = h_flex().size_full().px(14).items_center().justify_end().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8);
    const herdr = this.plan() && isOutdated(version.mods, state().remote);
    const names = outdatedExternal(version.external, state().external);
    const text = label(herdr, names);
    if (!text) {
      const idle = idleLabel(state().checked);
      if (!idle) return bar;
      return bar.child(h_flex().gap(4).items_center().text_color(t.dim)
        .child(svg("mods/mods-updates/check.svg").size(11).flex_none().text_color(t.dim)).child(idle));
    }
    return bar.child(div().id("update").text_color(t.accent).cursor_pointer().hover((s) => s.opacity(0.8))
      .on_click(() => (names.length ? this.open(names, herdr && this.plan()) : run("tab.new", this.plan()))).child(text));
  }
}
