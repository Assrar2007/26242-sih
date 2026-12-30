// Mobile-first, three-step worker intake. Also used to correct a declaration.
import { createCase } from "../../core/cases.js";
import { EXPERIENCE_OPTIONS, INTAKE_STEPS, TRADE_OPTIONS, buildDeclaration, recordConsent, validateIntakeStep } from "../../core/intake.js";
import { declarationMatchInput, matchPacks } from "../../core/matching.js";
import { caseHref, esc, formatDate } from "../html.js";

export const title = "Worker intake";

function stepDots(current) {
  return `<ol class="intake-dots" aria-label="Intake progress">${INTAKE_STEPS.map((step, index) =>
    `<li class="${index < current ? "done" : index === current ? "current" : ""}" ${index === current ? 'aria-current="step"' : ""}><span aria-hidden="true">${index < current ? "✓" : index + 1}</span>${esc(step.title)}</li>`).join("")}</ol>`;
}

export function render(ctx, item = null) {
  const editing = Boolean(item);
  const values = editing
    ? { trade: item.trade, ...item.declaration, consentDeclaration: true, consentEvidence: item.consent?.evidence }
    : ctx.ui.intakeDraft;
  const step = editing ? 0 : 0;
  const head = editing
    ? `<section class="step-head"><div><h2>Worker declaration</h2><p class="lead">Recorded ${esc(formatDate(item.consent?.recordedAt))} · consent ${esc(item.consent?.version || "")}. Correcting the declaration re-runs pack matching and clears the confirmed match, ratings and review (all kept in the audit history).</p></div></section>`
    : `<section class="page-head narrow"><div><p class="eyebrow">New assessment · Step 1 of 4</p><h1>Worker intake</h1><p class="lead">Record experience in the worker's own words. Formal documents are optional and are not proof of skill. No name or account is needed.</p></div></section>`;
  return `
    ${head}
    <form class="intake ${editing ? "intake-edit" : ""}" data-submit="intake-submit" novalidate data-step="${step}" ${editing ? `data-case-id="${esc(item.id)}"` : ""}>
      ${stepDots(step)}
      <div class="intake-errors" role="alert" aria-live="assertive"></div>

      <fieldset class="intake-step" data-step-index="0">
        <legend>Trade &amp; experience</legend>
        <fieldset class="choice-group"><legend>Trade area <b aria-hidden="true">*</b><span class="visually-hidden">(required)</span></legend>
          ${TRADE_OPTIONS.map(option => `<label class="choice-card"><input type="radio" name="trade" value="${esc(option.value)}" ${values.trade === option.value ? "checked" : ""} required><span>${esc(option.label)}</span></label>`).join("")}
          <p class="hint">Only two illustrative demo packs exist (masonry and kitchen work).</p>
        </fieldset>
        <label class="field"><span>Years of experience</span>
          <select name="experience"><option value="">Prefer not to say</option>${EXPERIENCE_OPTIONS.map(option => `<option ${values.experience === option ? "selected" : ""}>${esc(option)}</option>`).join("")}</select>
          <small>Experience length never determines a rating.</small></label>
      </fieldset>

      <fieldset class="intake-step" data-step-index="1" ${editing ? "" : "hidden"}>
        <legend>Work described</legend>
        <label class="field"><span>What work have you done? <b aria-hidden="true">*</b></span>
          <textarea name="tasks" rows="5" required maxlength="2000" placeholder="One task per line, for example:&#10;Lay bricks for boundary walls&#10;Mix mortar&#10;Keep the work area tidy">${esc(values.tasks || "")}</textarea>
          <small>Use one line per task. Each line is matched separately so you can see which words led to a suggestion. Audio is not recorded.</small></label>
        <label class="field"><span>Tools or materials used</span>
          <textarea name="tools" rows="2" maxlength="1000" placeholder="trowel, bricks, mortar">${esc(values.tools || "")}</textarea></label>
      </fieldset>

      <fieldset class="intake-step" data-step-index="2" ${editing ? "" : "hidden"}>
        <legend>Evidence &amp; consent</legend>
        <label class="field"><span>Evidence or demonstration available (optional)</span>
          <textarea name="evidence" rows="3" maxlength="2000" placeholder="Notes about a practical demonstration or work sample">${esc(values.evidence || "")}</textarea>
          <small>Text notes only. No image, audio or video is captured or stored.</small></label>
        <div class="consent">
          <h3>Consent and data use</h3>
          <ul>
            <li>Saved only in this browser so the assessment can continue offline.</li>
            <li>Not encrypted and not sent to any server.</li>
            <li>Can be exported or deleted at any time from the case list.</li>
          </ul>
          <label class="check"><input type="checkbox" name="consentDeclaration" ${values.consentDeclaration ? "checked" : ""} required><span>I explained this demo and the worker agrees to save their declaration. <b aria-hidden="true">*</b></span></label>
          <label class="check"><input type="checkbox" name="consentEvidence" ${values.consentEvidence ? "checked" : ""}><span>The worker separately agrees to include the optional evidence notes. (Without this, evidence notes are discarded.)</span></label>
        </div>
      </fieldset>

      <div class="intake-nav">
        ${editing
          ? `<a class="button button-quiet" href="${caseHref(item.id, "match")}">Cancel</a><button class="button button-primary" type="submit">Save corrected declaration</button>`
          : `<button class="button button-quiet" type="button" data-action="intake-back" hidden>← Back</button>
             <a class="button button-quiet" href="#/cases" data-cancel>Cancel</a>
             <button class="button button-primary" type="button" data-action="intake-next">Next →</button>
             <button class="button button-primary" type="submit" hidden>Save and see pack matches →</button>`}
      </div>
    </form>`;
}

function formValues(form) {
  const data = new FormData(form);
  return {
    trade: data.get("trade") || "",
    experience: data.get("experience") || "",
    tasks: data.get("tasks") || "",
    tools: data.get("tools") || "",
    evidence: data.get("evidence") || "",
    consentDeclaration: data.get("consentDeclaration") === "on",
    consentEvidence: data.get("consentEvidence") === "on"
  };
}

function showErrors(form, errors) {
  const region = form.querySelector(".intake-errors");
  region.innerHTML = errors.length ? `<div class="notice notice-danger"><div><strong>Please check this step</strong><ul>${errors.map(error => `<li>${esc(error)}</li>`).join("")}</ul></div></div>` : "";
}

function goTo(form, index) {
  form.dataset.step = String(index);
  form.querySelectorAll(".intake-step").forEach(fieldset => { fieldset.hidden = Number(fieldset.dataset.stepIndex) !== index; });
  form.querySelector(".intake-dots").outerHTML = stepDots(index);
  form.querySelector("[data-action=intake-back]").hidden = index === 0;
  form.querySelector("[data-cancel]").hidden = index !== 0;
  form.querySelector("[data-action=intake-next]").hidden = index === INTAKE_STEPS.length - 1;
  form.querySelector("button[type=submit]").hidden = index !== INTAKE_STEPS.length - 1;
  const first = form.querySelector(`.intake-step[data-step-index="${index}"] input, .intake-step[data-step-index="${index}"] textarea`);
  first?.focus();
}

export const actions = {
  "intake-next": (ctx, el) => {
    const form = el.closest("form");
    const index = Number(form.dataset.step);
    const values = formValues(form);
    const errors = validateIntakeStep(INTAKE_STEPS[index].id, values);
    showErrors(form, errors);
    if (errors.length) return;
    ctx.ui.intakeDraft = values;
    goTo(form, index + 1);
  },
  "intake-back": (ctx, el) => {
    const form = el.closest("form");
    showErrors(form, []);
    ctx.ui.intakeDraft = formValues(form);
    goTo(form, Math.max(0, Number(form.dataset.step) - 1));
  },
  "intake-submit": (ctx, form) => {
    const values = formValues(form);
    const errors = INTAKE_STEPS.flatMap(step => validateIntakeStep(step.id, values));
    showErrors(form, errors);
    if (errors.length) return;
    const caseId = form.dataset.caseId;
    if (caseId) {
      const item = ctx.state.cases.find(record => record.id === caseId);
      if (!item || item.syncState === "conflict") {
        ctx.notify("Resolve the pending sync conflict before changing this case.", "error");
        return;
      }
      const previous = { pack: item.confirmedPackId, ratings: Object.keys(item.scores || {}).length, review: item.review?.outcome || "none" };
      item.trade = values.trade;
      item.declaration = buildDeclaration(values);
      item.consent = recordConsent(values);
      item.matches = matchPacks(declarationMatchInput(item), ctx.packs());
      item.confirmedPackId = null;
      item.scores = {};
      item.review = null;
      ctx.changeCase(item, "declaration_corrected", `Declaration corrected. Cleared: pack ${previous.pack || "none"}, ${previous.ratings} ratings, review ${previous.review}.`);
      ctx.notify("Declaration updated. Review the new pack suggestions.");
      ctx.navigate(caseHref(item.id, "match"));
      return;
    }
    const item = createCase({ values, packs: ctx.packs(), id: ctx.newCaseId() });
    ctx.state.cases.push(item);
    ctx.audit(item, "declaration_saved", "Consent recorded; worker declaration saved locally.");
    ctx.audit(item, "match_suggested", item.matches.map(match => `${match.packId}: ${match.matchedPhrases.join(", ") || "no matched phrases"}`).join("; "));
    ctx.ui.intakeDraft = {};
    if (ctx.commit()) ctx.notify(`${item.id} saved on this device.`);
    ctx.navigate(caseHref(item.id, "match"));
  }
};
