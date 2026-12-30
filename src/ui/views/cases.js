// Case list / dashboard: search, status filters, next action, case actions.
import { STATUS_FILTERS, WORKFLOW_STEPS, countByStatus, createDemoCase, deleteLocalCase, deletionImpact, duplicateCase, filterCases } from "../../core/cases.js";
import { exportCase } from "../../core/portability.js";
import { syncQueue } from "../../core/sync.js";
import { badge, caseHref, esc, formatDate, plural } from "../html.js";
import { nextHref } from "./workspace.js";

export const title = "Assessment cases";

function caseRow(item, progress) {
  const pct = Math.round((progress.completedSteps / WORKFLOW_STEPS.length) * 100);
  const scoring = progress.totalCriteria ? `${progress.scored}/${progress.totalCriteria} criteria rated` : "No pack confirmed";
  return `<li class="case-card">
    <div class="case-card-main">
      <div class="case-card-title">
        <a href="${caseHref(item.id, "match")}" class="case-id">${esc(item.id)}</a>
        ${badge(progress.statusLabel, progress.tone)}
        ${item.demo ? badge("Synthetic", "amber") : ""}${item.importedFrom ? badge("Imported", "neutral") : ""}${item.duplicatedFrom ? badge("Copy", "neutral") : ""}
      </div>
      <p class="case-card-sub">${esc(item.trade)} · ${esc(progress.pack ? progress.pack.title : "Pack not confirmed")}</p>
      <p class="case-card-tasks">${esc((item.declaration?.tasks || "").slice(0, 140))}${(item.declaration?.tasks || "").length > 140 ? "…" : ""}</p>
      <div class="mini-progress" aria-label="${progress.completedSteps} of ${WORKFLOW_STEPS.length} steps complete"><span style="width:${pct}%"></span></div>
      <p class="case-card-meta">${progress.completedSteps}/${WORKFLOW_STEPS.length} steps · ${esc(scoring)} · Updated ${esc(formatDate(item.updatedAt))}${item.syncState === "pending" ? " · not in demo replica" : ""}</p>
    </div>
    <div class="case-card-actions">
      <a class="button button-primary button-small" href="${nextHref(item, progress)}">${esc(progress.next.label)} →</a>
      <div class="button-row tight">
        <button class="button button-quiet button-small" type="button" data-action="case-duplicate" data-case-id="${esc(item.id)}" aria-label="Duplicate ${esc(item.id)}">Duplicate</button>
        <button class="button button-quiet button-small" type="button" data-action="case-export" data-case-id="${esc(item.id)}" aria-label="Export ${esc(item.id)} as JSON">Export</button>
        <button class="button button-quiet button-small danger-text" type="button" data-action="case-delete" data-case-id="${esc(item.id)}" aria-label="Delete ${esc(item.id)}">Delete</button>
      </div>
    </div>
  </li>`;
}

export function renderResults(ctx) {
  const results = filterCases(ctx.state.cases, ctx.ui.filters, ctx.packs());
  const total = ctx.state.cases.length;
  if (!total) {
    return `<div class="empty"><h2>No assessment cases yet</h2><p>Start an intake to capture a worker's experience, or open a clearly labeled synthetic walkthrough to explore the workflow.</p>
      <div class="button-row"><a class="button button-primary" href="#/new">Start worker intake</a><button class="button button-secondary" type="button" data-action="cases-demo">Open synthetic walkthrough</button></div></div>`;
  }
  const summary = `<p class="results-summary" role="status">${results.length === total ? `Showing all ${plural(total, "case")}` : `Showing ${results.length} of ${plural(total, "case")}`}</p>`;
  if (!results.length) {
    return `${summary}<div class="empty compact"><h2>No cases match</h2><p>Try a different search or status filter.</p><button class="button button-secondary" type="button" data-action="cases-clear-filters">Clear filters</button></div>`;
  }
  return `${summary}<ul class="case-list">${results.map(({ item, progress }) => caseRow(item, progress)).join("")}</ul>`;
}

export function render(ctx) {
  const counts = countByStatus(ctx.state.cases, ctx.packs());
  const { filters } = ctx.ui;
  const recent = filterCases(ctx.state.cases, {}, ctx.packs()).find(({ progress }) => !["recommended"].includes(progress.statusKey));
  const queue = syncQueue(ctx.state).length;
  return `
    <section class="page-head">
      <div>
        <p class="eyebrow">Field assessment workspace</p>
        <h1>Assessment cases</h1>
        <p class="lead">Each case moves through four steps: declaration, pack match, practical assessment and assessor review. A qualified assessor makes every decision.</p>
      </div>
      <div class="button-row">
        <a class="button button-primary" href="#/new">＋ New worker intake</a>
        <label class="button button-secondary file-button">Import case JSON<input type="file" accept="application/json,.json" data-change="data-import-case-file" class="visually-hidden"></label>
      </div>
    </section>

    ${recent ? `<section class="resume-card" aria-label="Continue assessment">
      <div><p class="eyebrow">Continue where you left off</p><p class="resume-title"><strong>${esc(recent.item.id)}</strong> · ${esc(recent.item.trade)} · ${badge(recent.progress.statusLabel, recent.progress.tone)}</p></div>
      <a class="button button-primary" href="${nextHref(recent.item, recent.progress)}">${esc(recent.progress.next.label)} →</a>
    </section>` : ""}

    <section class="filter-panel" aria-label="Search and filter cases">
      <label class="search-field"><span class="visually-hidden">Search cases</span>
        <input type="search" id="case-search" placeholder="Search by case ID, trade, task, assessor or pack" value="${esc(filters.query)}" data-input="cases-search" autocomplete="off"></label>
      <label class="select-inline"><span>Origin</span>
        <select data-change="cases-origin">
          ${[["all", "All origins"], ["own", "Created here"], ["demo", "Synthetic walkthrough"], ["imported", "Imported"]].map(([value, label]) => `<option value="${value}" ${filters.origin === value ? "selected" : ""}>${label}</option>`).join("")}
        </select></label>
      <div class="chip-row" role="group" aria-label="Filter by status">
        ${STATUS_FILTERS.map(filter => `<button type="button" class="chip ${filters.status === filter.id ? "chip-active" : ""}" aria-pressed="${filters.status === filter.id}" data-action="cases-status" data-status="${filter.id}">${esc(filter.label)} <span class="chip-count">${counts[filter.id] || 0}</span></button>`).join("")}
      </div>
    </section>

    <div class="cases-layout">
      <section id="case-results" aria-label="Case results">${renderResults(ctx)}</section>
      <aside class="side-panel">
        <h2>On this device</h2>
        <dl class="stat-list">
          <div><dt>Cases saved locally</dt><dd>${ctx.state.cases.length}</dd></div>
          <div><dt>Not yet in demo replica</dt><dd><a href="#/data">${queue}</a></dd></div>
          <div><dt>Assessor reviews recorded</dt><dd>${ctx.state.cases.filter(item => item.review).length}</dd></div>
          <div><dt>Imported packs (unverified)</dt><dd><a href="#/data">${(ctx.state.importedPacks || []).length}</a></dd></div>
        </dl>
        <p class="fine">Cases are stored unencrypted in this browser only. Nothing is sent to a server. Do not enter real worker records.</p>
        ${ctx.state.cases.some(item => item.demo) ? "" : `<button class="button button-quiet button-full" type="button" data-action="cases-demo">Open synthetic walkthrough</button>`}
      </aside>
    </div>`;
}

function refreshResults(ctx) {
  ctx.rerenderRegion("#case-results", renderResults(ctx));
}

export async function deleteCaseFlow(ctx, caseId) {
  const impact = deletionImpact(ctx.state, caseId);
  if (!impact) return false;
  const body = `<p>This permanently removes the following from <strong>this browser</strong>:</p>
    <ul class="impact-list">
      <li>Case record ${esc(caseId)}, its declaration and consent record</li>
      <li>${plural(impact.scores, "criterion rating")} and ${plural(impact.evidenceNotes, "evidence note")}</li>
      <li>${impact.hasReview ? "The recorded assessor review" : "No assessor review (none recorded)"}</li>
      <li>${plural(impact.auditEntries, "audit history entry", "audit history entries")}</li>
      <li>${impact.hasReplica ? "Its simulated demo-replica copy" : "No demo-replica copy"}${impact.archivedVersions ? ` and ${plural(impact.archivedVersions, "archived conflict version")}` : ""}</li>
    </ul>
    <p>This cannot be undone. No server copy exists. Export the case first if you need it.</p>`;
  const ok = await ctx.confirm({ title: `Delete ${caseId}?`, body, confirmLabel: "Delete case", danger: true });
  if (!ok) return false;
  deleteLocalCase(ctx.state, caseId);
  ctx.commit();
  ctx.notify(`${caseId} and its notes were deleted from this browser.`);
  return true;
}

export function exportCaseFile(ctx, caseId) {
  const data = exportCase(ctx.state, caseId);
  ctx.download(`${caseId}-synthetic-demo-export.json`, data);
  ctx.notify(`Exported ${caseId}. The file is marked as synthetic demo data and is not encrypted.`);
}

export const actions = {
  "cases-search": (ctx, el) => { ctx.ui.filters.query = el.value; refreshResults(ctx); },
  "cases-origin": (ctx, el) => { ctx.ui.filters.origin = el.value; refreshResults(ctx); },
  "cases-status": (ctx, el) => {
    ctx.ui.filters.status = el.dataset.status;
    ctx.render();
    document.querySelector(`[data-status="${el.dataset.status}"]`)?.focus();
  },
  "cases-clear-filters": ctx => { ctx.ui.filters = { query: "", status: "all", origin: "all" }; ctx.render(); },
  "cases-demo": ctx => {
    let item = ctx.state.cases.find(record => record.demo);
    if (!item) {
      item = createDemoCase(ctx.packs());
      if (ctx.state.cases.some(record => record.id === item.id)) item.id = ctx.newCaseId();
      ctx.state.cases.push(item);
      ctx.audit(item, "synthetic_demo_created", "Clearly labeled synthetic walkthrough case created.");
      ctx.commit();
      ctx.notify("Synthetic walkthrough case created.");
    }
    ctx.navigate(caseHref(item.id, "match"));
  },
  "case-duplicate": (ctx, el) => {
    const original = ctx.state.cases.find(record => record.id === el.dataset.caseId);
    if (!original) return;
    const copy = duplicateCase(original, { id: ctx.newCaseId() });
    ctx.state.cases.push(copy);
    ctx.audit(copy, "case_duplicated", `Duplicated from ${original.id}. Assessor review not copied; original unchanged.`);
    ctx.commit();
    ctx.notify(`Created ${copy.id} as a copy of ${original.id}. The original is unchanged.`);
    ctx.navigate(caseHref(copy.id, "match"));
  },
  "case-export": (ctx, el) => exportCaseFile(ctx, el.dataset.caseId),
  "case-delete": async (ctx, el) => {
    const deleted = await deleteCaseFlow(ctx, el.dataset.caseId);
    if (deleted) ctx.navigate("#/cases");
  }
};
