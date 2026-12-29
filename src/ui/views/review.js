// Assessor review: evidence summary, readiness gaps, sign-off and audit trail.
import { ratingScale } from "../../data.js";
import { caseAudit, findPack } from "../../core/cases.js";
import { packStatusLabel } from "../../core/matching.js";
import { reviewReadiness, summarizeScores, allCriteria } from "../../core/scoring.js";
import { badge, caseHref, esc, formatDate, notice, plural } from "../html.js";
import { deleteCaseFlow } from "./cases.js";

const OUTCOMES = {
  recommend_review: { label: "Recommend further qualification review", tone: "green", help: "An assessor recommendation for a formal process — not a certification." },
  request_more_evidence: { label: "Request more evidence", tone: "amber", help: "Explain which demonstration or evidence is needed." }
};

function group(title, tone, items, item, empty, describe) {
  return `<section class="evidence-group evidence-${tone}"><h3>${esc(title)} <span class="count">${items.length}</span></h3>
    ${items.length ? `<ul>${items.map(criterion => {
      const score = item.scores[criterion.id];
      return `<li><a href="${caseHref(item.id, "assess")}#criterion-${esc(criterion.id)}" class="criterion-link">${esc(criterion.description)}</a>
        <small>${esc(criterion.unitTitle)}${score?.rating ? ` · ${esc(ratingScale.find(option => option.value === score.rating)?.label || score.rating)}` : ""}</small>
        ${describe ? describe(criterion, score) : ""}</li>`;
    }).join("")}</ul>` : `<p class="muted">${esc(empty)}</p>`}</section>`;
}

export function render(ctx, item) {
  const pack = findPack(ctx.packs(), item.confirmedPackId);
  if (!pack) {
    return `<div class="empty"><h2>Confirm a pack first</h2><p>The review summarizes ratings against the confirmed pack's criteria.</p><a class="button button-primary" href="${caseHref(item.id, "match")}">Review pack matches</a></div>`;
  }
  const readiness = reviewReadiness(pack, item.scores);
  const summary = summarizeScores(allCriteria(pack), item.scores);
  const noteText = (criterion, score) => score?.note ? `<p class="evidence-note">“${esc(score.note)}”</p>` : "";
  const history = caseAudit(ctx.state, item.id);
  return `
    <section class="step-head"><div><h2>Review the evidence and record the next step</h2>
      <p class="lead">This summary supports professional judgement. It does not award, deny or determine a qualification, and no score is converted into a pass or fail.</p></div>
      ${badge("Human sign-off required", "purple")}</section>

    <div class="review-layout">
      <div class="review-main">
        <section class="readiness ${readiness.readyForRecommendation ? "readiness-ok" : "readiness-warn"}" aria-label="Review readiness">
          <h2>${readiness.readyForRecommendation ? "Documentation complete" : "Documentation incomplete"}</h2>
          ${readiness.blockers.length ? `<ul>${readiness.blockers.map(blocker => `<li>${esc(blocker)}</li>`).join("")}</ul><a class="button button-secondary button-small" href="${caseHref(item.id, "assess")}">Complete in assessment →</a>` : "<p>Every criterion has a rating, and every numeric rating has an evidence note.</p>"}
          <dl class="metric-row">
            <div><dt>Rated</dt><dd>${summary.rated}/${summary.applicable}</dd></div>
            <div><dt>Demonstrated (2+)</dt><dd>${readiness.demonstrated.length}</dd></div>
            <div><dt>Gaps (below 2)</dt><dd>${readiness.gaps.length}</dd></div>
            <div><dt>Not observed</dt><dd>${readiness.notObserved.length}</dd></div>
            <div><dt>Not applicable</dt><dd>${readiness.notApplicable.length}</dd></div>
          </dl>
        </section>

        <div class="evidence-grid">
          ${group("Missing ratings", "danger", readiness.missingScore, item, "None — every criterion is rated.")}
          ${group("Rated without evidence note", "warn", readiness.missingEvidence, item, "None — every numeric rating has a note.")}
          ${group("Demonstrated", "ok", readiness.demonstrated, item, "No criteria rated 2 or 3 yet.", noteText)}
          ${group("Gaps to discuss", "warn", readiness.gaps, item, "No criteria rated below 2.", noteText)}
          ${group("Not observed", "muted", readiness.notObserved, item, "All applicable criteria were observed.", noteText)}
          ${group("Not applicable", "muted", readiness.notApplicable, item, "None marked not applicable.", noteText)}
        </div>
        <p class="fine">Not observed, not applicable or missing ratings do not indicate a lack of skill.</p>

        <section class="panel signoff" aria-labelledby="signoff-title">
          <h2 id="signoff-title">Assessor's recorded action</h2>
          ${item.review ? `<div class="recorded-review">${badge(OUTCOMES[item.review.outcome]?.label || item.review.outcome, OUTCOMES[item.review.outcome]?.tone || "neutral")}
            <p>${esc(item.review.notes)}</p><small>Recorded by ${esc(item.review.assessor)} · ${esc(formatDate(item.review.timestamp))}${item.review.attested ? " · attestation recorded" : ""}</small></div>` : '<p class="muted">No action recorded yet.</p>'}
          <form data-submit="review-save" class="signoff-form">
            <label class="field"><span>Assessor name <b aria-hidden="true">*</b></span><input name="assessor" required maxlength="80" value="${esc(item.assessorName || "")}" placeholder="Name of reviewing assessor"></label>
            <label class="field"><span>Review notes <b aria-hidden="true">*</b></span><textarea name="notes" required rows="4" maxlength="3000" placeholder="Strengths, gaps, uncertainty and what further evidence is needed">${esc(item.review?.notes || "")}</textarea></label>
            <fieldset class="choice-group"><legend>Next step <b aria-hidden="true">*</b></legend>
              ${Object.entries(OUTCOMES).map(([value, outcome]) => {
                const blocked = value === "recommend_review" && !readiness.readyForRecommendation;
                return `<label class="choice-card ${blocked ? "is-disabled" : ""}"><input type="radio" name="outcome" value="${value}" required ${item.review?.outcome === value ? "checked" : ""} ${blocked ? "disabled" : ""}>
                  <span><strong>${esc(outcome.label)}</strong><small>${esc(blocked ? "Available once every criterion is rated and every numeric rating has an evidence note." : outcome.help)}</small></span></label>`;
              }).join("")}
            </fieldset>
            <label class="check"><input type="checkbox" name="attestation" required><span>I reviewed the criteria, evidence and uncertainty myself. My decision is my own; no automated score determines certification. <b aria-hidden="true">*</b></span></label>
            <p class="fine">This prototype cannot verify that the named person is an authorized assessor.</p>
            <button class="button button-primary" type="submit">${item.review ? "Update recorded action" : "Record assessor action"}</button>
          </form>
        </section>
      </div>

      <aside class="side-panel">
        <h2>Case record</h2>
        <dl class="stat-list">
          <div><dt>Pack</dt><dd>${esc(pack.title)}</dd></div>
          <div><dt>Pack status</dt><dd>${esc(packStatusLabel(pack))}</dd></div>
          <div><dt>Pack version</dt><dd>${esc(pack.version)} · ${esc(pack.effectiveDate)}</dd></div>
          <div><dt>Consent</dt><dd>${esc(formatDate(item.consent?.recordedAt))}${item.consent?.evidence ? " · incl. evidence notes" : ""}</dd></div>
          <div><dt>Evidence notes linked</dt><dd>${Object.values(item.scores).filter(score => score.evidenceRef).length}</dd></div>
          <div><dt>Last local save</dt><dd>${esc(formatDate(item.updatedAt))}</dd></div>
        </dl>
        <h2 class="mt">Audit history <span class="count">${history.length}</span></h2>
        <ol class="timeline">${history.slice(0, 25).map(entry => `<li><strong>${esc(entry.action.replaceAll("_", " "))}</strong><p>${esc(entry.detail)}</p><time>${esc(formatDate(entry.createdAt))}</time></li>`).join("")}</ol>
        ${history.length > 25 ? `<p class="fine">Showing latest 25 of ${plural(history.length, "entry", "entries")}. Export the case for the full history.</p>` : ""}
        <hr>
        <button type="button" class="button button-danger button-full" data-action="review-delete">Delete this case…</button>
      </aside>
    </div>`;
}

export const actions = {
  "review-save": (ctx, form) => {
    const item = ctx.currentCase();
    if (!item) return;
    if (!form.reportValidity()) return;
    const values = Object.fromEntries(new FormData(form));
    const pack = findPack(ctx.packs(), item.confirmedPackId);
    if (values.outcome === "recommend_review" && !reviewReadiness(pack, item.scores).readyForRecommendation) {
      ctx.notify("Complete every rating and evidence note before recording a recommendation.", "error");
      return;
    }
    item.assessorName = values.assessor.trim();
    item.review = { outcome: values.outcome, notes: values.notes.trim(), assessor: item.assessorName, timestamp: new Date().toISOString(), attested: values.attestation === "on" };
    if (ctx.changeCase(item, "assessor_review_saved", `${item.review.outcome}: ${item.review.notes}`)) {
      ctx.notify("Assessor action recorded. No certification decision was made.");
      ctx.render();
    }
  },
  "review-delete": async ctx => {
    const item = ctx.currentCase();
    if (item && await deleteCaseFlow(ctx, item.id)) ctx.navigate("#/cases");
  }
};
