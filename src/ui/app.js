// Application shell: state ownership, routing, event delegation, persistence
// feedback, dialogs and offline status. Views are pure render functions plus
// action handlers so they can be smoke-tested in Node.
import { qualificationPacks } from "../data.js";
import { appendAudit } from "../core/cases.js";
import { createCaseId } from "../core/intake.js";
import { RECOVERY_GUIDANCE, StorageError, clearState, emptyState, loadState, readRaw, saveState } from "../core/storage.js";
import { esc, formatDate } from "./html.js";
import * as casesView from "./views/cases.js";
import * as intakeView from "./views/intake.js";
import * as matchView from "./views/match.js";
import * as assessView from "./views/assess.js";
import * as reviewView from "./views/review.js";
import * as dataView from "./views/data.js";
import * as qualityView from "./views/quality.js";
import { renderWorkspace } from "./views/workspace.js";

export const views = { cases: casesView, intake: intakeView, match: matchView, assess: assessView, review: reviewView, data: dataView, quality: qualityView };
export const allActions = Object.assign({}, ...Object.values(views).map(view => view.actions || {}));

export function parseRoute(hash) {
  const [path, anchor = ""] = String(hash || "").replace(/^#\/?/, "").split("#");
  const [head, id, step] = path.split("/").map(part => decodeURIComponent(part || ""));
  if (head === "new") return { name: "intake", mode: "new" };
  if (head === "case" && id) {
    const valid = ["details", "match", "assess", "review"];
    return { name: "case", caseId: id, step: valid.includes(step) ? step : "match", anchor };
  }
  if (head === "data") return { name: "data" };
  if (head === "quality") return { name: "quality" };
  return { name: "cases" };
}

const STEP_VIEW = { details: intakeView, match: matchView, assess: assessView, review: reviewView };
const NAV_FOR = { cases: "cases", intake: "new", case: "cases", data: "data", quality: "quality" };

export function startApp({ root = document, backend = safeLocalStorage() } = {}) {
  const app = root.querySelector("#app");
  const banner = root.querySelector("#system-banner");
  const toastRegion = root.querySelector("#toast-region");
  const dialog = root.querySelector("#dialog");

  const ctx = {
    state: emptyState(),
    ui: { filters: { query: "", status: "all", origin: "all" }, intakeStep: 0, intakeDraft: {}, qualityMetric: "quadratic_kappa" },
    route: parseRoute(location.hash),
    env: {
      online: navigator.onLine,
      storage: { ok: true, kind: null, message: "", lastSavedAt: null, persistent: true },
      offline: { status: "checking", updateReady: false }
    },
    packs: () => [...qualificationPacks, ...(ctx.state.importedPacks || [])],
    currentCase: () => (ctx.route.caseId ? ctx.state.cases.find(item => item.id === ctx.route.caseId) : null) || null,
    newCaseId: () => {
      let id;
      do { id = createCaseId(); } while (ctx.state.cases.some(item => item.id === id));
      return id;
    },
    audit: (item, action, detail) => appendAudit(ctx.state, item.id, action, detail),
    commit: () => {
      if (!ctx.env.storage.persistent) {
        updateSaveIndicator();
        return false;
      }
      const result = saveState(backend, ctx.state);
      if (result.ok) {
        ctx.env.storage = { ...ctx.env.storage, ok: true, kind: null, message: "", lastSavedAt: new Date().toISOString() };
      } else {
        ctx.env.storage = { ...ctx.env.storage, ok: false, kind: result.kind, message: result.message };
        ctx.notify(result.message, "error");
      }
      updateSaveIndicator();
      renderBanner();
      return result.ok;
    },
    // Records a change to a case: blocks edits during a conflict, bumps the
    // revision, queues it for (simulated) sync and writes an audit entry.
    changeCase: (item, action, detail) => {
      if (item.syncState === "conflict") {
        ctx.notify("Resolve the pending sync conflict before changing this case.", "error");
        ctx.navigate("#/data");
        return false;
      }
      item.revision = (item.revision || 0) + 1;
      item.updatedAt = new Date().toISOString();
      item.syncState = "pending";
      ctx.audit(item, action, detail);
      return ctx.commit();
    },
    notify: (message, kind = "success") => {
      const toast = document.createElement("div");
      toast.className = `toast toast-${kind}`;
      toast.setAttribute("role", kind === "error" ? "alert" : "status");
      toast.textContent = message;
      toastRegion.append(toast);
      setTimeout(() => toast.remove(), kind === "error" ? 8000 : 4200);
    },
    navigate: hash => {
      if (location.hash === hash) render();
      else location.hash = hash;
    },
    render: () => render(),
    rerenderRegion: (selector, html) => {
      const region = app.querySelector(selector);
      if (region) region.innerHTML = html;
    },
    confirm: options => openDialog(options),
    download: (filename, data) => {
      const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    rawStorage: () => readRaw(backend),
    resetStorage: () => {
      const cleared = clearState(backend);
      ctx.state = emptyState();
      ctx.env.storage = { ...ctx.env.storage, ok: cleared, kind: cleared ? null : "write", message: cleared ? "" : RECOVERY_GUIDANCE.write, persistent: cleared || ctx.env.storage.persistent };
      if (cleared) ctx.commit();
      return cleared;
    },
    applyUpdate: () => {
      navigator.serviceWorker?.getRegistration().then(registration => registration?.waiting?.postMessage({ type: "SKIP_WAITING" }));
    }
  };

  function safeTitle(label) {
    document.title = `${label} · Kaushal Setu (prototype)`;
  }

  function render() {
    ctx.route = parseRoute(location.hash);
    const navKey = NAV_FOR[ctx.route.name];
    root.querySelectorAll("[data-nav]").forEach(link => {
      const active = link.dataset.nav === navKey;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    let html;
    if (ctx.route.name === "case") {
      const item = ctx.currentCase();
      if (!item) {
        html = `<section class="empty"><h1>Case not found</h1><p>${esc(ctx.route.caseId)} is not saved in this browser. It may have been deleted or imported into a different browser.</p><div class="button-row"><a class="button button-primary" href="#/cases">Back to cases</a></div></section>`;
        safeTitle("Case not found");
      } else {
        ctx.state.activeCaseId = item.id;
        html = renderWorkspace(ctx, item, STEP_VIEW[ctx.route.step].render(ctx, item));
        safeTitle(`${item.id} · ${ctx.route.step}`);
      }
    } else {
      const view = views[ctx.route.name] || casesView;
      html = view.render(ctx);
      safeTitle(view.title || "Kaushal Setu");
    }
    app.innerHTML = html;
    const heading = app.querySelector("h1");
    if (heading) heading.setAttribute("tabindex", "-1");
    renderBanner();
    updateOfflineIndicator();
  }

  function renderBanner() {
    const parts = [];
    const storage = ctx.env.storage;
    if (!storage.persistent && !ctx.env.loadError) {
      parts.push(`<div class="banner banner-danger" role="alert"><div><strong>Not saving: browser storage is unavailable.</strong><p>${esc(RECOVERY_GUIDANCE.unavailable)}</p></div></div>`);
    } else if (!storage.ok && storage.kind) {
      parts.push(`<div class="banner banner-danger" role="alert"><div><strong>Last change was not saved.</strong><p>${esc(storage.message)}</p></div><a class="button button-small button-light" href="#/data">Open data tools</a></div>`);
    }
    if (ctx.env.loadError) {
      parts.push(`<div class="banner banner-danger" role="alert"><div><strong>Saved data could not be opened (${esc(ctx.env.loadError.kind)}).</strong><p>${esc(ctx.env.loadError.message)} ${esc(RECOVERY_GUIDANCE[ctx.env.loadError.kind] || "")}</p></div><a class="button button-small button-light" href="#/data">Recover data</a></div>`);
    }
    if (ctx.env.offline.updateReady) {
      parts.push(`<div class="banner banner-info" role="status"><div><strong>A new version of the app is ready.</strong><p>Your saved cases are kept. Reload to use the update.</p></div><button class="button button-small button-light" data-action="apply-update" type="button">Reload now</button></div>`);
    }
    banner.innerHTML = parts.join("");
  }

  function updateSaveIndicator() {
    const el = root.querySelector("#save-status");
    if (!el) return;
    const storage = ctx.env.storage;
    let text; let tone;
    if (ctx.env.loadError) { text = "Saved data unreadable"; tone = "danger"; }
    else if (!storage.persistent) { text = "Not saving"; tone = "danger"; }
    else if (!storage.ok) { text = "Save failed"; tone = "danger"; }
    else if (storage.lastSavedAt) { text = `Saved locally ${new Intl.DateTimeFormat("en", { timeStyle: "short" }).format(new Date(storage.lastSavedAt))}`; tone = "ok"; }
    else { text = "Local storage ready"; tone = "ok"; }
    el.dataset.tone = tone;
    el.querySelector("span:last-child").textContent = text;
    el.title = storage.lastSavedAt ? `Last saved to this browser: ${formatDate(storage.lastSavedAt)}` : text;
  }

  function updateOfflineIndicator() {
    const el = root.querySelector("#offline-status");
    if (!el) return;
    const { online } = ctx.env;
    const status = ctx.env.offline.status;
    const label = {
      checking: "Checking offline copy",
      unsupported: "Offline copy unavailable",
      installing: "Preparing offline copy…",
      "ready-reload": "Offline copy ready",
      ready: "Available offline",
      failed: "Offline copy failed"
    }[status] || status;
    el.dataset.tone = online ? (status === "ready" || status === "ready-reload" ? "ok" : "warn") : "offline";
    el.querySelector("span:last-child").textContent = online ? label : `Offline · ${status === "ready" ? "app cached" : "limited"}`;
  }

  function openDialog({ title, body, confirmLabel = "Confirm", danger = false, requireText = null }) {
    return new Promise(resolve => {
      dialog.innerHTML = `<form method="dialog" class="dialog-body">
        <h2 id="dialog-title">${esc(title)}</h2>
        <div class="dialog-content">${body}</div>
        ${requireText ? `<label class="field"><span>Type <b>${esc(requireText)}</b> to confirm</span><input name="confirmText" autocomplete="off" required></label>` : ""}
        <div class="button-row dialog-actions">
          <button value="cancel" class="button button-quiet" type="submit" formnovalidate>Cancel</button>
          <button value="confirm" class="button ${danger ? "button-danger" : "button-primary"}" type="submit">${esc(confirmLabel)}</button>
        </div></form>`;
      dialog.setAttribute("aria-labelledby", "dialog-title");
      const form = dialog.querySelector("form");
      form.addEventListener("submit", event => {
        const submitter = event.submitter;
        if (submitter?.value === "confirm" && requireText && form.confirmText.value.trim() !== requireText) {
          event.preventDefault();
          form.confirmText.setCustomValidity(`Type ${requireText} exactly.`);
          form.confirmText.reportValidity();
          return;
        }
        dialog.returnValue = submitter?.value || "cancel";
      });
      form.confirmText?.addEventListener("input", () => form.confirmText.setCustomValidity(""));
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true });
      dialog.returnValue = "cancel";
      dialog.showModal();
      (form.confirmText || form.querySelector("button[value=cancel]")).focus();
    });
  }

  async function runAction(name, el, event) {
    const handler = allActions[name] || (name === "apply-update" ? () => ctx.applyUpdate() : null);
    if (!handler) {
      console.warn(`No handler for action ${name}`);
      return;
    }
    try {
      await handler(ctx, el, event);
    } catch (error) {
      console.error(error);
      ctx.notify(error.message || String(error), "error");
    }
  }

  // ---- Event delegation ----------------------------------------------------
  root.addEventListener("click", event => {
    const el = event.target.closest("[data-action]");
    if (!el || el.closest("dialog")) return;
    event.preventDefault();
    runAction(el.dataset.action, el, event);
  });
  root.addEventListener("submit", event => {
    const form = event.target.closest("form[data-submit]");
    if (!form) return;
    event.preventDefault();
    runAction(form.dataset.submit, form, event);
  });
  root.addEventListener("change", event => {
    const el = event.target.closest("[data-change]");
    if (el) runAction(el.dataset.change, el, event);
  });
  root.addEventListener("input", event => {
    const el = event.target.closest("[data-input]");
    if (el) runAction(el.dataset.input, el, event);
  });
  window.addEventListener("hashchange", () => {
    render();
    const target = ctx.route.anchor && document.getElementById(ctx.route.anchor);
    if (target) {
      target.scrollIntoView();
      target.querySelector("input, textarea")?.focus({ preventScroll: true });
      return;
    }
    const heading = app.querySelector("h1");
    (heading || app).focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  window.addEventListener("online", () => { ctx.env.online = true; updateOfflineIndicator(); });
  window.addEventListener("offline", () => { ctx.env.online = false; updateOfflineIndicator(); });

  // Another tab saved: reload state unless it would discard this tab's work.
  window.addEventListener("storage", event => {
    if (event.key === null) return;
    try {
      const { state } = loadState(backend);
      const open = ctx.currentCase();
      const theirs = open && state.cases.find(item => item.id === open.id);
      if (open && theirs && theirs.revision !== open.revision && theirs.updatedAt !== open.updatedAt) {
        // Preserve both: keep our copy, put theirs in the demo replica as a conflicting version.
        state.cases = state.cases.map(item => item.id === open.id ? { ...open, syncState: "conflict", conflict: { localRevision: open.revision, remoteRevision: (theirs.revision || 0) + 1000 } } : item);
        state.demoReplica[open.id] = { revision: (theirs.revision || 0) + 1000, caseData: theirs, updatedAt: theirs.updatedAt };
        ctx.state = state;
        ctx.commit();
        ctx.notify(`${open.id} changed in another tab. Both versions were kept — review them under Data & offline.`, "error");
      } else {
        ctx.state = state;
      }
      render();
    } catch (error) {
      ctx.notify(`Could not refresh from another tab: ${error.message}`, "error");
    }
  });

  // ---- Boot ----------------------------------------------------------------
  try {
    const { state, status } = loadState(backend);
    ctx.state = state;
    if (status === "migrated") {
      ctx.commit();
      ctx.notify("Saved data was upgraded to the current storage format.");
    }
  } catch (error) {
    if (error instanceof StorageError && error.kind === "unavailable") {
      ctx.env.storage.persistent = false;
    } else {
      // Corrupt or unsupported: do NOT overwrite the raw data. Run in memory
      // until the user downloads a backup and chooses to reset.
      ctx.env.loadError = { kind: error.kind || "corrupt", message: error.message };
      ctx.env.storage.persistent = false;
    }
  }
  updateSaveIndicator();
  render();
  registerServiceWorker(ctx, () => {
    updateOfflineIndicator();
    if (ctx.route.name === "data") render();
  }, renderBanner);
  return ctx;
}

function safeLocalStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function registerServiceWorker(ctx, updateOfflineIndicator, renderBanner) {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") {
    ctx.env.offline.status = "unsupported";
    updateOfflineIndicator();
    return;
  }
  const hadController = Boolean(navigator.serviceWorker.controller);
  ctx.env.offline.status = hadController ? "ready" : "installing";
  updateOfflineIndicator();
  navigator.serviceWorker.register("./sw.js").then(registration => {
    const watch = worker => {
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        if (worker.state === "installed") {
          if (navigator.serviceWorker.controller) {
            ctx.env.offline.updateReady = true;
            renderBanner();
          } else {
            ctx.env.offline.status = "ready-reload";
            updateOfflineIndicator();
          }
        }
        if (worker.state === "activated" && !hadController) {
          ctx.env.offline.status = "ready";
          updateOfflineIndicator();
        }
      });
    };
    if (registration.waiting && navigator.serviceWorker.controller) {
      ctx.env.offline.updateReady = true;
      renderBanner();
    }
    watch(registration.installing);
    registration.addEventListener("updatefound", () => watch(registration.installing));
    navigator.serviceWorker.ready.then(() => {
      if (ctx.env.offline.status === "installing") ctx.env.offline.status = "ready";
      updateOfflineIndicator();
    });
  }).catch(error => {
    console.error("Service worker registration failed:", error);
    ctx.env.offline.status = "failed";
    updateOfflineIndicator();
  });
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
}
