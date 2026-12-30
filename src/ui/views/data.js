// Data & offline: storage health, simulated replica queue and conflicts,
// case import/export, qualification-pack import, and a deliberate reset.
import { PACK_FORMAT, PACK_FORMAT_VERSION, packStatusLabel, validatePackFile } from "../../core/matching.js";
import { EXPORT_WARNING, applyCaseImport, validateCaseImport } from "../../core/portability.js";
import { RECOVERY_GUIDANCE, SCHEMA_VERSION } from "../../core/storage.js";
import { conflictDiff, editLocalReplicaForDemo, resolveLocalReplicaConflict, syncQueue, syncToLocalReplica } from "../../core/sync.js";
import { allCriteria } from "../../core/scoring.js";
import { badge, caseHref, esc, formatDate, notice, plural } from "../html.js";

export const title = "Data & offline";

const OFFLINE_TEXT = {
  checking: ["Checking", "Checking whether an offline copy of the app is installed."],
  unsupported: ["Not available", "This browser or address (e.g. file://) does not support offline caching. Serve the app from localhost or HTTPS."],
  installing: ["First load — preparing", "The app files are being cached. Keep this page open until it says available offline."],
  "ready-reload": ["Cached", "The offline copy is stored. It takes control on the next load."],
  ready: ["Available offline", "The app shell is cached. It can be reopened without a connection on this browser."],
  failed: ["Failed", "The offline copy could not be installed. Cases still save to local storage."]
};

function statusSection(ctx) {
  const [label, text] = OFFLINE_TEXT[ctx.env.offline.status] || ["Unknown", ""];
  const storage = ctx.env.storage;
  const raw = ctx.rawStorage();
  return `<section class="panel" aria-labelledby="status-title"><h2 id="status-title">Device status</h2>
    <dl class="status-grid">
      <div><dt>Connection</dt><dd>${ctx.env.online ? "Browser online" : "Offline"}</dd></div>
      <div><dt>Offline app copy</dt><dd>${esc(label)}</dd><dd class="fine">${esc(text)}</dd></div>
      <div><dt>Local storage</dt><dd>${!storage.persistent ? badge("Not saving", "red") : storage.ok ? badge("Saving", "green") : badge("Last save failed", "red")}</dd><dd class="fine">${storage.lastSavedAt ? `Last saved ${esc(formatDate(storage.lastSavedAt))}` : "No save this session yet"}</dd></div>
      <div><dt>Stored data</dt><dd>${raw ? `${(raw.length / 1024).toFixed(1)} KB · schema v${SCHEMA_VERSION}` : "Nothing stored"}</dd><dd class="fine">Unencrypted. Clearing browser data removes it.</dd></div>
    </dl>
    ${ctx.env.offline.updateReady ? `<div class="notice notice-blue"><div><strong>Update ready</strong><p>A newer app version is cached. Your cases are kept.</p></div><button class="button button-small button-primary" type="button" data-action="apply-update">Reload to update</button></div>` : ""}
  </section>`;
}

function recoverySection(ctx) {
  const error = ctx.env.loadError;
  const storage = ctx.env.storage;
  if (!error && storage.ok && storage.persistent) return "";
  const kind = error?.kind || storage.kind || "unavailable";
  return `<section class="panel panel-danger" aria-labelledby="recovery-title"><h2 id="recovery-title">Storage recovery</h2>
    <p>${esc(error?.message || storage.message || "")}</p><p>${esc(RECOVERY_GUIDANCE[kind] || "")}</p>
    <div class="button-row">
      ${ctx.rawStorage() ? '<button class="button button-secondary" type="button" data-action="data-download-raw">Download raw backup</button>' : ""}
      ${error ? '<button class="button button-danger" type="button" data-action="data-reset">Reset local data…</button>' : ""}
    </div></section>`;
}

function conflictPanel(ctx, item) {
  const remote = ctx.state.demoReplica[item.id];
  if (!remote) return "";
  const diff = conflictDiff(item, remote.caseData);
  return `<div class="conflict" id="conflict-${esc(item.id)}">
    <h3>Conflict on ${esc(item.id)}: compare both versions</h3>
    <div class="table-wrap"><table class="diff">
      <thead><tr><th scope="col">Field</th><th scope="col">This browser · rev ${item.revision}</th><th scope="col">Simulated second copy · rev ${remote.revision}</th></tr></thead>
      <tbody>${diff.map(row => `<tr class="${row.differs ? "differs" : ""}"><th scope="row">${esc(row.label)}${row.differs ? ' <span class="badge badge-amber">differs</span>' : ""}</th><td>${esc(row.local)}</td><td>${esc(row.remote)}</td></tr>`).join("")}</tbody>
    </table></div>
    <p class="fine">Whichever version you do not keep as the live case is saved to the conflict archive below — neither version is discarded.</p>
    <div class="button-row">
      <button class="button button-secondary" type="button" data-action="data-resolve" data-choice="local" data-case-id="${esc(item.id)}">Keep this browser's version</button>
      <button class="button button-secondary" type="button" data-action="data-resolve" data-choice="remote" data-case-id="${esc(item.id)}">Use second copy</button>
      <button class="button button-primary" type="button" data-action="data-resolve" data-choice="both" data-case-id="${esc(item.id)}">Keep both as separate cases</button>
    </div></div>`;
}

function syncSection(ctx) {
  const queue = syncQueue(ctx.state);
  const synced = ctx.state.cases.filter(item => item.syncState === "synced_demo");
  const archive = ctx.state.conflictArchive || [];
  return `<section class="panel" aria-labelledby="sync-title">
    <h2 id="sync-title">Demo replica queue <span class="badge badge-amber">Local simulation</span></h2>
    <p>There is <strong>no server and no cross-device sync</strong>. The “demo replica” is a second copy stored in this same browser, used only to show how conflicts would be detected and resolved without overwriting either version.</p>
    ${queue.length ? `<ul class="queue">${queue.map(item => `<li>
      <div><a href="${caseHref(item.id, "match")}">${esc(item.id)}</a> · ${esc(item.trade)} ${item.syncState === "conflict" ? badge("Conflict", "red") : badge("Not in replica", "amber")}<br><small>Local revision ${item.revision || 1} · saved ${esc(formatDate(item.updatedAt))}</small></div>
      ${item.syncState === "conflict" ? "" : `<button class="button button-secondary button-small" type="button" data-action="data-sync" data-case-id="${esc(item.id)}">Copy to demo replica</button>`}
      ${item.syncState === "conflict" ? conflictPanel(ctx, item) : ""}
    </li>`).join("")}</ul>${queue.some(item => item.syncState === "pending") ? '<button class="button button-quiet" type="button" data-action="data-sync-all">Copy all queued cases to demo replica</button>' : ""}` : '<p class="muted">No queued changes. Every case matches its demo-replica copy.</p>'}
    ${synced.length ? `<details><summary>Try a conflict (${plural(synced.length, "case")} in replica)</summary><p class="fine">Simulate an edit to the second copy, then change the case here and copy again to see conflict handling.</p>
      <ul class="queue">${synced.map(item => `<li><div>${esc(item.id)} · replica rev ${ctx.state.demoReplica[item.id]?.revision}</div><button class="button button-quiet button-small" type="button" data-action="data-simulate" data-case-id="${esc(item.id)}">Simulate second-copy edit</button></li>`).join("")}</ul></details>` : ""}
    ${archive.length ? `<h3 class="mt">Conflict archive <span class="count">${archive.length}</span></h3><ul class="queue">${archive.map((entry, index) => `<li><div>${esc(entry.caseId)} · ${entry.side === "local" ? "this browser's" : "second-copy"} version (rev ${entry.revision})<br><small>Archived ${esc(formatDate(entry.archivedAt))} · tasks: “${esc((entry.caseData.declaration?.tasks || "").slice(0, 80))}”</small></div>
      <button class="button button-quiet button-small" type="button" data-action="data-restore-archive" data-index="${index}">Restore as new case</button></li>`).join("")}</ul>` : ""}
  </section>`;
}

function caseImportSection(ctx) {
  const pending = ctx.ui.pendingCaseImport;
  return `<section class="panel" aria-labelledby="import-title"><h2 id="import-title">Import a case</h2>
    <p>Load a <code>.json</code> file previously exported from this prototype. It is validated and previewed before anything is saved. Existing cases are never overwritten.</p>
    <label class="button button-secondary file-button">Choose case file<input type="file" accept="application/json,.json" class="visually-hidden" data-change="data-import-case-file"></label>
    ${pending ? `<div class="preview" role="region" aria-label="Import preview">
      <h3>Preview: ${esc(pending.fileName)}</h3>
      ${pending.result.ok ? `<dl class="stat-list">
          <div><dt>Case ID</dt><dd>${esc(pending.result.record.id)}${pending.result.idCollision ? ` → new ID <strong>${esc(pending.newId)}</strong>` : ""}</dd></div>
          <div><dt>Trade</dt><dd>${esc(pending.result.record.trade)}</dd></div>
          <div><dt>Tasks</dt><dd>${esc(pending.result.record.declaration.tasks.slice(0, 200))}</dd></div>
          <div><dt>Confirmed pack</dt><dd>${esc(pending.result.record.confirmedPackId || "None")}</dd></div>
          <div><dt>Ratings</dt><dd>${Object.keys(pending.result.record.scores).length}</dd></div>
          <div><dt>Assessor review</dt><dd>${pending.result.record.review ? esc(pending.result.record.review.outcome) : "None"}</dd></div>
          <div><dt>Audit entries</dt><dd>${pending.result.audit.length}</dd></div>
        </dl>
        ${pending.result.warnings.map(warning => notice("amber", "Check before importing", esc(warning))).join("")}
        <div class="button-row"><button class="button button-primary" type="button" data-action="data-import-case-apply">Import ${pending.result.idCollision ? "as new copy" : "case"}</button><button class="button button-quiet" type="button" data-action="data-import-cancel">Cancel</button></div>`
      : `${notice("danger", "This file cannot be imported", `<ul>${pending.result.errors.map(error => `<li>${esc(error)}</li>`).join("")}</ul>`)}<button class="button button-quiet" type="button" data-action="data-import-cancel">Dismiss</button>`}
    </div>` : ""}
  </section>`;
}

export const PACK_TEMPLATE = {
  format: PACK_FORMAT,
  formatVersion: PACK_FORMAT_VERSION,
  pack: {
    id: "example-pack-v1",
    title: "Example pack title (replace)",
    sector: "Example sector",
    level: "Level as stated by the source",
    source: "Name and URL of the authoritative source document",
    version: "Version as published by the source",
    effectiveDate: "2026-01-01",
    reviewStatus: "draft — not reviewed",
    description: "Replace every value with properly sourced, permitted data before use.",
    keywords: ["example phrase", "another phrase"],
    units: [{ id: "example-unit", title: "Example unit", criteria: [{ id: "example-criterion", description: "Observable performance criterion text from the source.", indicators: ["Observable indicator"] }] }]
  }
};

function packSection(ctx) {
  const pending = ctx.ui.pendingPackImport;
  const all = ctx.packs();
  return `<section class="panel" aria-labelledby="packs-title"><h2 id="packs-title">Qualification packs</h2>
    <p>Built-in packs are <strong>synthetic illustrations</strong>. You can import a structured pack file with its source, version, effective date and review status. Imported packs are always marked <strong>unverified</strong>: this app cannot confirm that an authorized person reviewed them, whatever the file claims.</p>
    <div class="table-wrap"><table><thead><tr><th scope="col">Pack</th><th scope="col">Source · version</th><th scope="col">Effective</th><th scope="col">Status</th><th scope="col">Used by</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
    <tbody>${all.map(pack => {
      const used = ctx.state.cases.filter(item => item.confirmedPackId === pack.id).length;
      return `<tr><td><strong>${esc(pack.title)}</strong><br><small>${esc(pack.id)} · ${allCriteria(pack).length} criteria</small></td><td>${esc(pack.source)}<br><small>${esc(pack.version)}</small></td><td>${esc(pack.effectiveDate)}</td>
        <td>${badge(packStatusLabel(pack), pack.builtIn ? "amber" : "red")}${pack.claimedReviewStatus ? `<br><small>File claims “${esc(pack.claimedReviewStatus)}”</small>` : ""}</td><td>${plural(used, "case")}</td>
        <td>${pack.builtIn ? "" : `<button class="button button-quiet button-small danger-text" type="button" data-action="data-remove-pack" data-pack-id="${esc(pack.id)}" ${used ? "disabled title=\"In use by a case\"" : ""}>Remove</button>`}</td></tr>`;
    }).join("")}</tbody></table></div>
    <div class="button-row">
      <label class="button button-secondary file-button">Import pack JSON<input type="file" accept="application/json,.json" class="visually-hidden" data-change="data-import-pack-file"></label>
      <button class="button button-quiet" type="button" data-action="data-pack-template">Download pack file template</button>
    </div>
    ${pending ? `<div class="preview" role="region" aria-label="Pack import preview"><h3>Preview: ${esc(pending.fileName)}</h3>
      ${pending.result.ok ? `${pending.result.packs.map(pack => `<dl class="stat-list">
          <div><dt>Title</dt><dd>${esc(pack.title)} <small>(${esc(pack.id)})</small></dd></div>
          <div><dt>Source</dt><dd>${esc(pack.source)}</dd></div>
          <div><dt>Version · effective</dt><dd>${esc(pack.version)} · ${esc(pack.effectiveDate)}</dd></div>
          <div><dt>Review status</dt><dd>Will be stored as <strong>unverified</strong> (file says “${esc(pack.claimedReviewStatus)}”)</dd></div>
          <div><dt>Content</dt><dd>${pack.units.length} units · ${allCriteria(pack).length} criteria · ${pack.keywords.length} matching phrases</dd></div>
        </dl>`).join("")}
        ${notice("amber", "Unverified data", "Only import packs you are permitted to use. An authorized person must review the criteria outside this app before any real use.")}
        <div class="button-row"><button class="button button-primary" type="button" data-action="data-import-pack-apply">Add ${plural(pending.result.packs.length, "pack")} as unverified</button><button class="button button-quiet" type="button" data-action="data-import-pack-cancel">Cancel</button></div>`
      : `${notice("danger", "This pack file is invalid", `<ul>${pending.result.errors.map(error => `<li>${esc(error)}</li>`).join("")}</ul>`)}<button class="button button-quiet" type="button" data-action="data-import-pack-cancel">Dismiss</button>`}
    </div>` : ""}
  </section>`;
}

function resetSection(ctx) {
  return `<section class="panel" aria-labelledby="reset-title"><h2 id="reset-title">Backup and reset</h2>
    <p>Export every case as individual files before clearing this browser. Reset removes all cases, audit history, demo-replica copies, archived conflict versions, imported packs and practice rounds stored by this prototype in this browser.</p>
    <div class="button-row">
      <button class="button button-secondary" type="button" data-action="data-export-all" ${ctx.state.cases.length ? "" : "disabled"}>Export all ${plural(ctx.state.cases.length, "case")}</button>
      <button class="button button-danger" type="button" data-action="data-reset">Reset all local data…</button>
    </div></section>`;
}

export function render(ctx) {
  return `
    <section class="page-head"><div><p class="eyebrow">This browser only</p><h1>Data &amp; offline</h1>
      <p class="lead">Everything in this prototype lives in this browser's local storage. Storage is not encrypted, not backed up and not shared across devices.</p></div></section>
    ${recoverySection(ctx)}
    <div class="data-grid">
      ${statusSection(ctx)}
      ${syncSection(ctx)}
      ${caseImportSection(ctx)}
      ${packSection(ctx)}
      ${resetSection(ctx)}
    </div>`;
}

async function readFile(el) {
  const file = el.files?.[0];
  el.value = "";
  if (!file) return null;
  if (file.size > 2_000_000) throw new Error("File is larger than 2 MB; this prototype only imports small JSON files.");
  return { name: file.name, text: await file.text() };
}

export const actions = {
  "data-download-raw": ctx => {
    const raw = ctx.rawStorage();
    if (raw) ctx.download(`kaushal-setu-raw-backup-${Date.now()}.json`, raw);
  },
  "data-sync": (ctx, el) => {
    const item = ctx.state.cases.find(record => record.id === el.dataset.caseId);
    if (!item) return;
    const result = syncToLocalReplica(ctx.state, item.id);
    ctx.audit(item, `demo_sync_${result}`, result === "conflict" ? "Local and demo-replica versions differ; nothing overwritten." : "Copied to the in-browser demo replica; no network request made.");
    ctx.commit();
    ctx.notify(result === "conflict" ? "Conflict found. Neither version was overwritten." : "Copied to the in-browser demo replica only.", result === "conflict" ? "error" : "success");
    ctx.render();
  },
  "data-sync-all": ctx => {
    let conflicts = 0;
    for (const item of syncQueue(ctx.state).filter(record => record.syncState === "pending")) {
      const result = syncToLocalReplica(ctx.state, item.id);
      if (result === "conflict") conflicts += 1;
      ctx.audit(item, `demo_sync_${result}`, "Bulk copy to the in-browser demo replica.");
    }
    ctx.commit();
    ctx.notify(conflicts ? `${plural(conflicts, "conflict")} found; nothing overwritten.` : "All queued cases copied to the demo replica.", conflicts ? "error" : "success");
    ctx.render();
  },
  "data-simulate": (ctx, el) => {
    if (editLocalReplicaForDemo(ctx.state, el.dataset.caseId)) {
      const item = ctx.state.cases.find(record => record.id === el.dataset.caseId);
      ctx.audit(item, "demo_replica_edited", "Synthetic edit applied to the demo replica copy.");
      ctx.commit();
      ctx.notify("Second copy edited. Change the case here and copy again to see a conflict.");
      ctx.render();
    }
  },
  "data-resolve": async (ctx, el) => {
    const { caseId, choice } = el.dataset;
    const labels = { local: "keep this browser's version (the second copy goes to the archive)", remote: "use the second copy (this browser's version goes to the archive)", both: "keep this browser's version and save the second copy as a new case" };
    const ok = await ctx.confirm({ title: `Resolve conflict on ${caseId}`, body: `<p>You chose to ${esc(labels[choice])}.</p>`, confirmLabel: "Resolve conflict" });
    if (!ok) return;
    const copyId = choice === "both" ? ctx.newCaseId() : undefined;
    const resolved = resolveLocalReplicaConflict(ctx.state, caseId, choice, undefined, { copyId });
    ctx.audit(resolved, "demo_conflict_resolved", { local: "Kept this browser's version; second copy archived.", remote: "Used second copy; this browser's version archived.", both: `Kept both; second copy saved as ${copyId}.` }[choice]);
    ctx.commit();
    ctx.notify("Conflict resolved. No version was discarded.");
    ctx.render();
  },
  "data-restore-archive": (ctx, el) => {
    const entry = ctx.state.conflictArchive[Number(el.dataset.index)];
    if (!entry) return;
    const now = new Date().toISOString();
    const copy = { ...structuredClone(entry.caseData), id: ctx.newCaseId(), duplicatedFrom: entry.caseId, revision: 1, baseRemoteRevision: null, syncState: "pending", review: null, createdAt: now, updatedAt: now };
    ctx.state.cases.push(copy);
    ctx.audit(copy, "archive_restored", `Restored archived ${entry.side} version of ${entry.caseId} as a new case.`);
    ctx.commit();
    ctx.notify(`Archived version restored as ${copy.id}.`);
    ctx.render();
  },
  "data-import-case-file": async (ctx, el) => {
    const file = await readFile(el);
    if (!file) return;
    const result = validateCaseImport(file.text, { existingIds: ctx.state.cases.map(item => item.id), packIds: ctx.packs().map(pack => pack.id) });
    ctx.ui.pendingCaseImport = { fileName: file.name, result, newId: result.idCollision ? ctx.newCaseId() : null };
    if (location.hash !== "#/data") ctx.navigate("#/data");
    else ctx.render();
    document.querySelector("[aria-label='Import preview']")?.scrollIntoView();
  },
  "data-import-case-apply": ctx => {
    const pending = ctx.ui.pendingCaseImport;
    if (!pending?.result.ok) return;
    const record = applyCaseImport(ctx.state, pending.result, { newId: pending.newId });
    ctx.ui.pendingCaseImport = null;
    if (ctx.commit()) ctx.notify(`Imported ${record.id}.`);
    ctx.navigate(caseHref(record.id, "match"));
  },
  "data-import-cancel": ctx => { ctx.ui.pendingCaseImport = null; ctx.render(); },
  "data-import-pack-file": async (ctx, el) => {
    const file = await readFile(el);
    if (!file) return;
    ctx.ui.pendingPackImport = { fileName: file.name, result: validatePackFile(file.text, ctx.packs().map(pack => pack.id)) };
    ctx.render();
  },
  "data-import-pack-apply": ctx => {
    const pending = ctx.ui.pendingPackImport;
    if (!pending?.result.ok) return;
    ctx.state.importedPacks.push(...pending.result.packs);
    ctx.ui.pendingPackImport = null;
    if (ctx.commit()) ctx.notify(`Added ${plural(pending.result.packs.length, "pack")} as unverified. Re-run matching on a case to include it.`);
    ctx.render();
  },
  "data-import-pack-cancel": ctx => { ctx.ui.pendingPackImport = null; ctx.render(); },
  "data-pack-template": ctx => ctx.download("qualification-pack-template.json", PACK_TEMPLATE),
  "data-remove-pack": async (ctx, el) => {
    const packId = el.dataset.packId;
    if (ctx.state.cases.some(item => item.confirmedPackId === packId)) return;
    const ok = await ctx.confirm({ title: "Remove imported pack?", body: `<p>Removes <strong>${esc(packId)}</strong> from this browser. No case currently uses it.</p>`, confirmLabel: "Remove pack", danger: true });
    if (!ok) return;
    ctx.state.importedPacks = ctx.state.importedPacks.filter(pack => pack.id !== packId);
    ctx.commit();
    ctx.render();
  },
  "data-export-all": ctx => {
    for (const item of ctx.state.cases) {
      ctx.download(`${item.id}-synthetic-demo-export.json`, {
        format: "kaushal-setu-case", formatVersion: 1, warning: EXPORT_WARNING, synthetic: true, exportedAt: new Date().toISOString(),
        case: item, audit: ctx.state.audit.filter(entry => entry.caseId === item.id)
      });
    }
    ctx.notify(`Exported ${plural(ctx.state.cases.length, "case")} as separate files.`);
  },
  "data-reset": async ctx => {
    const s = ctx.state;
    const body = `<p>This permanently removes from this browser:</p><ul class="impact-list">
      <li>${plural(s.cases.length, "case")} with their declarations, consent records, ratings and reviews</li>
      <li>${plural(s.audit.length, "audit entry", "audit entries")}</li>
      <li>${plural(Object.keys(s.demoReplica || {}).length, "demo-replica copy", "demo-replica copies")} and ${plural((s.conflictArchive || []).length, "archived version")}</li>
      <li>${plural((s.importedPacks || []).length, "imported pack")} and any practice round</li>
      ${ctx.env.loadError ? "<li>The unreadable saved data (download the raw backup first if you need it)</li>" : ""}
    </ul><p>The cached offline app files are not affected. This cannot be undone.</p>`;
    const ok = await ctx.confirm({ title: "Reset all local data?", body, confirmLabel: "Reset everything", danger: true, requireText: "RESET" });
    if (!ok) return;
    const cleared = ctx.resetStorage();
    ctx.env.loadError = cleared ? null : ctx.env.loadError;
    ctx.notify(cleared ? "All local prototype data was removed." : "The browser refused to clear storage.", cleared ? "success" : "error");
    ctx.navigate("#/cases");
  }
};

