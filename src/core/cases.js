// Case records, workflow progress, list filtering, duplication and audit trail.
import { buildDeclaration, recordConsent } from "./intake.js";
import { declarationMatchInput, matchPacks } from "./matching.js";
import { reviewReadiness } from "./scoring.js";

export const WORKFLOW_STEPS = [
  { id: "details", title: "Declaration", short: "Intake" },
  { id: "match", title: "Pack match", short: "Match" },
  { id: "assess", title: "Practical assessment", short: "Assess" },
  { id: "review", title: "Assessor review", short: "Review" }
];

export const STATUS_FILTERS = [
  { id: "all", label: "All cases" },
  { id: "needs_match", label: "Match to confirm" },
  { id: "assessing", label: "Scoring in progress" },
  { id: "ready_review", label: "Ready for review" },
  { id: "more_evidence", label: "More evidence requested" },
  { id: "recommended", label: "Recommendation recorded" },
  { id: "conflict", label: "Sync conflict" }
];

export function createCase({ values, packs, id, now = new Date().toISOString(), demo = false }) {
  const consent = recordConsent(values, now);
  const item = {
    id,
    trade: values.trade,
    consent,
    declaration: buildDeclaration(values),
    matches: [],
    confirmedPackId: null,
    scores: {},
    review: null,
    revision: 1,
    baseRemoteRevision: null,
    syncState: "pending",
    createdAt: now,
    updatedAt: now,
    demo
  };
  item.matches = matchPacks(declarationMatchInput(item), packs);
  return item;
}

export function findPack(packs, packId) {
  return packs.find(pack => pack.id === packId) || null;
}

// Workflow position for a case: which steps are done and what to do next.
export function caseProgress(item, packs) {
  const pack = findPack(packs, item.confirmedPackId);
  const readiness = pack ? reviewReadiness(pack, item.scores || {}) : null;
  const done = {
    details: Boolean(item.declaration && item.consent?.declaration),
    match: Boolean(pack),
    assess: Boolean(readiness && readiness.missingScore.length === 0),
    review: Boolean(item.review)
  };
  let statusKey;
  if (item.syncState === "conflict") statusKey = "conflict";
  else if (item.review?.outcome === "recommend_review") statusKey = "recommended";
  else if (item.review?.outcome === "request_more_evidence") statusKey = "more_evidence";
  else if (!done.match) statusKey = "needs_match";
  else if (!done.assess) statusKey = "assessing";
  else statusKey = "ready_review";

  const next = {
    conflict: { label: "Resolve sync conflict", step: "sync" },
    needs_match: { label: "Confirm pack match", step: "match" },
    assessing: { label: readiness && readiness.total - readiness.missingScore.length > 0 ? "Continue scoring" : "Start practical assessment", step: "assess" },
    ready_review: { label: "Record assessor review", step: "review" },
    more_evidence: { label: "Add requested evidence", step: "assess" },
    recommended: { label: "View review summary", step: "review" }
  }[statusKey];
  const scored = readiness ? readiness.total - readiness.missingScore.length : 0;
  return {
    statusKey,
    statusLabel: STATUS_FILTERS.find(filter => filter.id === statusKey)?.label || statusKey,
    tone: { conflict: "red", recommended: "green", more_evidence: "amber", needs_match: "blue", assessing: "amber", ready_review: "purple" }[statusKey],
    done,
    completedSteps: Object.values(done).filter(Boolean).length,
    scored,
    totalCriteria: readiness?.total || 0,
    pack,
    readiness,
    next
  };
}

export function stepAvailable(stepId, progress) {
  if (stepId === "details" || stepId === "match") return true;
  if (stepId === "assess") return progress.done.match;
  if (stepId === "review") return progress.done.match;
  return false;
}

export function filterCases(cases, { query = "", status = "all", origin = "all" } = {}, packs = []) {
  const terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return cases
    .map(item => ({ item, progress: caseProgress(item, packs) }))
    .filter(({ item, progress }) => {
      if (status !== "all" && progress.statusKey !== status) return false;
      if (origin === "demo" && !item.demo) return false;
      if (origin === "imported" && !item.importedFrom) return false;
      if (origin === "own" && (item.demo || item.importedFrom)) return false;
      if (!terms.length) return true;
      const haystack = [
        item.id, item.trade, item.declaration?.tasks, item.declaration?.tools,
        item.assessorName, progress.pack?.title, progress.statusLabel
      ].filter(Boolean).join(" ").toLocaleLowerCase();
      return terms.every(term => haystack.includes(term));
    })
    .sort((a, b) => String(b.item.updatedAt).localeCompare(String(a.item.updatedAt)));
}

export function countByStatus(cases, packs) {
  const counts = Object.fromEntries(STATUS_FILTERS.map(filter => [filter.id, 0]));
  for (const item of cases) {
    counts.all += 1;
    counts[caseProgress(item, packs).statusKey] += 1;
  }
  return counts;
}

// Copies the declaration, match and scores into a new case. The assessor
// review is NOT copied (sign-off belongs to the original record), and the copy
// has no link to the demo replica. The original object is never modified.
export function duplicateCase(item, { id, now = new Date().toISOString() }) {
  const copy = structuredClone(item);
  copy.id = id;
  copy.duplicatedFrom = item.id;
  copy.review = null;
  copy.revision = 1;
  copy.baseRemoteRevision = null;
  copy.syncState = "pending";
  delete copy.conflict;
  delete copy.importedFrom;
  copy.createdAt = now;
  copy.updatedAt = now;
  return copy;
}

export function appendAudit(state, caseId, action, detail, now = new Date().toISOString(), id = crypto.randomUUID()) {
  const entry = { id, caseId, action, detail, createdAt: now };
  state.audit.push(entry);
  return entry;
}

export function caseAudit(state, caseId) {
  return state.audit.filter(entry => entry.caseId === caseId).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

// What a delete would remove — shown to the user before confirming.
export function deletionImpact(state, caseId) {
  const item = state.cases.find(record => record.id === caseId);
  if (!item) return null;
  return {
    caseId,
    scores: Object.keys(item.scores || {}).length,
    evidenceNotes: Object.values(item.scores || {}).filter(score => score.note).length + (item.declaration?.evidence ? 1 : 0),
    auditEntries: state.audit.filter(entry => entry.caseId === caseId).length,
    hasReplica: Boolean(state.demoReplica?.[caseId]),
    archivedVersions: (state.conflictArchive || []).filter(entry => entry.caseId === caseId).length,
    hasReview: Boolean(item.review)
  };
}

export function deleteLocalCase(state, caseId) {
  const exists = state.cases.some(item => item.id === caseId);
  if (!exists) return false;
  state.cases = state.cases.filter(item => item.id !== caseId);
  delete state.demoReplica[caseId];
  state.audit = state.audit.filter(entry => entry.caseId !== caseId);
  if (Array.isArray(state.conflictArchive)) state.conflictArchive = state.conflictArchive.filter(entry => entry.caseId !== caseId);
  if (state.activeCaseId === caseId) state.activeCaseId = state.cases[0]?.id || null;
  return true;
}

export function createDemoCase(packs, now = new Date().toISOString()) {
  return createCase({
    id: "DEMO-0001",
    now,
    demo: true,
    packs,
    values: {
      trade: "Masonry",
      experience: "4–7 years",
      tasks: "I have helped lay bricks, mix mortar, and keep the work area tidy.\nI check the wall is straight with a string line.",
      tools: "trowel, bricks, mortar, string line",
      evidence: "Facilitator notes from a synthetic practice demonstration.",
      consentDeclaration: true,
      consentEvidence: true
    }
  });
}
