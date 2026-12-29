// Pack-matching review: side-by-side candidate comparison with provenance.
import { FIELD_LABELS, SIGNALS, declarationMatchInput, matchPacks, packStatusLabel, splitPhrases } from "../../core/matching.js";
import { allCriteria } from "../../core/scoring.js";
import { badge, caseHref, esc, notice, plural } from "../html.js";

function highlight(phrase, keywords) {
  let html = esc(phrase);
  for (const keyword of keywords) {
    const escaped = esc(keyword.toLocaleLowerCase()).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}>])(${escaped}(?:e?s)?)(?=$|[^\\p{L}\\p{N}<])`, "giu");
    html = html.replace(pattern, (match, lead, word) => `${lead}<mark>${word}</mark>`);
  }
  return html;
}

function declarationPanel(item, allMatched) {
  const input = declarationMatchInput(item);
  const rows = Object.entries(input).map(([field, text]) => {
    const phrases = splitPhrases(text);
    return `<div class="decl-field"><h3>${esc(FIELD_LABELS[field])}</h3>${phrases.length
      ? `<ul class="phrase-list">${phrases.map(phrase => `<li>${highlight(phrase, allMatched)}</li>`).join("")}</ul>`
      : '<p class="muted">Nothing entered</p>'}</div>`;
  }).join("");
  return `<aside class="side-panel decl-panel"><h2>Declaration used for matching</h2><p class="fine">Highlighted words matched an indicative phrase in at least one pack.</p>${rows}
    ${item.declaration.evidence ? `<div class="decl-field"><h3>Evidence notes</h3><p>${esc(item.declaration.evidence)}</p></div>` : ""}
    <a class="button button-quiet button-full" href="${caseHref(item.id, "details")}">Correct the declaration</a></aside>`;
}

export function render(ctx, item) {
  const packs = ctx.packs();
  const results = item.matches.map(result => ({ result, pack: packs.find(pack => pack.id === result.packId) })).filter(entry => entry.pack);
  const missingPacks = packs.filter(pack => !item.matches.some(result => result.packId === pack.id));
  const stale = missingPacks.length > 0 || results.some(({ result }) => !result.unmatchedPhrases);
  const allMatched = [...new Set(results.flatMap(({ result }) => result.matchedPhrases))];
  const noneMatched = results.every(({ result }) => result.matchedPhrases.length === 0);
  const best = results[0]?.result.matchedPhrases.length ? results[0].pack.id : null;
  const tie = results.length > 1 && results[0].result.matchedPhrases.length > 0 && results[0].result.matchedPhrases.length === results[1].result.matchedPhrases.length;

  const cell = (fn) => results.map(entry => `<td class="${entry.pack.id === item.confirmedPackId ? "col-confirmed" : ""}">${fn(entry)}</td>`).join("");
  const table = `<div class="table-wrap compare-wrap"><table class="compare">
    <caption class="visually-hidden">Comparison of candidate qualification packs</caption>
    <thead><tr><th scope="col">Candidate</th>${results.map(({ pack }) => `<th scope="col" class="${pack.id === item.confirmedPackId ? "col-confirmed" : ""}">${esc(pack.title)}${pack.id === item.confirmedPackId ? `<br>${badge("Confirmed", "green")}` : pack.id === best && !tie ? `<br>${badge("Most phrases matched", "blue")}` : ""}</th>`).join("")}</tr></thead>
    <tbody>
      <tr><th scope="row">Phrase signal</th>${cell(({ result }) => `<strong>${esc(SIGNALS[result.strength].label)}</strong><br><small>${plural(result.matchedPhrases.length, "phrase")} of ${result.matchedPhrases.length + (result.unmatchedPhrases?.length || 0)} matched</small>`)}</tr>
      <tr><th scope="row">Why suggested</th>${cell(({ result }) => result.evidence?.length
        ? `<ul class="why-list">${result.evidence.map(entry => `<li><mark>${esc(entry.keyword)}</mark> <small>in ${esc([...new Set(entry.sources.map(source => FIELD_LABELS[source.field] || source.field))].join(", "))}: “${esc(entry.sources[0].phrase)}”</small></li>`).join("")}</ul>`
        : '<span class="muted">No phrases matched</span>')}</tr>
      <tr><th scope="row">Not matched</th>${cell(({ result }) => result.unmatchedPhrases?.length ? `<span class="tag-list">${result.unmatchedPhrases.map(phrase => `<span class="tag">${esc(phrase)}</span>`).join("")}</span>` : '<span class="muted">—</span>')}</tr>
      <tr><th scope="row">Sector · level</th>${cell(({ pack }) => `${esc(pack.sector)} · ${esc(pack.level)}`)}</tr>
      <tr><th scope="row">Units · criteria</th>${cell(({ pack }) => `${pack.units.length} units · ${allCriteria(pack).length} criteria<details><summary>Preview criteria</summary><ul>${pack.units.map(unit => `<li><strong>${esc(unit.title)}</strong><ul>${unit.criteria.map(c => `<li>${esc(c.description)}</li>`).join("")}</ul></li>`).join("")}</ul></details>`)}</tr>
      <tr><th scope="row">Source</th>${cell(({ pack }) => esc(pack.source))}</tr>
      <tr><th scope="row">Version · effective</th>${cell(({ pack }) => `${esc(pack.version)} · ${esc(pack.effectiveDate)}`)}</tr>
      <tr><th scope="row">Review status</th>${cell(({ pack }) => `${badge(packStatusLabel(pack), pack.reviewStatus === "illustrative" ? "amber" : "red")}${pack.claimedReviewStatus ? `<br><small>File claims: “${esc(pack.claimedReviewStatus)}” (not checked)</small>` : ""}`)}</tr>
      <tr><th scope="row"><span class="visually-hidden">Action</span></th>${cell(({ pack }) => pack.id === item.confirmedPackId
        ? `<a class="button button-secondary button-small" href="${caseHref(item.id, "assess")}">Go to assessment →</a>`
        : `<button type="button" class="button button-primary button-small" data-action="match-confirm" data-pack-id="${esc(pack.id)}">${item.confirmedPackId ? "Correct to this pack" : "Confirm this pack"}</button>`)}</tr>
    </tbody></table></div>`;

  return `
    <section class="step-head"><div><h2>Does a pack match the work described?</h2>
      <p class="lead">Suggestions come from whole-word phrase matching only. The signal is a count of matched phrases — <strong>not a probability</strong> and not an official recommendation. The worker or facilitator confirms or corrects it.</p></div></section>
    ${notice("amber", "Illustrative and unverified packs only", "No verified NSQF/NCVET qualification data is included. Built-in packs are synthetic; imported packs stay unverified. Do not use for certification.")}
    ${noneMatched ? notice("danger", "No phrases matched any pack", "There is no supported candidate. Do not force a match: correct the declaration, or import a suitable pack under Data &amp; offline.") : ""}
    ${tie ? notice("blue", "Candidates are tied", "More than one pack matched the same number of phrases. Compare the matched and unmatched phrases before choosing.") : ""}
    ${stale ? notice("blue", "Packs changed since this case was matched", `<button type="button" class="button button-small button-secondary" data-action="match-rerun">Re-run matching with ${plural(packs.length, "available pack")}</button>`) : ""}
    <div class="match-layout">
      <section aria-label="Candidate comparison">${results.length ? table : notice("danger", "No candidate packs", "No packs are available.")}
        <div class="match-footer">
          ${item.confirmedPackId ? `<p>Confirmed: <strong>${esc(packs.find(pack => pack.id === item.confirmedPackId)?.title || item.confirmedPackId)}</strong>.</p>` : "<p>No pack confirmed yet.</p>"}
          <button type="button" class="button button-quiet" data-action="match-none">None of these fit — record and stop here</button>
        </div>
      </section>
      ${declarationPanel(item, allMatched)}
    </div>`;
}

export const actions = {
  "match-confirm": async (ctx, el) => {
    const item = ctx.currentCase();
    if (!item) return;
    const packId = el.dataset.packId;
    const previous = item.confirmedPackId;
    const rated = Object.keys(item.scores || {}).length;
    if (previous && (rated || item.review)) {
      const ok = await ctx.confirm({
        title: "Change the confirmed pack?",
        body: `<p>Changing the pack clears ${plural(rated, "rating")}${item.review ? " and the recorded assessor review" : ""} for this case, because criteria differ between packs. The change is recorded in the audit history.</p><p>To keep the current work, cancel and use <strong>Duplicate</strong> first.</p>`,
        confirmLabel: "Change pack and clear ratings",
        danger: true
      });
      if (!ok) return;
    }
    const top = item.matches[0];
    const correction = top && top.packId !== packId && top.matchedPhrases.length > 0;
    item.confirmedPackId = packId;
    item.scores = {};
    item.review = null;
    const saved = ctx.changeCase(item, correction || previous ? "match_corrected" : "match_confirmed",
      `${correction ? "Corrected suggestion" : "Confirmed"}: ${packId}. Top suggestion was ${top?.packId || "none"} (${top?.matchedPhrases.join(", ") || "no phrases"}). Previous: ${previous || "none"}.`);
    if (saved !== false) ctx.navigate(caseHref(item.id, "assess"));
  },
  "match-none": ctx => {
    const item = ctx.currentCase();
    if (!item) return;
    item.confirmedPackId = null;
    item.scores = {};
    item.review = null;
    if (ctx.changeCase(item, "match_rejected", "Worker/facilitator recorded that no available pack fits.")) {
      ctx.notify("Recorded that no pack fits. Correct the declaration or import a suitable pack to continue.");
      ctx.render();
    }
  },
  "match-rerun": ctx => {
    const item = ctx.currentCase();
    if (!item) return;
    item.matches = matchPacks(declarationMatchInput(item), ctx.packs());
    if (ctx.changeCase(item, "match_suggested", item.matches.map(match => `${match.packId}: ${match.matchedPhrases.join(", ") || "no matched phrases"}`).join("; "))) {
      ctx.notify("Matching re-run against all available packs.");
      ctx.render();
    }
  }
};
