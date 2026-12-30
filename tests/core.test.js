import test from "node:test";
import assert from "node:assert/strict";
import { agreementSample, agreementSampleMeta, consistencyScenarios, qualificationPacks } from "../src/data.js";
import {
  buildConsistencyReport, computeAgreement, createPracticeRound, exactAgreement, practicePairs,
  practiceRoundComplete, submitPracticeRatings, weightedCohenKappa
} from "../src/core/agreement.js";
import { caseProgress, countByStatus, createCase, createDemoCase, deleteLocalCase, deletionImpact, duplicateCase, filterCases } from "../src/core/cases.js";
import { validateIntakeStep } from "../src/core/intake.js";
import { matchPacks, packStatusLabel, splitPhrases, validatePackFile } from "../src/core/matching.js";
import { applyCaseImport, exportCase, validateCaseImport } from "../src/core/portability.js";
import { reviewReadiness } from "../src/core/scoring.js";
import { STORAGE_KEY, SCHEMA_VERSION, StorageError, emptyState, loadState, migrateState, saveState } from "../src/core/storage.js";
import { conflictDiff, editLocalReplicaForDemo, resolveLocalReplicaConflict, syncQueue, syncToLocalReplica } from "../src/core/sync.js";

const NOW = "2026-02-01T10:00:00.000Z";
const baseValues = { trade: "Masonry", tasks: "Lay bricks\nMix mortar", tools: "trowel", consentDeclaration: true };
let seq = 0;
const makeCase = (overrides = {}, values = baseValues) => ({
  ...createCase({ values, packs: qualificationPacks, id: `RPL-${String(++seq).padStart(4, "0")}`, now: NOW }),
  ...overrides
});
const masonry = qualificationPacks[0];

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: key => (key in data ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
    removeItem: key => { delete data[key]; }
  };
}

function fullScores(pack, note = "Observed") {
  return Object.fromEntries(pack.units.flatMap(unit => unit.criteria).map(criterion => [criterion.id, { rating: "2", note }]));
}

// ---- Case list -----------------------------------------------------------

test("case list search matches ID, trade and task text, and combines terms", () => {
  const a = makeCase({ updatedAt: "2026-02-01T00:00:00Z" });
  const b = makeCase({ updatedAt: "2026-02-03T00:00:00Z" }, { ...baseValues, trade: "Kitchen work", tasks: "Chop vegetables for meals" });
  const cases = [a, b];
  assert.deepEqual(filterCases(cases, { query: "vegetables" }, qualificationPacks).map(r => r.item.id), [b.id]);
  assert.deepEqual(filterCases(cases, { query: a.id.toLowerCase() }, qualificationPacks).map(r => r.item.id), [a.id]);
  assert.deepEqual(filterCases(cases, { query: "kitchen chop" }, qualificationPacks).map(r => r.item.id), [b.id]);
  assert.equal(filterCases(cases, { query: "kitchen bricks" }, qualificationPacks).length, 0);
  // Most recently updated first.
  assert.deepEqual(filterCases(cases, {}, qualificationPacks).map(r => r.item.id), [b.id, a.id]);
});

test("case list status filter follows workflow progress and counts each status", () => {
  const needsMatch = makeCase();
  const assessing = makeCase({ confirmedPackId: masonry.id, scores: { "site-check": { rating: "3", note: "ok" } } });
  const ready = makeCase({ confirmedPackId: masonry.id, scores: fullScores(masonry) });
  const reviewed = makeCase({ confirmedPackId: masonry.id, scores: fullScores(masonry), review: { outcome: "request_more_evidence" } });
  const conflicted = makeCase({ syncState: "conflict" });
  const cases = [needsMatch, assessing, ready, reviewed, conflicted];
  const ids = status => filterCases(cases, { status }, qualificationPacks).map(r => r.item.id);
  assert.deepEqual(ids("needs_match"), [needsMatch.id]);
  assert.deepEqual(ids("assessing"), [assessing.id]);
  assert.deepEqual(ids("ready_review"), [ready.id]);
  assert.deepEqual(ids("more_evidence"), [reviewed.id]);
  assert.deepEqual(ids("conflict"), [conflicted.id]);
  const counts = countByStatus(cases, qualificationPacks);
  assert.equal(counts.all, 5);
  assert.equal(counts.recommended, 0);
  assert.equal(caseProgress(assessing, qualificationPacks).next.label, "Continue scoring");
  assert.equal(caseProgress(needsMatch, qualificationPacks).next.step, "match");
  assert.equal(caseProgress(conflicted, qualificationPacks).next.step, "sync");
});

test("origin filter separates synthetic, imported and locally created cases", () => {
  const own = makeCase();
  const demo = { ...createDemoCase(qualificationPacks, NOW) };
  const imported = makeCase({ importedFrom: { originalId: "X" } });
  const ids = origin => filterCases([own, demo, imported], { origin }, qualificationPacks).map(r => r.item.id).sort();
  assert.deepEqual(ids("demo"), [demo.id]);
  assert.deepEqual(ids("imported"), [imported.id]);
  assert.deepEqual(ids("own"), [own.id]);
  assert.equal(demo.demo, true);
});

// ---- Duplication & deletion ----------------------------------------------

test("duplicating a case creates an independent copy and never changes the original", () => {
  const original = makeCase({ confirmedPackId: masonry.id, scores: fullScores(masonry), review: { outcome: "recommend_review", assessor: "A" }, syncState: "synced_demo", baseRemoteRevision: 4, revision: 6 });
  const before = structuredClone(original);
  const copy = duplicateCase(original, { id: "RPL-COPY", now: NOW });
  assert.deepEqual(original, before);
  assert.equal(copy.id, "RPL-COPY");
  assert.equal(copy.duplicatedFrom, original.id);
  assert.equal(copy.review, null, "assessor sign-off is not copied");
  assert.equal(copy.syncState, "pending");
  assert.equal(copy.baseRemoteRevision, null);
  assert.deepEqual(copy.scores, original.scores);
  copy.scores["site-check"].rating = "0";
  assert.equal(original.scores["site-check"].rating, "2", "deep copy");
});

test("deletion impact lists everything a delete would remove, including archived versions", () => {
  const item = makeCase({ scores: { a: { rating: "2", note: "n" }, b: { rating: "1", note: "" } } });
  const state = { ...emptyState(), cases: [item], audit: [{ caseId: item.id }, { caseId: item.id }, { caseId: "OTHER" }], demoReplica: { [item.id]: {} }, conflictArchive: [{ caseId: item.id }] };
  assert.deepEqual(deletionImpact(state, item.id), { caseId: item.id, scores: 2, evidenceNotes: 1, auditEntries: 2, hasReplica: true, archivedVersions: 1, hasReview: false });
  assert.equal(deleteLocalCase(state, item.id), true);
  assert.equal(state.conflictArchive.length, 0);
  assert.equal(state.audit.length, 1);
  assert.equal(deletionImpact(state, item.id), null);
});

// ---- Export / import -----------------------------------------------------

test("exported case is labeled synthetic and round-trips through validation", () => {
  const item = makeCase({ confirmedPackId: masonry.id, scores: { "site-check": { rating: "3", note: "Cleared walkway", assessor: "A", timestamp: NOW } } });
  const state = { ...emptyState(), cases: [item], audit: [{ id: "1", caseId: item.id, action: "declaration_saved", detail: "x", createdAt: NOW }] };
  const exported = exportCase(state, item.id, NOW);
  assert.equal(exported.synthetic, true);
  assert.match(exported.warning, /SYNTHETIC/);
  assert.match(exported.warning, /not encrypted/);
  const result = validateCaseImport(JSON.stringify(exported), { existingIds: [], packIds: [masonry.id] });
  assert.equal(result.ok, true, result.errors.join("; "));
  assert.equal(result.idCollision, false);
  assert.equal(result.record.scores["site-check"].rating, "3");
  assert.equal(result.audit.length, 1);
});

test("case import rejects invalid JSON, wrong format, missing consent and bad ratings", () => {
  assert.match(validateCaseImport("{nope").errors[0], /not valid JSON/);
  assert.equal(validateCaseImport(JSON.stringify({ format: "other", formatVersion: 1 })).ok, false);
  const good = exportCase({ ...emptyState(), cases: [makeCase()], audit: [] }, `RPL-${String(seq).padStart(4, "0")}`, NOW);
  const noConsent = structuredClone(good); noConsent.case.consent.declaration = false;
  assert.ok(validateCaseImport(noConsent).errors.some(e => /consent/.test(e)));
  const badRating = structuredClone(good); badRating.case.scores = { x: { rating: "7" } };
  assert.ok(validateCaseImport(badRating).errors.some(e => /invalid rating/.test(e)));
  const badId = structuredClone(good); badId.case.id = "<script>";
  assert.ok(validateCaseImport(badId).errors.some(e => /case.id/.test(e)));
  const evidenceNoConsent = structuredClone(good); evidenceNoConsent.case.declaration.evidence = "notes"; evidenceNoConsent.case.consent.evidence = false;
  assert.ok(validateCaseImport(evidenceNoConsent).errors.some(e => /without evidence consent/.test(e)));
});

test("duplicate-ID import becomes a new copy and leaves the existing case untouched", () => {
  const existing = makeCase();
  const state = { ...emptyState(), cases: [existing], audit: [] };
  const before = structuredClone(existing);
  const result = validateCaseImport(exportCase(state, existing.id, NOW), { existingIds: [existing.id], packIds: [] });
  assert.equal(result.ok, true);
  assert.equal(result.idCollision, true);
  assert.ok(result.warnings.some(w => /new copy/.test(w)));
  assert.throws(() => applyCaseImport(state, result, { now: NOW }), /new unique case ID/);
  assert.throws(() => applyCaseImport(state, result, { newId: existing.id, now: NOW }), /new unique case ID/);
  const imported = applyCaseImport(state, result, { newId: "RPL-NEW1", now: NOW, makeAuditId: () => "aid" });
  assert.equal(imported.id, "RPL-NEW1");
  assert.equal(imported.importedFrom.originalId, existing.id);
  assert.equal(state.cases.length, 2);
  assert.deepEqual(state.cases[0], before);
  assert.ok(state.audit.some(entry => entry.caseId === "RPL-NEW1" && entry.action === "case_imported"));
});

test("import warns about unknown packs and unmarked (non-synthetic) files", () => {
  const item = makeCase({ confirmedPackId: "missing-pack" });
  const exported = exportCase({ ...emptyState(), cases: [item], audit: [] }, item.id, NOW);
  delete exported.synthetic;
  const result = validateCaseImport(exported, { packIds: [masonry.id] });
  assert.equal(result.ok, true);
  assert.ok(result.warnings.some(w => /missing-pack/.test(w)));
  assert.ok(result.warnings.some(w => /not marked synthetic/.test(w)));
});

// ---- Storage -------------------------------------------------------------

test("storage: empty, round-trip and v1 migration keep every case", () => {
  const backend = memoryStorage();
  assert.equal(loadState(backend).status, "empty");
  const state = { ...emptyState(), cases: [makeCase()] };
  assert.equal(saveState(backend, state).ok, true);
  const loaded = loadState(backend);
  assert.equal(loaded.status, "loaded");
  assert.equal(loaded.state.cases.length, 1);
  assert.equal(JSON.parse(backend.data[STORAGE_KEY]).schemaVersion, SCHEMA_VERSION);

  const v1 = { cases: [{ id: "RPL-OLD1", declaration: { tasks: "x" } }], audit: [], activeCaseId: "RPL-OLD1", demoReplica: {}, consistencyRound: { assessorA: {} } };
  const migrated = loadState(memoryStorage({ [STORAGE_KEY]: JSON.stringify(v1) }));
  assert.equal(migrated.status, "migrated");
  assert.equal(migrated.state.cases[0].id, "RPL-OLD1");
  assert.deepEqual(migrated.state.cases[0].scores, {});
  assert.deepEqual(migrated.state.importedPacks, []);
  assert.deepEqual(migrated.state.conflictArchive, []);
  assert.equal(migrated.state.consistencyRound, null);
});

test("storage: corrupt, unsupported and unavailable data raise typed errors without writing", () => {
  const corrupt = memoryStorage({ [STORAGE_KEY]: "{not json" });
  assert.throws(() => loadState(corrupt), error => error instanceof StorageError && error.kind === "corrupt");
  assert.equal(corrupt.data[STORAGE_KEY], "{not json", "raw data untouched");
  assert.throws(() => loadState(memoryStorage({ [STORAGE_KEY]: JSON.stringify({ cases: "x", audit: [] }) })), error => error.kind === "corrupt");
  assert.throws(() => loadState(memoryStorage({ [STORAGE_KEY]: JSON.stringify({ schemaVersion: 99, cases: [], audit: [] }) })), error => error.kind === "unsupported");
  const blocked = { getItem() { throw new Error("SecurityError"); } };
  assert.throws(() => loadState(blocked), error => error.kind === "unavailable");
  assert.throws(() => migrateState(null), error => error.kind === "corrupt");
});

test("storage: quota and other write failures are reported, not thrown", () => {
  const quota = { setItem() { const error = new Error("full"); error.name = "QuotaExceededError"; throw error; } };
  const result = saveState(quota, emptyState());
  assert.equal(result.ok, false);
  assert.equal(result.kind, "quota");
  assert.match(result.message, /NOT saved/);
  const legacyQuota = { setItem() { const error = new Error("full"); error.code = 22; throw error; } };
  assert.equal(saveState(legacyQuota, emptyState()).kind, "quota");
  const denied = { setItem() { throw new Error("denied"); } };
  assert.equal(saveState(denied, emptyState()).kind, "write");
});

// ---- Matching ------------------------------------------------------------

test("matching handles multi-line, comma-separated input and records each phrase's source field", () => {
  const [top] = matchPacks({ trade: "Other", tasks: "Laid bricks for walls\nMixed mortar, carried cement", tools: "Trowel; spirit level" }, qualificationPacks);
  assert.equal(top.packId, masonry.id);
  assert.deepEqual(top.matchedPhrases, ["brick", "mortar", "wall", "trowel"]);
  assert.ok(top.unmatchedPhrases.includes("plaster"));
  const trowel = top.evidence.find(entry => entry.keyword === "trowel");
  assert.deepEqual(trowel.sources, [{ field: "tools", phrase: "Trowel" }]);
  assert.deepEqual(splitPhrases("a, b\n\nc; d."), ["a", "b", "c", "d"]);
});

test("matching uses whole words, is deterministic on ties and handles empty input", () => {
  assert.deepEqual(matchPacks("brickyard walling prepped", qualificationPacks).map(r => r.matchedPhrases.length), [0, 0]);
  const tie = matchPacks("brick and kitchen", qualificationPacks);
  assert.deepEqual(tie.map(r => r.packId), [masonry.id, qualificationPacks[1].id], "ties keep pack order");
  assert.equal(tie[0].strength, "possible");
  const empty = matchPacks({ trade: "", tasks: "", tools: "" }, qualificationPacks);
  assert.ok(empty.every(r => r.strength === "low" && r.matchedPhrases.length === 0));
  const repeat = matchPacks("brick brick bricks", qualificationPacks)[0];
  assert.deepEqual(repeat.matchedPhrases, ["brick"]);
  assert.ok(!("probability" in repeat) && !("confidence" in repeat), "no probability is presented");
});

const validPackFile = {
  format: "kaushal-setu-pack",
  formatVersion: 1,
  pack: {
    id: "test-plumbing-v1", title: "Test plumbing pack", sector: "Test", level: "Test level", source: "Test fixture", version: "0.1",
    effectiveDate: "2026-01-15", reviewStatus: "approved by board", keywords: ["pipe", "plumbing"],
    units: [{ id: "unit-a", title: "Fit pipes", criteria: [{ id: "crit-a", description: "Fits a pipe joint.", indicators: ["No leaks"] }] }]
  }
};

test("imported packs are validated and always stored as unverified, whatever the file claims", () => {
  const result = validatePackFile(JSON.stringify(validPackFile), qualificationPacks.map(p => p.id), NOW);
  assert.equal(result.ok, true, result.errors.join("; "));
  const [pack] = result.packs;
  assert.equal(pack.reviewStatus, "unverified");
  assert.equal(pack.claimedReviewStatus, "approved by board");
  assert.equal(pack.builtIn, false);
  assert.equal(packStatusLabel(pack), "Imported · unverified");
  assert.equal(packStatusLabel(masonry), "Synthetic · illustrative only");
  assert.equal(matchPacks("I fit plumbing pipes", [...qualificationPacks, pack])[0].packId, "test-plumbing-v1");
});

test("pack import rejects missing provenance, bad dates, duplicate IDs and duplicate criteria", () => {
  const without = structuredClone(validPackFile); delete without.pack.source; without.pack.effectiveDate = "15/01/2026";
  const errors = validatePackFile(without).errors.join(" ");
  assert.match(errors, /"source" is required/);
  assert.match(errors, /effectiveDate/);
  assert.ok(validatePackFile(JSON.stringify(validPackFile), ["test-plumbing-v1"]).errors.some(e => /already exists/.test(e)));
  const dupCriteria = structuredClone(validPackFile); dupCriteria.pack.units[0].criteria.push({ ...dupCriteria.pack.units[0].criteria[0] });
  assert.ok(validatePackFile(dupCriteria).errors.some(e => /duplicate criterion/.test(e)));
  assert.equal(validatePackFile("[]").ok, false);
  assert.equal(validatePackFile("nope").ok, false);
  assert.deepEqual(validatePackFile(dupCriteria).packs, []);
});

// ---- Rubric readiness ----------------------------------------------------

test("review readiness lists missing scores and numeric ratings without evidence", () => {
  const empty = reviewReadiness(masonry, {});
  assert.equal(empty.missingScore.length, 4);
  assert.equal(empty.readyForRecommendation, false);
  assert.match(empty.blockers[0], /4 criteria have no rating/);
  const partial = reviewReadiness(masonry, {
    "site-check": { rating: "3", note: "Cleared area" },
    "tools-materials": { rating: "1", note: "" },
    "mortar-mix": { rating: "not_observed", note: "" }
  });
  assert.deepEqual(partial.missingScore.map(c => c.id), ["brick-alignment"]);
  assert.deepEqual(partial.missingEvidence.map(c => c.id), ["tools-materials"]);
  assert.deepEqual(partial.demonstrated.map(c => c.id), ["site-check"]);
  assert.deepEqual(partial.gaps.map(c => c.id), ["tools-materials"]);
  assert.deepEqual(partial.notObserved.map(c => c.id), ["mortar-mix"]);
  assert.equal(partial.notObserved[0].unitTitle, "Demonstrate basic brickwork");
  assert.equal(partial.blockers.length, 2);
  const complete = reviewReadiness(masonry, { ...fullScores(masonry), "brick-alignment": { rating: "not_applicable" } });
  assert.equal(complete.readyForRecommendation, true);
  assert.equal(reviewReadiness(null, {}).readyForRecommendation, false);
});

// ---- Intake --------------------------------------------------------------

test("intake steps validate trade, task description and required consent", () => {
  assert.deepEqual(validateIntakeStep("trade", { trade: "Masonry" }), []);
  assert.equal(validateIntakeStep("trade", { trade: "Astronaut" }).length, 1);
  assert.equal(validateIntakeStep("work", { tasks: "short" }).length, 1);
  assert.deepEqual(validateIntakeStep("work", { tasks: "Laid bricks for 3 years" }), []);
  assert.equal(validateIntakeStep("consent", {}).length, 1);
  const item = createCase({ values: { ...baseValues, evidence: "notes", consentEvidence: false }, packs: qualificationPacks, id: "RPL-X1", now: NOW });
  assert.equal(item.declaration.evidence, "", "evidence dropped without its separate consent");
  assert.throws(() => createCase({ values: { trade: "Masonry", tasks: "x" }, packs: [], id: "RPL-X2" }), /Consent is required/);
});

// ---- Agreement -----------------------------------------------------------

test("agreement metrics: linear kappa, exact agreement and metric selection", () => {
  assert.equal(Number(computeAgreement(agreementSample, "quadratic_kappa").value.toFixed(2)), 0.75);
  const linear = computeAgreement(agreementSample, "linear_kappa");
  assert.ok(linear.value > 0 && linear.value < 0.75);
  assert.equal(exactAgreement(agreementSample).value, 0.5);
  assert.deepEqual(computeAgreement([], "exact_agreement"), { value: null, sampleSize: 0 });
  assert.throws(() => computeAgreement(agreementSample, "accuracy"), /Unknown agreement metric/);
  assert.equal(weightedCohenKappa([{ assessorA: 0, assessorB: 3 }, { assessorA: 3, assessorB: 0 }], undefined, { weights: "linear" }).value, -1);
});

test("bundled sample ratings and every report are labeled synthetic with limitations", () => {
  assert.equal(agreementSampleMeta.synthetic, true);
  assert.ok(agreementSample.every(pair => /^S-\d{2}$/.test(pair.criterion)), "anonymized sample IDs");
  const report = buildConsistencyReport({ pairs: agreementSample, metric: "quadratic_kappa", source: "test", synthetic: true, now: NOW });
  assert.equal(report.synthetic, true);
  assert.match(report.dataLabel, /SYNTHETIC/);
  assert.equal(report.sampleSize, 8);
  assert.ok(report.limitations.some(l => /below the 30\+/.test(l)));
  assert.ok(report.limitations.some(l => /No unassisted baseline/.test(l)));
  assert.equal(report.pairs[0].sampleId, "S-01");
});

test("practice round uses anonymized shuffled samples and independent, validated submissions", () => {
  const round = createPracticeRound(consistencyScenarios, 12345, NOW);
  assert.equal(round.samples.length, consistencyScenarios.length);
  assert.deepEqual(round.samples.map(s => s.sampleId), ["S-01", "S-02", "S-03", "S-04", "S-05", "S-06"]);
  assert.deepEqual(new Set(round.samples.map(s => s.scenarioId)).size, consistencyScenarios.length);
  assert.deepEqual(createPracticeRound(consistencyScenarios, 12345, NOW).samples, round.samples, "deterministic for a seed");
  const ratings = Object.fromEntries(round.samples.map((s, i) => [s.sampleId, String(i % 4)]));
  assert.throws(() => submitPracticeRatings(round, "A", "R-1", { ...ratings, "S-01": "5" }), /0–3/);
  const afterA = submitPracticeRatings(round, "A", "R-1", ratings, NOW);
  assert.equal(practiceRoundComplete(afterA), false);
  assert.deepEqual(practicePairs(afterA), [], "no pairs revealed before both submit");
  assert.throws(() => submitPracticeRatings(afterA, "A", "R-9", ratings), /already submitted/);
  assert.throws(() => submitPracticeRatings(afterA, "B", "r-1", ratings), /distinct rater code/);
  const done = submitPracticeRatings(afterA, "B", "R-2", ratings, NOW);
  assert.equal(practiceRoundComplete(done), true);
  assert.equal(computeAgreement(practicePairs(done)).value, 1);
  assert.equal(round.submissions.A, undefined, "original round object not mutated");
});

// ---- Conflicts -----------------------------------------------------------

function conflictedState() {
  const item = makeCase();
  const state = { ...emptyState(), cases: [item] };
  syncToLocalReplica(state, item.id, NOW);
  item.declaration.tasks = "Local edit";
  item.revision += 1;
  item.syncState = "pending";
  editLocalReplicaForDemo(state, item.id, NOW);
  assert.equal(syncToLocalReplica(state, item.id, NOW), "conflict");
  return { state, item };
}

test("conflict diff shows both versions field by field", () => {
  const { state, item } = conflictedState();
  const row = conflictDiff(item, state.demoReplica[item.id].caseData).find(r => r.label === "Tasks described");
  assert.equal(row.differs, true);
  assert.equal(row.local, "Local edit");
  assert.match(row.remote, /Synthetic second-copy edit/);
  assert.deepEqual(syncQueue(state).map(c => c.id), [item.id]);
});

test("resolving a conflict either way archives the version that was not kept", () => {
  const keepLocal = conflictedState();
  resolveLocalReplicaConflict(keepLocal.state, keepLocal.item.id, "local", NOW);
  assert.equal(keepLocal.state.cases[0].declaration.tasks, "Local edit");
  assert.equal(keepLocal.state.conflictArchive.length, 1);
  assert.equal(keepLocal.state.conflictArchive[0].side, "remote");
  assert.match(keepLocal.state.conflictArchive[0].caseData.declaration.tasks, /second-copy/);

  const useRemote = conflictedState();
  resolveLocalReplicaConflict(useRemote.state, useRemote.item.id, "remote", NOW);
  assert.match(useRemote.state.cases[0].declaration.tasks, /second-copy/);
  assert.equal(useRemote.state.conflictArchive[0].side, "local");
  assert.equal(useRemote.state.conflictArchive[0].caseData.declaration.tasks, "Local edit");
  assert.equal(useRemote.state.cases[0].conflict, undefined);
});

test("keep-both conflict resolution keeps the local case and adds the second copy as a new case", () => {
  const { state, item } = conflictedState();
  assert.throws(() => resolveLocalReplicaConflict(state, item.id, "both", NOW), /new unique case ID/);
  resolveLocalReplicaConflict(state, item.id, "both", NOW, { copyId: "RPL-BOTH" });
  assert.equal(state.cases.length, 2);
  assert.equal(state.cases[0].declaration.tasks, "Local edit");
  assert.equal(state.cases[0].syncState, "synced_demo");
  const copy = state.cases.find(c => c.id === "RPL-BOTH");
  assert.match(copy.declaration.tasks, /second-copy/);
  assert.equal(copy.conflictCopyOf.caseId, item.id);
  assert.equal(copy.syncState, "pending");
  assert.throws(() => resolveLocalReplicaConflict(state, item.id, "local", NOW), /no pending conflict/);
});
