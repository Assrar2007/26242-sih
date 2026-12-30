// Assessor-consistency practice: anonymized samples, independent submissions,
// selectable agreement metric and an exportable report with limitations.
import { agreementSample, agreementSampleMeta, consistencyScenarios, ratingScale } from "../../data.js";
import {
  AGREEMENT_METRICS, MIN_RECOMMENDED_SAMPLE, buildConsistencyReport, computeAgreement, createPracticeRound,
  formatAgreement, practicePairs, practiceRoundComplete, submitPracticeRatings
} from "../../core/agreement.js";
import { badge, esc, notice } from "../html.js";

export const title = "Consistency practice";

function metricPicker(ctx) {
  return `<label class="select-inline"><span>Agreement metric</span><select data-change="quality-metric">${Object.entries(AGREEMENT_METRICS).map(([key, metric]) =>
    `<option value="${key}" ${ctx.ui.qualityMetric === key ? "selected" : ""}>${esc(metric.label)}</option>`).join("")}</select></label>`;
}

function resultBlock(pairs, metric, label) {
  const result = computeAgreement(pairs, metric);
  return `<div class="result-block"><p class="eyebrow">${esc(AGREEMENT_METRICS[metric].label)}</p><p class="big-number">${formatAgreement(result, metric)}</p>
    <p class="muted">${result.sampleSize} paired ratings · ${esc(label)} · ordinal 0–3</p>
    ${result.sampleSize < MIN_RECOMMENDED_SAMPLE ? `<p class="warn-text">Too few pairs for a stable estimate (${MIN_RECOMMENDED_SAMPLE}+ typically needed).</p>` : ""}</div>`;
}

function pairTable(pairs, labels = ["Rater A", "Rater B"]) {
  return `<div class="table-wrap"><table><thead><tr><th scope="col">Sample ID</th><th scope="col">${esc(labels[0])}</th><th scope="col">${esc(labels[1])}</th><th scope="col">Difference</th></tr></thead>
    <tbody>${pairs.map(pair => `<tr><td>${esc(pair.criterion)}</td><td>${pair.assessorA}</td><td>${pair.assessorB}</td><td>${pair.assessorA === pair.assessorB ? badge("Same", "green") : `${Math.abs(pair.assessorA - pair.assessorB)} pt`}</td></tr>`).join("")}</tbody></table></div>`;
}

function roundSection(ctx) {
  const round = ctx.state.consistencyRound;
  if (!round) {
    return `<section class="panel"><h2>Paired practice round</h2>
      <p>Two raters independently score the same ${consistencyScenarios.length} synthetic scenarios. Samples are shown only by anonymized ID in a shuffled order, and each rater's scores stay hidden until both have submitted.</p>
      <button class="button button-primary" type="button" data-action="quality-new-round">Start a practice round</button></section>`;
  }
  const scenario = id => consistencyScenarios.find(entry => entry.id === id);
  if (practiceRoundComplete(round)) {
    const pairs = practicePairs(round);
    return `<section class="panel"><h2>Practice round ${esc(round.id)} — both submissions received</h2>
      ${resultBlock(pairs, ctx.ui.qualityMetric, "synthetic practice round")}
      ${pairTable(pairs, [round.submissions.A.label, round.submissions.B.label])}
      <details><summary>Reveal which scenario each sample ID was</summary><ul>${round.samples.map(sample => `<li><strong>${esc(sample.sampleId)}</strong>: ${esc(scenario(sample.scenarioId).title)}</li>`).join("")}</ul></details>
      <div class="button-row"><button class="button button-secondary" type="button" data-action="quality-export-round">Export round report (JSON)</button><button class="button button-quiet" type="button" data-action="quality-new-round">Start a new round</button></div></section>`;
  }
  const slot = round.submissions.A ? "B" : "A";
  return `<section class="panel"><h2>Practice round ${esc(round.id)} — Rater ${slot}</h2>
    ${round.submissions.A ? notice("blue", "Rater A has submitted", "Their scores are hidden. Hand the device to the second rater, who should not see the first rater's screen or notes.") : notice("blue", "Rater A goes first", "After you submit, your scores are hidden until Rater B has submitted.")}
    <form data-submit="quality-submit" data-slot="${slot}" class="round-form">
      <label class="field"><span>Anonymous rater code</span><input name="label" required maxlength="20" placeholder="e.g. R-${slot === "A" ? "17" : "42"}" autocomplete="off"><small>Use a code, not a name.</small></label>
      ${round.samples.map(sample => {
        const item = scenario(sample.scenarioId);
        return `<fieldset class="round-sample"><legend>Sample ${esc(sample.sampleId)}</legend><p>${esc(item.description)}</p>
          <div class="scale-row">${ratingScale.slice(0, 4).map(option => `<label class="scale-pill" title="${esc(option.anchor)}"><input type="radio" name="${esc(sample.sampleId)}" value="${option.value}" required><span>${option.value}</span><small>${esc(option.label.replace(/^\d · /, ""))}</small></label>`).join("")}</div></fieldset>`;
      }).join("")}
      <button class="button button-primary" type="submit">Submit Rater ${slot} ratings</button>
    </form>
    <button class="button button-quiet button-small" type="button" data-action="quality-new-round">Discard and restart round</button></section>`;
}

export function render(ctx) {
  const metric = ctx.ui.qualityMetric;
  return `
    <section class="page-head"><div><p class="eyebrow">Assessor consistency</p><h1>Consistency practice</h1>
      <p class="lead">Practise paired scoring and see how agreement would be reported. These exercises demonstrate a reporting method only; they are not evidence of real assessor consistency.</p></div>
      <div>${metricPicker(ctx)}</div></section>
    ${notice("amber", "Synthetic data only", "All samples and ratings on this page are fabricated or practice inputs. No claim of improved real-world agreement is made: that would need an authorized, sufficiently sized evaluation dataset, independently assigned raters and a documented protocol.")}
    <div class="quality-grid">
      ${roundSection(ctx)}
      <section class="panel"><h2>${esc(agreementSampleMeta.label)} ${badge("Synthetic", "amber")}</h2>
        <p class="fine">${esc(agreementSampleMeta.description)}</p>
        ${resultBlock(agreementSample, metric, "fabricated example")}
        ${pairTable(agreementSample)}
        <button class="button button-secondary" type="button" data-action="quality-export-sample">Export example report (JSON)</button>
      </section>
      <aside class="side-panel"><h2>Reading the metrics</h2>
        <dl class="stat-list">
          <div><dt>Quadratic κ</dt><dd>Chance-corrected; large disagreements count much more than adjacent ones.</dd></div>
          <div><dt>Linear κ</dt><dd>Chance-corrected; disagreement penalty grows evenly with distance.</dd></div>
          <div><dt>Exact %</dt><dd>Share of identical ratings; not corrected for chance.</dd></div>
        </dl>
        <p class="fine">Kappa is undefined (N/A) when both raters use one category only.</p></aside>
    </div>`;
}

function exportReport(ctx, pairs, source, raters) {
  const report = buildConsistencyReport({ pairs, metric: ctx.ui.qualityMetric, source, synthetic: true, raters });
  ctx.download(`consistency-report-${ctx.ui.qualityMetric}-synthetic.json`, report);
  ctx.notify("Report exported. It is labeled synthetic and lists its limitations.");
}

export const actions = {
  "quality-metric": (ctx, el) => { ctx.ui.qualityMetric = el.value; ctx.render(); },
  "quality-new-round": async ctx => {
    if (ctx.state.consistencyRound && !practiceRoundComplete(ctx.state.consistencyRound) && ctx.state.consistencyRound.submissions.A) {
      const ok = await ctx.confirm({ title: "Discard this round?", body: "<p>Rater A's hidden submission will be discarded.</p>", confirmLabel: "Discard and restart", danger: true });
      if (!ok) return;
    }
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    ctx.state.consistencyRound = createPracticeRound(consistencyScenarios, seed);
    ctx.commit();
    ctx.render();
  },
  "quality-submit": (ctx, form) => {
    if (!form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form));
    const { label, ...ratings } = data;
    ctx.state.consistencyRound = submitPracticeRatings(ctx.state.consistencyRound, form.dataset.slot, label, ratings);
    ctx.commit();
    ctx.notify(form.dataset.slot === "A" ? "Rater A saved and hidden. Rater B can now score." : "Both submissions received; agreement calculated.");
    ctx.render();
  },
  "quality-export-round": ctx => {
    const round = ctx.state.consistencyRound;
    exportReport(ctx, practicePairs(round), `Practice round ${round.id} (synthetic scenarios)`, [round.submissions.A.label, round.submissions.B.label]);
  },
  "quality-export-sample": ctx => exportReport(ctx, agreementSample, "Fabricated example ratings bundled with the prototype", ["Synthetic A", "Synthetic B"])
};
