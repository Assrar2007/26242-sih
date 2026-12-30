// Practical assessment: criteria grouped by unit, rating anchors always visible,
// each change saved locally immediately.
import { ratingScale } from "../../data.js";
import { findPack } from "../../core/cases.js";
import { createRubricScore, reviewReadiness } from "../../core/scoring.js";
import { badge, caseHref, esc, formatDate, notice } from "../html.js";

function progressPanel(item, pack) {
  const readiness = reviewReadiness(pack, item.scores);
  const scored = readiness.total - readiness.missingScore.length;
  const pct = readiness.total ? Math.round((scored / readiness.total) * 100) : 0;
  return `<h2>Scoring progress</h2>
    <p class="big-number">${scored}<span>/${readiness.total} rated</span></p>
    <div class="progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${readiness.total}" aria-valuenow="${scored}" aria-label="Criteria rated"><span style="width:${pct}%"></span></div>
    <ol class="unit-nav">${pack.units.map((unit, index) => {
      const done = unit.criteria.filter(criterion => item.scores[criterion.id]?.rating).length;
      return `<li><a href="#unit-${esc(unit.id)}" data-action="assess-jump" data-target="unit-${esc(unit.id)}"><span>${index + 1}. ${esc(unit.title)}</span><span class="${done === unit.criteria.length ? "ok" : "muted"}">${done}/${unit.criteria.length}</span></a></li>`;
    }).join("")}</ol>
    <ul class="check-summary">
      <li class="${readiness.missingScore.length ? "warn" : "ok"}">${readiness.missingScore.length ? `${readiness.missingScore.length} without a rating` : "Every criterion has a rating"}</li>
      <li class="${readiness.missingEvidence.length ? "warn" : "ok"}">${readiness.missingEvidence.length ? `${readiness.missingEvidence.length} rated without an evidence note` : "Every numeric rating has a note"}</li>
    </ul>
    <a class="button button-primary button-full" href="${caseHref(item.id, "review")}">Go to assessor review →</a>
    <p class="fine">Each rating and note is saved to this browser as you go.</p>`;
}

function criterionCard(item, unit, criterion, index) {
  const score = item.scores[criterion.id] || {};
  const name = `rating-${criterion.id}`;
  return `<article class="criterion" id="criterion-${esc(criterion.id)}">
    <div class="criterion-info">
      <p class="criterion-num">${esc(unit.title)} · Criterion ${index + 1}</p>
      <h3>${esc(criterion.description)}</h3>
      ${criterion.indicators.length ? `<p class="indicator-label">Look for:</p><ul class="indicators">${criterion.indicators.map(indicator => `<li>${esc(indicator)}</li>`).join("")}</ul>` : ""}
      <label class="field"><span>Evidence note — what did you observe?</span>
        <textarea rows="3" maxlength="2000" data-change="assess-note" data-criterion-id="${esc(criterion.id)}" placeholder="Describe the observed behaviour, not the person">${esc(score.note || "")}</textarea>
        <small>Record observable actions only. Do not record appearance, accent, disability or demographic traits.</small></label>
      <p class="score-meta" id="meta-${esc(criterion.id)}" aria-live="polite">${score.rating ? `Saved · ${esc(score.assessor || "")} · ${esc(formatDate(score.timestamp))}${score.rating && !score.note && /^[0-3]$/.test(score.rating) ? " · <strong class='warn-text'>needs an evidence note</strong>" : ""}` : "Not rated yet"}</p>
    </div>
    <fieldset class="anchor-scale">
      <legend>Rating <span class="visually-hidden">for ${esc(criterion.description)}</span></legend>
      ${ratingScale.map(option => `<label class="anchor-option ${/^[0-3]$/.test(option.value) ? "" : "anchor-other"}">
        <input type="radio" name="${esc(name)}" value="${option.value}" ${score.rating === option.value ? "checked" : ""} data-change="assess-rate" data-criterion-id="${esc(criterion.id)}">
        <span class="anchor-value">${esc(option.short)}</span>
        <span class="anchor-text"><strong>${esc(option.label.replace(/^\d · /, ""))}</strong><small>${esc(option.anchor)}</small></span>
      </label>`).join("")}
      ${score.rating ? `<button type="button" class="button button-quiet button-small" data-action="assess-clear" data-criterion-id="${esc(criterion.id)}">Clear rating</button>` : ""}
    </fieldset>
  </article>`;
}

export function render(ctx, item) {
  const pack = findPack(ctx.packs(), item.confirmedPackId);
  if (!pack) {
    return item.confirmedPackId
      ? notice("danger", "Confirmed pack is not available", `This case uses pack “${esc(item.confirmedPackId)}”, which is not loaded in this browser. Import the pack under <a href="#/data">Data &amp; offline</a> to view its criteria. Saved ratings are kept.`)
      : `<div class="empty"><h2>Confirm a pack first</h2><p>Practical criteria come from the confirmed pack.</p><a class="button button-primary" href="${caseHref(item.id, "match")}">Review pack matches</a></div>`;
  }
  return `
    <section class="step-head"><div><h2>Observe the practical task</h2>
      <p class="lead">Rate what you observe against each criterion. Anchors for every rating are shown beside it. “Not observed” is not a failing score.</p></div>
      ${badge(pack.reviewStatus === "illustrative" ? "Illustrative criteria" : "Unverified imported criteria", "amber")}</section>
    ${item.review ? notice("blue", "An assessor review is already recorded", "Changing ratings now will clear that review so it can be re-recorded against the updated evidence.") : ""}
    <div class="assess-layout">
      <div class="assess-main">
        <label class="field assessor-field"><span>Assessor name (demo identity — not authenticated)</span>
          <input value="${esc(item.assessorName || "")}" maxlength="80" data-change="assess-assessor" placeholder="Name used to attribute ratings"></label>
        ${pack.units.map((unit, unitIndex) => `<section class="unit" id="unit-${esc(unit.id)}" aria-labelledby="unit-title-${esc(unit.id)}">
          <header class="unit-head"><span class="unit-no">Unit ${unitIndex + 1}</span><h2 id="unit-title-${esc(unit.id)}">${esc(unit.title)}</h2><span class="muted">${unit.criteria.length} criteria</span></header>
          ${unit.criteria.map((criterion, index) => criterionCard(item, unit, criterion, index)).join("")}
        </section>`).join("")}
      </div>
      <aside class="side-panel sticky" id="assess-progress" aria-label="Scoring progress">${progressPanel(item, pack)}</aside>
    </div>`;
}

function saveScore(ctx, criterionId, rating, note) {
  const item = ctx.currentCase();
  const pack = item && findPack(ctx.packs(), item.confirmedPackId);
  if (!item || !pack) return;
  if (item.syncState === "conflict") {
    ctx.notify("Resolve the pending sync conflict before changing this case.", "error");
    ctx.render();
    return;
  }
  const hadReview = Boolean(item.review);
  if (rating) item.scores[criterionId] = createRubricScore(criterionId, rating, note, item.assessorName || "Demo assessor", new Date().toISOString());
  else delete item.scores[criterionId];
  if (hadReview) item.review = null;
  const ok = ctx.changeCase(item, "rubric_saved", `${criterionId}: ${rating || "cleared"}${note ? " (with note)" : ""}${hadReview ? "; prior review cleared" : ""}`);
  if (hadReview) { ctx.render(); return; }
  const score = item.scores[criterionId];
  const meta = document.querySelector(`#meta-${CSS.escape(criterionId)}`);
  if (meta) meta.innerHTML = score
    ? `${ok ? "Saved" : "<strong class='warn-text'>Not saved</strong>"} · ${esc(score.assessor)} · ${esc(formatDate(score.timestamp))}${/^[0-3]$/.test(score.rating) && !score.note ? " · <strong class='warn-text'>needs an evidence note</strong>" : ""}`
    : "Not rated yet";
  ctx.rerenderRegion("#assess-progress", progressPanel(item, pack));
}

export const actions = {
  "assess-rate": (ctx, el) => {
    const item = ctx.currentCase();
    const typed = document.querySelector(`textarea[data-criterion-id="${CSS.escape(el.dataset.criterionId)}"]`)?.value;
    saveScore(ctx, el.dataset.criterionId, el.value, typed ?? item?.scores[el.dataset.criterionId]?.note ?? "");
    const fieldset = el.closest("fieldset");
    if (fieldset && !fieldset.querySelector("[data-action=assess-clear]")) {
      fieldset.insertAdjacentHTML("beforeend", `<button type="button" class="button button-quiet button-small" data-action="assess-clear" data-criterion-id="${esc(el.dataset.criterionId)}">Clear rating</button>`);
    }
  },
  "assess-note": (ctx, el) => {
    const item = ctx.currentCase();
    const existing = item?.scores[el.dataset.criterionId];
    if (!existing) {
      const meta = document.querySelector(`#meta-${CSS.escape(el.dataset.criterionId)}`);
      if (meta) meta.textContent = "Note kept on screen — choose a rating to save it with the rating.";
      return;
    }
    saveScore(ctx, el.dataset.criterionId, existing.rating, el.value);
  },
  "assess-clear": (ctx, el) => {
    saveScore(ctx, el.dataset.criterionId, "", "");
    const fieldset = el.closest("fieldset");
    fieldset?.querySelectorAll("input[type=radio]").forEach(input => { input.checked = false; });
    const note = document.querySelector(`textarea[data-criterion-id="${CSS.escape(el.dataset.criterionId)}"]`);
    if (note) note.value = "";
    el.remove();
  },
  "assess-assessor": (ctx, el) => {
    const item = ctx.currentCase();
    if (!item) return;
    item.assessorName = el.value.trim();
    if (ctx.changeCase(item, "assessor_named", `Assessor name set to "${item.assessorName || "(blank)"}".`)) ctx.notify("Assessor name saved.");
  },
  "assess-jump": (ctx, el) => {
    const target = document.getElementById(el.dataset.target);
    target?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    target?.querySelector("input, textarea")?.focus({ preventScroll: true });
  }
};
