import { agreementSample, consistencyScenarios, qualificationPacks, ratingScale } from "./data.js";
import {
  STORAGE_KEY,
  createCaseId,
  createRubricScore,
  deleteLocalCase,
  editLocalReplicaForDemo,
  matchPacks,
  recordConsent,
  resolveLocalReplicaConflict,
  summarizeScores,
  syncToLocalReplica,
  weightedCohenKappa
} from "./domain.js";

const app = document.querySelector("#app");
const toastRegion = document.querySelector("#toast-region");
const pageLabel = document.querySelector("#page-label");
const routeLabels = {
  dashboard: "Overview",
  intake: "Worker intake",
  mapping: "Pack matching",
  assessment: "Practical assessment",
  review: "Assessor review",
  sync: "Offline & sync",
  quality: "Scoring quality"
};

let state;
let activeRoute = "dashboard";
let selectedCaseId = null;

function emptyState() {
  return { cases: [], activeCaseId: null, audit: [], demoReplica: {}, consistencyRound: null };
}

function loadState() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return emptyState();
  try {
    const parsed = JSON.parse(stored);
    if (!parsed || !Array.isArray(parsed.cases) || !Array.isArray(parsed.audit)) {
      throw new Error("Saved assessment data has an unsupported format.");
    }
    return { ...emptyState(), ...parsed };
  } catch (error) {
    throw new Error(`Could not read saved assessment data: ${error.message}`);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function currentCase() {
  return state.cases.find(item => item.id === (selectedCaseId || state.activeCaseId)) || null;
}

function setCurrentCase(caseId) {
  selectedCaseId = caseId;
  state.activeCaseId = caseId;
  saveState();
}

function notify(message, kind = "success") {
  const toast = document.createElement("div");
  toast.className = `toast toast-${kind}`;
  toast.textContent = message;
  toastRegion.append(toast);
  window.setTimeout(() => toast.remove(), 4200);
}

function formatDate(value) {
  if (!value) return "Not recorded";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function statusLabel(item) {
  if (item.syncState === "conflict") return "Sync conflict";
  if (item.review?.outcome === "request_more_evidence") return "More evidence requested";
  if (item.review?.outcome === "recommend_review") return "Recommendation recorded";
  if (item.confirmedPackId && Object.keys(item.scores || {}).length) return "Assessment in progress";
  if (item.confirmedPackId) return "Match confirmed";
  if (item.declaration) return "Match to review";
  return "Draft";
}

function badge(text, tone = "neutral") {
  return `<span class="badge badge-${tone}">${escapeHtml(text)}</span>`;
}

function audit(caseItem, action, detail) {
  state.audit.push({
    id: crypto.randomUUID(),
    caseId: caseItem.id,
    action,
    detail,
    createdAt: new Date().toISOString()
  });
}

function updateCase(caseItem, action, detail) {
  if (caseItem.syncState === "conflict") {
    notify("Resolve the pending sync conflict before changing this case.", "error");
    return false;
  }
  caseItem.revision = (caseItem.revision || 0) + 1;
  caseItem.updatedAt = new Date().toISOString();
  caseItem.syncState = "pending";
  audit(caseItem, action, detail);
  saveState();
  return true;
}

function packFor(caseItem) {
  return qualificationPacks.find(pack => pack.id === caseItem?.confirmedPackId) || null;
}

function allCriteria(pack) {
  return pack ? pack.units.flatMap(unit => unit.criteria) : [];
}

function renderDashboard() {
  const cases = [...state.cases].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const active = cases.length ? cases[0] : null;
  const countPending = cases.filter(item => item.syncState === "pending" || item.syncState === "conflict").length;
  app.innerHTML = `
    <section class="page-heading">
      <div><div class="eyebrow">FIELD WORKSPACE <span>·</span> SIH PROBLEM 26242</div>
        <h1>Recognition starts with <em>what you can do.</em></h1>
        <p class="lead">A guided, assessor-led way to document work skills and review them against a clear practical rubric.</p>
      </div>
      <button class="button button-primary" data-action="new-case"><span aria-hidden="true">＋</span> Start an assessment</button>
    </section>
    <section class="notice notice-warm" aria-label="Prototype data notice">
      <span class="notice-icon" aria-hidden="true">!</span>
      <div><strong>Demo data, not official standards</strong><p>Qualification packs and criteria here are synthetic examples for demonstration. They are not verified NSQF or NCVET data.</p></div>
      <a href="#mapping" class="text-link">How matching works <span aria-hidden="true">→</span></a>
    </section>
    <section class="metric-grid" aria-label="Workspace summary">
      <article class="metric-card"><div class="metric-icon metric-icon-green">▤</div><span class="metric-label">Assessment cases</span><strong>${cases.length}</strong><small>Saved on this device</small></article>
      <article class="metric-card"><div class="metric-icon metric-icon-amber">◷</div><span class="metric-label">Awaiting sync</span><strong>${countPending}</strong><small>${countPending ? "Changes stay in this browser" : "No queued changes"}</small></article>
      <article class="metric-card"><div class="metric-icon metric-icon-blue">✓</div><span class="metric-label">Assessor decisions</span><strong>${cases.filter(item => item.review).length}</strong><small>Human review recorded</small></article>
    </section>
    <section class="content-grid dashboard-grid">
      <article class="panel case-panel">
        <div class="panel-heading"><div><div class="eyebrow">YOUR WORK</div><h2>Assessment cases</h2></div><button class="button button-quiet button-small" data-action="new-case">＋ New case</button></div>
        ${cases.length ? `<div class="case-list">${cases.map(item => `
          <button class="case-row" data-action="open-case" data-case-id="${escapeHtml(item.id)}">
            <span class="case-avatar">${escapeHtml(item.id.slice(-2))}</span>
            <span class="case-info"><strong>${escapeHtml(item.id)}</strong><small>${escapeHtml(item.trade || "Trade not selected")} · Updated ${escapeHtml(formatDate(item.updatedAt))}</small></span>
            <span class="case-row-end">${badge(statusLabel(item), item.syncState === "conflict" ? "red" : item.review ? "green" : "amber")}<span class="row-arrow" aria-hidden="true">→</span></span>
          </button>`).join("")}</div>` : `
          <div class="empty-state"><div class="empty-illustration" aria-hidden="true">✳</div><h3>No assessment started yet</h3><p>Create a case to capture a worker's experience and begin an assessor-led review.</p><button class="button button-primary" data-action="new-case">Start first assessment</button><button class="button button-quiet" data-action="demo-case">Try synthetic walkthrough</button></div>`}
      </article>
      <aside class="panel next-panel">
        <div class="eyebrow">GETTING STARTED</div><h2>A fair assessment, step by step.</h2>
        <ol class="step-list">
          <li><span>1</span><div><strong>Listen to experience</strong><p>Record tasks and tools in the worker's own words.</p></div></li>
          <li><span>2</span><div><strong>Review a suggested match</strong><p>See which phrases informed a synthetic pack suggestion.</p></div></li>
          <li><span>3</span><div><strong>Assess practical work</strong><p>Score observable criteria and link notes as evidence.</p></div></li>
          <li><span>4</span><div><strong>Record assessor review</strong><p>A human assessor decides the next step.</p></div></li>
        </ol>
        <div class="small-callout"><span aria-hidden="true">⌁</span> Missing documents are not evidence of missing skills.</div>
      </aside>
    </section>
    ${active ? `<section class="panel continue-panel"><div class="continue-icon">↗</div><div><div class="eyebrow">PICK UP WHERE YOU LEFT OFF</div><strong>${escapeHtml(active.id)} <span>· ${escapeHtml(active.trade || "Choose a trade")}</span></strong></div><button class="button button-secondary" data-action="open-case" data-case-id="${escapeHtml(active.id)}">Continue case <span aria-hidden="true">→</span></button></section>` : ""}
    ${renderConflictBanner()}
  `;
}

function renderConflictBanner() {
  const conflicted = state.cases.find(item => item.syncState === "conflict");
  if (!conflicted) return "";
  return `<section class="notice notice-danger"><span class="notice-icon">!</span><div><strong>Changes need your review</strong><p>${escapeHtml(conflicted.id)} has a local and simulated remote version. Nothing was overwritten.</p></div><button class="button button-danger button-small" data-action="resolve-conflict" data-case-id="${escapeHtml(conflicted.id)}">Review conflict</button></section>`;
}

function renderIntake() {
  app.innerHTML = `
    <section class="page-heading compact-heading"><div><div class="eyebrow">NEW ASSESSMENT <span>·</span> STEP 1 OF 4</div><h1>Start with the worker's story.</h1><p class="lead">Use the words the worker chooses. Formal documents are optional and are not proof of skill.</p></div></section>
    <div class="flow-progress" aria-label="Assessment progress"><span class="progress-step active"><i>1</i>Declaration</span><span></span><span class="progress-step"><i>2</i>Match</span><span></span><span class="progress-step"><i>3</i>Practical task</span><span></span><span class="progress-step"><i>4</i>Review</span></div>
    <form id="intake-form" class="panel form-panel">
      <div class="panel-heading"><div><div class="eyebrow">WORKER / FACILITATOR</div><h2>Experience and tasks</h2></div><span class="required-note">* Required</span></div>
      <p class="form-intro">No account or full name is needed for this demonstration. A case reference is created automatically.</p>
      <div class="form-grid">
        <label class="field"><span>Trade area <b>*</b></span><select name="trade" required><option value="">Choose a trade area</option><option value="Masonry">Masonry / construction</option><option value="Kitchen work">Kitchen / food preparation</option><option value="Other">Another trade (no suitable demo pack)</option></select><small>We only have illustrative examples for masonry and kitchen work.</small></label>
        <label class="field"><span>Years of experience</span><select name="experience"><option value="">Prefer not to say</option><option>Less than 1 year</option><option>1–3 years</option><option>4–7 years</option><option>8+ years</option></select><small>Experience length does not determine a score.</small></label>
        <label class="field field-full"><span>What work have you done? <b>*</b></span><textarea name="tasks" rows="4" required placeholder="For example: I have helped lay bricks, mix mortar, and keep the work area tidy."></textarea><small>Write or record a facilitator's notes in the worker's chosen words. Audio is not captured by this prototype.</small></label>
        <label class="field"><span>Tools or materials used</span><textarea name="tools" rows="3" placeholder="For example: trowel, bricks, mortar"></textarea></label>
        <label class="field"><span>Evidence or demonstration available</span><textarea name="evidence" rows="3" placeholder="Optional notes about a practical demonstration or work sample"></textarea><small>No image, audio, or video is uploaded or stored.</small></label>
      </div>
      <div class="consent-box"><span class="consent-icon" aria-hidden="true">⌑</span><div><strong>Consent and data use</strong><p>This declaration will be saved in this browser so the assessment can continue offline. It is not encrypted or sent to a server. You can delete the case at any time.</p>
        <label class="check-row"><input type="checkbox" name="consentDeclaration" required><span>I have explained this demo and the worker agrees to save their declaration. <b>*</b></span></label>
        <label class="check-row"><input type="checkbox" name="consentEvidence"><span>The worker agrees to include the optional evidence notes above.</span></label></div></div>
      <div class="form-actions"><a href="#dashboard" class="button button-quiet">Cancel</a><button class="button button-primary" type="submit">Save and see suggested matches <span aria-hidden="true">→</span></button></div>
    </form>
  `;
  document.querySelector("#intake-form").addEventListener("submit", submitIntake);
}

function submitIntake(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const values = Object.fromEntries(new FormData(form));
  let consent;
  try {
    consent = recordConsent(values);
  } catch (error) {
    notify(error.message, "error");
    return;
  }
  const now = new Date().toISOString();
  const caseItem = {
    id: createCaseId(),
    trade: values.trade,
    status: "declaration",
    consent,
    declaration: {
      experience: values.experience || "",
      tasks: values.tasks.trim(),
      tools: values.tools.trim(),
      evidence: values.consentEvidence ? values.evidence.trim() : ""
    },
    matches: [],
    confirmedPackId: null,
    scores: {},
    review: null,
    revision: 1,
    baseRemoteRevision: null,
    syncState: "pending",
    createdAt: now,
    updatedAt: now,
    demo: false
  };
  const matchText = `${caseItem.trade} ${caseItem.declaration.tasks} ${caseItem.declaration.tools}`;
  caseItem.matches = matchPacks(matchText, qualificationPacks);
  state.cases.push(caseItem);
  state.activeCaseId = caseItem.id;
  audit(caseItem, "declaration_saved", "Consent recorded; worker declaration saved locally.");
  audit(caseItem, "match_suggested", caseItem.matches.map(match => `${match.packId}: ${match.matchedPhrases.join(", ") || "no matched phrases"}`).join("; "));
  saveState();
  notify("Declaration saved on this device.");
  navigate("mapping");
}

function renderMapping() {
  const item = currentCase();
  if (!item) return renderNoCase("Choose an assessment case to review its suggested matches.");
  const ordered = item.matches.map(result => ({
    result,
    pack: qualificationPacks.find(candidate => candidate.id === result.packId)
  })).filter(entry => entry.pack);
  const chosen = item.confirmedPackId;
  app.innerHTML = `
    <section class="page-heading compact-heading"><div><div class="eyebrow">${escapeHtml(item.id)} <span>·</span> STEP 2 OF 4</div><h1>Does this match the work?</h1><p class="lead">Suggestions come from phrase matching only. They are not probabilities or official qualification recommendations.</p></div>${badge(statusLabel(item), item.syncState === "conflict" ? "red" : "amber")}</section>
    <div class="flow-progress"><span class="progress-step complete"><i>✓</i>Declaration</span><span></span><span class="progress-step active"><i>2</i>Match</span><span></span><span class="progress-step"><i>3</i>Practical task</span><span></span><span class="progress-step"><i>4</i>Review</span></div>
    <section class="notice notice-blue"><span class="notice-icon">i</span><div><strong>Illustrative synthetic packs only</strong><p>There is no verified public qualification-pack source in this prototype. Do not use these examples for certification.</p></div></section>
    ${ordered.every(({ result }) => result.matchedPhrases.length === 0) ? `<div class="notice notice-warm"><span class="notice-icon">!</span><div><strong>No phrases matched these demo packs</strong><p>There is no strong candidate. Do not force a match; correct the declaration or use a verified pack in a real system.</p></div></div>` : ""}
    <div class="match-layout"><div class="match-list">
      ${ordered.map(({ result, pack }, index) => `
        <article class="panel match-card ${chosen === pack.id ? "selected" : ""}">
          <div class="match-card-top"><div class="pack-monogram">${pack.sector === "Construction" ? "C" : "H"}</div><div class="pack-title"><div class="eyebrow">${escapeHtml(pack.sector)} <span>·</span> ${escapeHtml(pack.nsqfLevel)}</div><h2>${escapeHtml(pack.title)}</h2></div>${badge(index === 0 && result.strength !== "low" ? "Best phrase match" : "Alternative", index === 0 && result.strength !== "low" ? "green" : "neutral")}</div>
          <p class="pack-description">${escapeHtml(pack.description)}</p>
          <dl class="provenance"><div><dt>Source</dt><dd>${escapeHtml(pack.source)}</dd></div><div><dt>Version</dt><dd>${escapeHtml(pack.version)}</dd></div></dl>
          <div class="match-reason"><strong>Why it appeared</strong><p>${result.matchedPhrases.length ? `Your declaration included: ${result.matchedPhrases.map(term => `<mark>${escapeHtml(term)}</mark>`).join(" ")}` : "No exact phrases matched. This is a low-confidence, broad alternative."}</p><small>Phrase signal: ${escapeHtml(result.strength)} · Not an AI confidence score</small></div>
          <details class="criteria-preview"><summary>View ${pack.units.reduce((sum, unit) => sum + unit.criteria.length, 0)} illustrative criteria</summary><ul>${pack.units.flatMap(unit => unit.criteria.map(criterion => `<li><strong>${escapeHtml(unit.title)}:</strong> ${escapeHtml(criterion.description)}</li>`)).join("")}</ul></details>
          <button class="button ${chosen === pack.id ? "button-confirmed" : "button-secondary"} match-select" data-action="confirm-match" data-pack-id="${escapeHtml(pack.id)}">${chosen === pack.id ? "✓ Confirmed for this case" : "Confirm this match"}${chosen === pack.id ? "" : " →"}</button>
        </article>`).join("")}
    </div><aside class="panel declaration-summary"><div class="eyebrow">WORKER'S DECLARATION</div><h2>What was shared</h2><div class="summary-row"><span>Trade area</span><strong>${escapeHtml(item.trade)}</strong></div><div class="summary-block"><span>Tasks described</span><p>${escapeHtml(item.declaration.tasks)}</p></div><div class="summary-block"><span>Tools mentioned</span><p>${escapeHtml(item.declaration.tools || "None listed")}</p></div><div class="summary-block"><span>Optional evidence notes</span><p>${escapeHtml(item.declaration.evidence || "Not provided")}</p></div><button class="button button-quiet button-full" data-action="edit-declaration">Edit declaration</button><button class="button button-danger button-full" data-action="delete-case" data-case-id="${escapeHtml(item.id)}">Delete this case</button><p class="fine-print">The original suggestion is preserved in the case audit history when a match is confirmed or corrected.</p></aside></div>
  `;
}

function renderAssessment() {
  const item = currentCase();
  if (!item) return renderNoCase("Create a worker declaration before starting a practical assessment.");
  const pack = packFor(item);
  if (!pack) return renderNoCase("Confirm a qualification-pack match before scoring practical criteria.", "mapping", "Review suggested matches");
  const criteria = allCriteria(pack);
  const summary = summarizeScores(criteria, item.scores);
  app.innerHTML = `
    <section class="page-heading compact-heading"><div><div class="eyebrow">${escapeHtml(item.id)} <span>·</span> STEP 3 OF 4</div><h1>Observe the work, together.</h1><p class="lead">Score what is demonstrated against observable indicators. A missing response is not a failing score.</p></div>${badge("Assessor-led", "blue")}</section>
    <div class="flow-progress"><span class="progress-step complete"><i>✓</i>Declaration</span><span></span><span class="progress-step complete"><i>✓</i>Match</span><span></span><span class="progress-step active"><i>3</i>Practical task</span><span></span><span class="progress-step"><i>4</i>Review</span></div>
    <section class="assessment-banner"><div><span class="eyebrow">CONFIRMED ILLUSTRATIVE PACK</span><h2>${escapeHtml(pack.title)}</h2><p>${escapeHtml(pack.nsqfLevel)} · ${escapeHtml(pack.version)}</p></div><button class="button button-light button-small" data-route="mapping">Change match</button></section>
    <section class="assessment-summary panel"><div><div class="eyebrow">SCORING PROGRESS</div><strong>${summary.rated} <span>of ${summary.applicable} applicable criteria reviewed</span></strong></div><div class="progress-track"><span style="width:${summary.completion}%"></span></div><div class="summary-stat"><b>${summary.demonstrated}</b><span>demonstrated at level 2+</span></div></section>
    <form id="assessment-form"><div class="unit-list">${pack.units.map((unit, unitIndex) => `
      <section class="panel unit-card"><div class="unit-heading"><span class="unit-number">0${unitIndex + 1}</span><div><div class="eyebrow">PRACTICAL TASK</div><h2>${escapeHtml(unit.title)}</h2></div><span class="unit-count">${unit.criteria.length} criteria</span></div>
      ${unit.criteria.map((criterion, index) => {
        const score = item.scores[criterion.id] || {};
        return `<article class="criterion-card"><div class="criterion-title"><span class="criterion-number">${String(index + 1).padStart(2, "0")}</span><div><h3>${escapeHtml(criterion.description)}</h3><ul class="indicator-list">${criterion.indicators.map(indicator => `<li>${escapeHtml(indicator)}</li>`).join("")}</ul></div></div>
          <div class="criterion-fields"><label class="field"><span>Rating</span><select name="rating-${escapeHtml(criterion.id)}"><option value="">Choose rating</option>${ratingScale.map(option => `<option value="${option.value}" ${score.rating === option.value ? "selected" : ""}>${escapeHtml(option.label)}</option>`).join("")}</select></label><label class="field"><span>Evidence note <small>· optional</small></span><textarea name="note-${escapeHtml(criterion.id)}" rows="2" placeholder="What did you observe?">${escapeHtml(score.note || "")}</textarea></label></div>
          ${score.assessor ? `<p class="score-meta">Last saved by ${escapeHtml(score.assessor)} · ${escapeHtml(formatDate(score.timestamp))}</p>` : ""}
        </article>`;
      }).join("")}</section>`).join("")}</div>
      <div class="sticky-actions"><span>Saved locally on this device when you save.</span><button type="submit" class="button button-primary">Save assessment notes <span aria-hidden="true">→</span></button></div>
    </form>
  `;
  document.querySelector("#assessment-form").addEventListener("submit", saveAssessment);
}

function saveAssessment(event) {
  event.preventDefault();
  const item = currentCase();
  if (item.syncState === "conflict") {
    notify("Resolve the pending sync conflict before changing this case.", "error");
    navigate("sync", item.id);
    return;
  }
  const pack = packFor(item);
  const form = event.currentTarget;
  const formData = new FormData(form);
  const timestamp = new Date().toISOString();
  for (const criterion of allCriteria(pack)) {
    const rating = formData.get(`rating-${criterion.id}`);
    if (!rating) {
      delete item.scores[criterion.id];
      continue;
    }
    item.scores[criterion.id] = createRubricScore(
      criterion.id,
      rating,
      String(formData.get(`note-${criterion.id}`) || ""),
      item.assessorName || "Demo assessor",
      timestamp
    );
  }
  updateCase(item, "rubric_saved", "Assessor saved criterion ratings and evidence notes.");
  notify("Assessment saved on this device.");
  renderAssessment();
}

function renderReview() {
  const item = currentCase();
  if (!item) return renderNoCase("Create a case and confirm a pack before reviewing an assessment.");
  const pack = packFor(item);
  if (!pack) return renderNoCase("A pack must be confirmed before assessor review.", "mapping", "Review suggested matches");
  const criteria = allCriteria(pack);
  const summary = summarizeScores(criteria, item.scores);
  const saved = Object.values(item.scores);
  app.innerHTML = `
    <section class="page-heading compact-heading"><div><div class="eyebrow">${escapeHtml(item.id)} <span>·</span> STEP 4 OF 4</div><h1>Review the evidence and next step.</h1><p class="lead">This summary supports professional judgement. It does not award, deny, or determine a qualification.</p></div>${badge("Human sign-off required", "purple")}</section>
    <div class="flow-progress"><span class="progress-step complete"><i>✓</i>Declaration</span><span></span><span class="progress-step complete"><i>✓</i>Match</span><span></span><span class="progress-step complete"><i>✓</i>Practical task</span><span></span><span class="progress-step active"><i>4</i>Review</span></div>
    <div class="review-grid"><div class="review-main">
      <section class="panel review-summary"><div class="panel-heading"><div><div class="eyebrow">ASSESSMENT SUMMARY</div><h2>${escapeHtml(pack.title)}</h2></div>${badge("Illustrative criteria", "amber")}</div>
        <div class="review-metrics"><div><strong>${summary.rated}<span>/${summary.applicable}</span></strong><small>criteria reviewed</small></div><div><strong>${summary.demonstrated}</strong><small>demonstrated at 2+</small></div><div><strong>${summary.below}</strong><small>below level 2</small></div><div><strong>${summary.notObserved + summary.notApplicable + summary.unscored}</strong><small>not observed / N/A / unrated</small></div></div>
        <div class="review-callout"><span aria-hidden="true">i</span><p>Ratings are descriptive evidence only. Not observed, not applicable, or missing ratings do not automatically indicate a lack of skill.</p></div>
        ${pack.units.map(unit => `<div class="review-unit"><h3>${escapeHtml(unit.title)}</h3>${unit.criteria.map(criterion => {
          const score = item.scores[criterion.id];
          const rating = ratingScale.find(entry => entry.value === score?.rating);
          return `<div class="review-criterion"><span class="review-criterion-status ${score?.rating === "not_observed" || !score ? "status-muted" : ""}">${score?.rating ? escapeHtml(rating?.label || score.rating) : "Not rated"}</span><div><strong>${escapeHtml(criterion.description)}</strong><p>${escapeHtml(score?.note || "No evidence note linked.")}</p>${score?.assessor ? `<small>${escapeHtml(score.assessor)} · ${escapeHtml(formatDate(score.timestamp))}${score.evidenceRef ? " · Evidence linked to criterion" : ""}</small>` : ""}</div></div>`;
        }).join("")}</div>`).join("")}
      </section>
      <section class="panel signoff-panel"><div class="eyebrow">ASSESSOR REVIEW · DEMO IDENTITY</div><h2>Record the next step</h2>${item.review ? `      <div class="existing-review">${badge(item.review.outcome === "recommend_review" ? "Recommendation recorded" : "More evidence requested", item.review.outcome === "recommend_review" ? "green" : "amber")}<p>${escapeHtml(item.review.notes)}</p><small>Signed by ${escapeHtml(item.review.assessor)} · ${escapeHtml(formatDate(item.review.timestamp))}${item.review.attested ? " · Assessor attestation recorded" : ""}</small></div>` : ""}
        <p class="fine-print">This prototype cannot verify assessor authorization.</p>
        <form id="review-form" class="signoff-form"><label class="field"><span>Assessor name <b>*</b></span><input name="assessor" required placeholder="Name of reviewing assessor" value="${escapeHtml(item.assessorName || "")}"></label><label class="field"><span>Review notes <b>*</b></span><textarea name="notes" required rows="3" placeholder="Summarize strengths, gaps, and uncertainty">${escapeHtml(item.review?.notes || "")}</textarea></label><fieldset class="outcome-field"><legend>Human-reviewed next step <b>*</b></legend><label class="radio-card"><input type="radio" name="outcome" value="recommend_review" ${item.review?.outcome === "recommend_review" ? "checked" : ""} required><span><strong>Recommend further qualification review</strong><small>This is an assessor recommendation, not a certification.</small></span></label><label class="radio-card"><input type="radio" name="outcome" value="request_more_evidence" ${item.review?.outcome === "request_more_evidence" ? "checked" : ""}><span><strong>Request more evidence</strong><small>Explain what demonstration or evidence is needed.</small></span></label></fieldset>
        <label class="check-row signoff-check"><input type="checkbox" name="attestation" required><span>I reviewed the criteria, evidence, and uncertainty. My decision is my own; no automated score determines certification. <b>*</b></span></label><button class="button button-primary" type="submit">${item.review ? "Update assessor review" : "Save assessor review"} <span aria-hidden="true">→</span></button></form>
      </section>
    </div><aside class="panel review-aside"><div class="eyebrow">CASE RECORD</div><h2>${escapeHtml(item.id)}</h2><div class="summary-row"><span>Trade</span><strong>${escapeHtml(item.trade)}</strong></div><div class="summary-row"><span>Pack source</span><strong>Synthetic demo fixture</strong></div><div class="summary-row"><span>Consent recorded</span><strong>${escapeHtml(formatDate(item.consent.recordedAt))}</strong></div><div class="summary-row"><span>Evidence notes</span><strong>${saved.filter(score => score.evidenceRef).length} criterion links</strong></div><div class="summary-row"><span>Local save</span><strong>${escapeHtml(formatDate(item.updatedAt))}</strong></div><details class="audit-details"><summary>Case activity and corrections</summary><ol>${state.audit.filter(entry => entry.caseId === item.id).slice(-10).reverse().map(entry => `<li><strong>${escapeHtml(entry.action.replaceAll("_", " "))}</strong><p>${escapeHtml(entry.detail)}</p><small>${escapeHtml(formatDate(entry.createdAt))}</small></li>`).join("")}</ol></details><hr><button class="button button-danger button-full" data-action="delete-case" data-case-id="${escapeHtml(item.id)}">Delete this case and its notes</button><p class="fine-print">Deleting removes this case from this browser. This demo does not transmit or retain a server copy.</p></aside></div>
    ${renderConflictBanner()}
  `;
  document.querySelector("#review-form").addEventListener("submit", saveReview);
}

function saveReview(event) {
  event.preventDefault();
  const item = currentCase();
  if (item.syncState === "conflict") {
    notify("Resolve the pending sync conflict before changing this case.", "error");
    navigate("sync", item.id);
    return;
  }
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const values = Object.fromEntries(new FormData(form));
  item.assessorName = values.assessor.trim();
  item.review = {
    outcome: values.outcome,
    notes: values.notes.trim(),
    assessor: item.assessorName,
    timestamp: new Date().toISOString(),
    attested: values.attestation === "on"
  };
  updateCase(item, "assessor_review_saved", `${item.review.outcome}: ${item.review.notes}`);
  notify("Assessor review saved. No certification decision was made.");
  renderReview();
}

function renderQuality() {
  const result = weightedCohenKappa(agreementSample);
  const display = result.value === null ? "N/A" : result.value.toFixed(2);
  app.innerHTML = `
    <section class="page-heading compact-heading"><div><div class="eyebrow">ASSESSOR CONSISTENCY</div><h1>Measure agreement, not claims.</h1><p class="lead">A small synthetic example shows how a weighted agreement statistic can be reported transparently.</p></div>${badge("Synthetic sample", "amber")}</section>
    <section class="agreement-hero"><div><div class="eyebrow">WEIGHTED COHEN'S KAPPA</div><strong>${display}</strong><p>Quadratic weights · ${result.sampleSize} paired criterion ratings · two synthetic assessors</p></div><div class="agreement-mark" aria-hidden="true">κ</div></section>
    ${renderConsistencyRound()}
    <div class="quality-grid"><section class="panel quality-panel"><div class="panel-heading"><div><div class="eyebrow">PAIRED SAMPLE</div><h2>Illustrative ratings</h2></div><span class="unit-count">Scale 0–3</span></div><div class="table-wrap"><table><thead><tr><th>Sample</th><th>Assessor A</th><th>Assessor B</th><th>Difference</th></tr></thead><tbody>${agreementSample.map(pair => `<tr><td>${escapeHtml(pair.criterion)}</td><td>${pair.assessorA}</td><td>${pair.assessorB}</td><td>${pair.assessorA === pair.assessorB ? badge("Same", "green") : `${Math.abs(pair.assessorA - pair.assessorB)} point${Math.abs(pair.assessorA - pair.assessorB) === 1 ? "" : "s"}`}</td></tr>`).join("")}</tbody></table></div></section>
      <aside class="panel method-panel"><div class="eyebrow">HOW TO READ THIS</div><h2>What this number means</h2><p>Quadratic weighted Cohen's kappa compares observed agreement with chance-expected agreement for two raters. Nearby ratings count as closer than ratings far apart.</p><div class="method-rule"><strong>Interpret cautiously</strong><p>This is eight fabricated pairs, not a study. It cannot establish real assessor consistency or prove that a rubric improves agreement.</p></div><div class="method-rule"><strong>No unassisted baseline</strong><p>No paired unassisted ratings are available, so no improvement comparison is reported.</p></div></aside></div>
  `;
  const form = document.querySelector("#consistency-round-form");
  if (form) form.addEventListener("submit", submitConsistencyRound);
  const reset = document.querySelector("[data-action='reset-consistency-round']");
  if (reset) reset.addEventListener("click", resetConsistencyRound);
}

function renderConsistencyRound() {
  const round = state.consistencyRound;
  if (round?.assessorA && round?.assessorB) {
    const pairs = consistencyScenarios.map(scenario => ({
      assessorA: round.assessorA.ratings[scenario.id],
      assessorB: round.assessorB.ratings[scenario.id]
    }));
    const result = weightedCohenKappa(pairs);
    return `<section class="panel rating-round"><div class="panel-heading"><div><div class="eyebrow">INDEPENDENT PRACTICE ROUND</div><h2>Paired ratings collected</h2></div>${badge(`${result.sampleSize} paired ratings`, "green")}</div><p>Assessor A and Assessor B scored the same four synthetic scenarios in separate steps; the first score set remained hidden until the second submission.</p><div class="round-result"><strong>Weighted kappa · ${result.value === null ? "N/A" : result.value.toFixed(2)}</strong><span>Quadratic weights · Ordinal scale 0–3</span></div><div class="table-wrap"><table><thead><tr><th>Scenario</th><th>${escapeHtml(round.assessorA.label)}</th><th>${escapeHtml(round.assessorB.label)}</th></tr></thead><tbody>${consistencyScenarios.map(scenario => `<tr><td>${escapeHtml(scenario.title)}</td><td>${round.assessorA.ratings[scenario.id]}</td><td>${round.assessorB.ratings[scenario.id]}</td></tr>`).join("")}</tbody></table></div><p class="fine-print">Small synthetic exercise only. Assessor identity is not authenticated; scores and labels are stored in this browser. Do not interpret this result as evidence of real-world consistency.</p><button type="button" class="button button-quiet" data-action="reset-consistency-round">Start a new practice round</button></section>`;
  }

  const secondRater = Boolean(round?.assessorA);
  const assessorLabel = secondRater ? "Assessor B" : "Assessor A";
  return `<section class="panel rating-round"><div class="panel-heading"><div><div class="eyebrow">INDEPENDENT PRACTICE ROUND</div><h2>${secondRater ? "Second assessor: score independently" : "Try a blind scoring round"}</h2></div>${badge(secondRater ? "First ratings hidden" : "4 synthetic scenarios", "blue")}</div><p>${secondRater ? "The first assessor's ratings are hidden. Ask a second assessor to score each same scenario before comparing." : "Two assessors rate the same short practice scenarios in sequence. The first set stays hidden while the second assessor scores."}</p><form id="consistency-round-form" class="round-form"><label class="field"><span>Assessor label</span><input name="assessorLabel" value="${assessorLabel}" required maxlength="40"></label><div class="round-scenarios">${consistencyScenarios.map((scenario, index) => `<label class="round-scenario"><span class="round-scenario-number">0${index + 1}</span><span class="round-scenario-copy"><strong>${escapeHtml(scenario.title)}</strong><small>${escapeHtml(scenario.description)}</small></span><select name="rating-${scenario.id}" aria-label="${escapeHtml(`${assessorLabel} rating for ${scenario.title}`)}" required><option value="">Rate 0–3</option>${[0, 1, 2, 3].map(rating => `<option value="${rating}">${rating} · ${escapeHtml(ratingScale[rating].label.split(" · ")[1])}</option>`).join("")}</select></label>`).join("")}</div><button type="submit" class="button button-primary">${secondRater ? "Save second assessor ratings" : "Save first assessor ratings"} →</button></form><p class="fine-print">These are illustrative synthetic tasks, not official qualification criteria. A shared browser cannot verify assessor identities or guarantee real-world blinding.</p></section>`;
}

function submitConsistencyRound(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const values = new FormData(form);
  const isSecond = Boolean(state.consistencyRound?.assessorA);
  const submission = {
    label: String(values.get("assessorLabel")).trim(),
    ratings: Object.fromEntries(consistencyScenarios.map(scenario => [
      scenario.id,
      Number(values.get(`rating-${scenario.id}`))
    ])),
    submittedAt: new Date().toISOString()
  };
  if (isSecond) {
    if (submission.label.toLocaleLowerCase() === state.consistencyRound.assessorA.label.toLocaleLowerCase()) {
      notify("Use a distinct assessor label for the second rating set.", "error");
      return;
    }
    state.consistencyRound.assessorB = submission;
  } else {
    state.consistencyRound = { assessorA: submission };
  }
  saveState();
  notify(isSecond ? "Paired ratings saved; agreement is now calculated." : "First ratings saved. The second assessor can now score independently.");
  renderQuality();
}

function resetConsistencyRound() {
  state.consistencyRound = null;
  saveState();
  renderQuality();
}

function renderNoCase(message, route = "intake", action = "Start worker intake") {
  app.innerHTML = `<section class="empty-state empty-large"><div class="empty-illustration" aria-hidden="true">⌁</div><h2>No case selected</h2><p>${escapeHtml(message)}</p><button class="button button-primary" data-route="${route}">${escapeHtml(action)}</button><button class="button button-quiet" data-route="dashboard">Back to overview</button></section>`;
}

function renderSync() {
  const item = currentCase();
  if (!item) return renderNoCase("Select a case to review its local save and demo sync status.");
  const remote = state.demoReplica[item.id];
  const isConflict = item.syncState === "conflict" && item.conflict;
  app.innerHTML = `
    <section class="page-heading compact-heading"><div><div class="eyebrow">OFFLINE & SYNC</div><h1>Saved here. Sync is a simulation.</h1><p class="lead">The app shell and case data work offline in this browser. There is no backend or real cloud sync in this prototype.</p></div>${badge(item.syncState === "conflict" ? "Conflict to review" : item.syncState === "pending" ? "Pending demo sync" : "Local demo copy synced", item.syncState === "conflict" ? "red" : item.syncState === "pending" ? "amber" : "green")}</section>
    <div class="sync-layout"><section class="panel sync-panel"><div class="sync-state-icon">${item.syncState === "conflict" ? "!" : item.syncState === "pending" ? "◷" : "✓"}</div><div class="eyebrow">CASE ${escapeHtml(item.id)}</div><h2>${item.syncState === "conflict" ? "Two versions need review" : item.syncState === "pending" ? "Changes are queued on this device" : "Local demo sync complete"}</h2><p>${item.syncState === "conflict" ? "The local and simulated remote copies changed independently. Neither was silently replaced." : item.syncState === "pending" ? "Your latest changes are saved in this browser. Syncing below only copies data to a simulated local replica; it does not send anything over the internet." : "This browser now has a simulated remote copy. It is not a server backup and does not leave this device."}</p>
      <div class="sync-details"><div><span>Connection</span><strong id="sync-connection-detail">${navigator.onLine ? "Online" : "Offline"}</strong></div><div><span>Local save</span><strong>${escapeHtml(formatDate(item.updatedAt))}</strong></div><div><span>Replica</span><strong>${remote ? `Local simulation · revision ${remote.revision}` : "Not created"}</strong></div></div>
      <div class="sync-actions">${item.syncState === "conflict" ? `<button class="button button-primary" data-action="resolve-conflict" data-case-id="${escapeHtml(item.id)}">Review and resolve conflict</button>` : `<button class="button button-primary" data-action="sync-case" data-case-id="${escapeHtml(item.id)}">${item.syncState === "pending" ? "Run local demo sync" : "Retry demo sync"}</button>`}${remote && item.syncState !== "conflict" ? `<button class="button button-quiet" data-action="simulate-remote" data-case-id="${escapeHtml(item.id)}">Simulate an edit in second copy</button>` : ""}</div>
      <div class="notice notice-warm sync-warning"><span class="notice-icon">!</span><div><strong>Do not use for real worker records</strong><p>Browser local storage is not encrypted at rest, is not a backup, and is not a secure multi-user store.</p></div></div>
    </section><aside class="panel sync-explainer"><div class="eyebrow">OFFLINE BEHAVIOR</div><h2>What works without a connection</h2><ul class="offline-list"><li><span>✓</span><div><strong>App shell cached</strong><p>After the first visit, this prototype can reopen offline when served from localhost or HTTPS.</p></div></li><li><span>✓</span><div><strong>Case saved in browser storage</strong><p>Declaration, rubric, and review persist after refresh on this browser.</p></div></li><li><span>◷</span><div><strong>Sync is not implemented</strong><p>There is no network API, remote account, or cross-device data transfer.</p></div></li><li><span>!</span><div><strong>Media is not captured</strong><p>Only optional text notes are supported. No audio, images, or video are stored.</p></div></li></ul></aside></div>
    ${isConflict ? renderConflictCard(item) : ""}
  `;
}

function renderConflictCard(item) {
  const remote = state.demoReplica[item.id];
  return `<section class="panel conflict-panel"><div class="eyebrow">CONFLICT REVIEW · ${escapeHtml(item.id)}</div><h2>Compare both versions before choosing.</h2><div class="conflict-columns"><article><div class="conflict-label">THIS BROWSER · REVISION ${item.revision}</div><p>${escapeHtml(item.declaration.tasks)}</p><small>Updated ${escapeHtml(formatDate(item.updatedAt))}</small></article><article><div class="conflict-label">SIMULATED SECOND COPY · REVISION ${remote.revision}</div><p>${escapeHtml(remote.caseData.declaration.tasks)}</p><small>Updated ${escapeHtml(formatDate(remote.updatedAt))}</small></article></div><p class="fine-print">Choosing one version replaces the other copy in this browser's simulation. Review the text above first.</p><div class="conflict-actions"><button class="button button-secondary" data-action="keep-local" data-case-id="${escapeHtml(item.id)}">Keep this browser's version</button><button class="button button-primary" data-action="use-remote" data-case-id="${escapeHtml(item.id)}">Use simulated second copy</button></div></section>`;
}

function setNavigation() {
  document.querySelectorAll(".primary-nav a").forEach(link => {
    const active = link.dataset.route === activeRoute;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  pageLabel.textContent = routeLabels[activeRoute] || "Overview";
}

function render() {
  if (!state) return;
  setNavigation();
  const renderers = {
    dashboard: renderDashboard,
    intake: renderIntake,
    mapping: renderMapping,
    assessment: renderAssessment,
    review: renderReview,
    quality: renderQuality,
    sync: renderSync
  };
  (renderers[activeRoute] || renderDashboard)();
}

function navigate(route, caseId = null) {
  if (caseId) setCurrentCase(caseId);
  activeRoute = route;
  history.pushState({ route, caseId: selectedCaseId }, "", `#${route}`);
  render();
  app.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
}

function routeFromHash() {
  const route = location.hash.slice(1) || "dashboard";
  activeRoute = routeLabels[route] || route === "sync" ? route : "dashboard";
  render();
}

function demoCase() {
  const existing = state.cases.find(item => item.demo);
  if (existing) return existing;
  const now = new Date().toISOString();
  const item = {
    id: "DEMO-0001",
    trade: "Masonry",
    status: "declaration",
    consent: { declaration: true, evidence: true, recordedAt: now, version: "synthetic-demo-consent" },
    declaration: {
      experience: "4–7 years",
      tasks: "I have helped lay bricks, mix mortar, and keep the work area tidy.",
      tools: "trowel, bricks, mortar",
      evidence: "Facilitator notes from a synthetic practice demonstration."
    },
    matches: matchPacks("Masonry brick mortar trowel", qualificationPacks),
    confirmedPackId: null,
    scores: {},
    review: null,
    revision: 1,
    baseRemoteRevision: null,
    syncState: "pending",
    createdAt: now,
    updatedAt: now,
    demo: true
  };
  state.cases.push(item);
  state.activeCaseId = item.id;
  audit(item, "synthetic_demo_created", "Clearly labeled synthetic walkthrough case.");
  saveState();
  return item;
}

function syncCase(caseId) {
  const item = state.cases.find(record => record.id === caseId);
  if (!item) return;
  const result = syncToLocalReplica(state, caseId);
  if (result === "conflict") {
    audit(item, "demo_sync_conflict", "Local and simulated replica versions differ; no overwrite performed.");
    saveState();
    notify("Conflict found. Neither version was overwritten.", "error");
    render();
    return;
  }
  audit(item, result === "created" ? "demo_sync_created" : "demo_sync_updated", "Copied to local simulated replica; no network request made.");
  saveState();
  notify(result === "created" ? "Copied to the simulated local replica only." : "Simulated local replica updated.");
  render();
}

function simulateRemoteChange(caseId) {
  const changed = editLocalReplicaForDemo(state, caseId);
  if (!changed) return;
  saveState();
  notify("Synthetic second-copy change created. Sync will now detect a conflict.");
  render();
}

function resolveConflict(caseId, choice) {
  let resolved;
  try {
    resolved = resolveLocalReplicaConflict(state, caseId, choice);
  } catch (error) {
    notify(error.message, "error");
    return;
  }
  selectedCaseId = caseId;
  state.activeCaseId = caseId;
  audit(resolved, "demo_conflict_resolved", choice === "remote" ? "Chose simulated second-copy version." : "Kept this browser's local version.");
  saveState();
  notify("Conflict reviewed and resolved in the local simulation.");
  render();
}

function editDeclaration() {
  const item = currentCase();
  if (!item) return;
  renderIntake();
  const form = document.querySelector("#intake-form");
  form.elements.trade.value = item.trade;
  form.elements.experience.value = item.declaration.experience;
  form.elements.tasks.value = item.declaration.tasks;
  form.elements.tools.value = item.declaration.tools;
  form.elements.evidence.value = item.declaration.evidence;
  form.elements.consentDeclaration.checked = true;
  form.elements.consentEvidence.checked = item.consent.evidence;
  form.querySelector(".panel-heading h2").textContent = `Update ${item.id}'s declaration`;
  form.querySelector(".form-actions button[type=submit]").textContent = "Save declaration changes →";
  form.removeEventListener("submit", submitIntake);
  form.addEventListener("submit", updateDeclaration);
}

function updateDeclaration(event) {
  event.preventDefault();
  const item = currentCase();
  if (item.syncState === "conflict") {
    notify("Resolve the pending sync conflict before changing this case.", "error");
    navigate("sync", item.id);
    return;
  }
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const values = Object.fromEntries(new FormData(form));
  item.trade = values.trade;
  item.declaration = {
    experience: values.experience || "",
    tasks: values.tasks.trim(),
    tools: values.tools.trim(),
    evidence: values.consentEvidence ? values.evidence.trim() : ""
  };
  item.consent = recordConsent(values);
  item.matches = matchPacks(`${item.trade} ${item.declaration.tasks} ${item.declaration.tools}`, qualificationPacks);
  item.confirmedPackId = null;
  item.scores = {};
  item.review = null;
  updateCase(item, "declaration_corrected", "Worker/facilitator corrected the declaration; prior match, scores, and review cleared.");
  audit(item, "match_suggested", item.matches.map(match => `${match.packId}: ${match.matchedPhrases.join(", ") || "no matched phrases"}`).join("; "));
  notify("Declaration updated; review the new suggestions.");
  navigate("mapping");
}

function deleteCase(caseId) {
  const item = state.cases.find(record => record.id === caseId);
  if (!item || !window.confirm(`Delete ${caseId} and its assessment notes from this browser?`)) return;
  deleteLocalCase(state, caseId);
  selectedCaseId = state.activeCaseId;
  saveState();
  notify("Case and its notes deleted from this browser.");
  navigate("dashboard");
}

app.addEventListener("click", event => {
  const routeLink = event.target.closest("[data-route]");
  if (routeLink) {
    event.preventDefault();
    navigate(routeLink.dataset.route);
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, caseId, packId } = button.dataset;
  if (action === "new-case") navigate("intake");
  if (action === "open-case") navigate("mapping", caseId);
  if (action === "demo-case") {
    const item = demoCase();
    notify("Synthetic walkthrough case created.");
    navigate("mapping", item.id);
  }
  if (action === "confirm-match") {
    const item = currentCase();
    if (!item) return;
    if (item.syncState === "conflict") {
      notify("Resolve the pending sync conflict before changing this case.", "error");
      navigate("sync", item.id);
      return;
    }
    const previous = item.confirmedPackId;
    item.confirmedPackId = packId;
    item.scores = {};
    item.review = null;
    updateCase(item, "match_confirmed", `Worker/facilitator confirmed ${packId}; previous suggestion: ${previous || "none"}.`);
    navigate("assessment");
  }
  if (action === "edit-declaration") editDeclaration();
  if (action === "delete-case") deleteCase(caseId);
  if (action === "sync-case") syncCase(caseId);
  if (action === "simulate-remote") simulateRemoteChange(caseId);
  if (action === "resolve-conflict") navigate("sync", caseId);
  if (action === "keep-local") resolveConflict(caseId, "local");
  if (action === "use-remote") resolveConflict(caseId, "remote");
});

window.addEventListener("popstate", routeFromHash);
window.addEventListener("hashchange", routeFromHash);
window.addEventListener("storage", event => {
  if (event.key !== STORAGE_KEY || !event.newValue) return;
  try {
    const latest = JSON.parse(event.newValue);
    const ownCase = currentCase();
    const updatedCase = latest.cases.find(item => item.id === ownCase?.id);
    if (updatedCase?.syncState === "conflict" && updatedCase.conflict) {
      state = latest;
      selectedCaseId = updatedCase.id;
      activeRoute = "sync";
      render();
      return;
    }
    if (ownCase && updatedCase && updatedCase.revision !== ownCase.revision) {
      const localCases = state.cases;
      state.cases = localCases.map(local => local.id === ownCase.id
        ? ownCase
        : latest.cases.find(record => record.id === local.id) || local);
      for (const latestCase of latest.cases) {
        if (!state.cases.some(local => local.id === latestCase.id)) state.cases.push(latestCase);
      }
      state.audit = [...new Map([...state.audit, ...latest.audit].map(entry => [entry.id, entry])).values()];
      state.demoReplica = { ...state.demoReplica, ...latest.demoReplica };
      state.activeCaseId = latest.activeCaseId;
      const remoteRevision = Math.max(
        updatedCase.revision,
        ownCase.baseRemoteRevision || 0,
        state.demoReplica[ownCase.id]?.revision || 0
      );
      state.demoReplica[ownCase.id] = {
        revision: remoteRevision,
        caseData: structuredClone(updatedCase),
        updatedAt: updatedCase.updatedAt
      };
      ownCase.syncState = "conflict";
      ownCase.conflict = { localRevision: ownCase.revision, remoteRevision };
      activeRoute = "sync";
      saveState();
      notify("This case changed in another tab. Review both versions before saving.", "error");
      render();
      return;
    }
    state = latest;
    render();
  } catch (error) {
    notify(`Could not refresh from another tab: ${error.message}`, "error");
  }
});

function updateConnectionStatus() {
  const online = navigator.onLine;
  const status = document.querySelector("#connection-status");
  status.classList.toggle("is-offline", !online);
  status.innerHTML = `<span class="status-dot"></span><span>${online ? "Browser online" : "Offline · saved locally"}</span>`;
  const syncDetail = document.querySelector("#sync-connection-detail");
  if (syncDetail) syncDetail.textContent = online ? "Online" : "Offline";
}
window.addEventListener("online", updateConnectionStatus);
window.addEventListener("offline", updateConnectionStatus);

try {
  state = loadState();
  selectedCaseId = state.activeCaseId;
  updateConnectionStatus();
  activeRoute = location.hash.slice(1) || "dashboard";
  render();
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch(error => {
      console.error("Service worker registration failed:", error);
      notify("Offline app-shell caching is unavailable. Case data can still save locally.", "error");
    });
  }
} catch (error) {
  app.innerHTML = `<section class="fatal-error"><h1>Saved data could not be opened</h1><p>${escapeHtml(error.message)}</p><p>Your existing browser data has not been changed. Resolve the storage issue before continuing.</p></section>`;
  console.error(error);
}
