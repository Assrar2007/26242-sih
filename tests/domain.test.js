import test from "node:test";
import assert from "node:assert/strict";
import { agreementSample, qualificationPacks } from "../src/data.js";
import {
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
} from "../src/domain.js";

test("matching returns ranked candidates with the matched phrases and uncertainty label", () => {
  const matches = matchPacks("I use a trowel to lay brick and mix mortar", qualificationPacks);
  assert.equal(matches[0].packId, "synthetic-masonry-helper-v1");
  assert.deepEqual(matches[0].matchedPhrases, ["brick", "mortar", "trowel", "laying"].filter(phrase => phrase !== "laying"));
  assert.equal(matches[0].strength, "strong");
  assert.equal(matches[1].strength, "low");
});

test("rubric summary counts only numeric ratings as demonstrated or below threshold", () => {
  const summary = summarizeScores(
    [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }],
    {
      a: { rating: "3" },
      b: { rating: "1" },
      c: { rating: "not_observed" },
      d: { rating: "not_applicable" }
    }
  );
  assert.deepEqual(summary, {
    total: 4, rated: 3, applicable: 3, demonstrated: 1, below: 1,
    notObserved: 1, notApplicable: 1, unscored: 0, completion: 100
  });
});

test("consent is required and separately records optional evidence consent", () => {
  assert.throws(() => recordConsent({ consentEvidence: "on" }), /Consent is required/);
  assert.deepEqual(recordConsent({ consentDeclaration: "on" }, "2026-01-01T00:00:00.000Z"), {
    declaration: true, evidence: false, recordedAt: "2026-01-01T00:00:00.000Z",
    version: "prototype-consent-v1"
  });
});

test("case references are generated from a unique id source", () => {
  assert.equal(createCaseId(() => "12345678-abcd-efgh"), "RPL-12345678");
});

test("rubric evidence notes link to their criterion and record assessor time", () => {
  assert.deepEqual(createRubricScore("site-check", "2", "Observed hazard check.", "A. Assessor", "2026-01-01T00:00:00.000Z"), {
    rating: "2",
    note: "Observed hazard check.",
    evidenceRef: "criterion:site-check",
    assessor: "A. Assessor",
    timestamp: "2026-01-01T00:00:00.000Z"
  });
  assert.equal(createRubricScore("site-check", "not_observed", "  ", "A. Assessor", "t").evidenceRef, null);
});

test("weighted Cohen's kappa reports sample size and a bounded agreement result", () => {
  const result = weightedCohenKappa(agreementSample);
  assert.equal(result.sampleSize, 8);
  assert.ok(result.value > 0 && result.value < 1);
  assert.equal(Number(result.value.toFixed(2)), 0.75);
  assert.equal(weightedCohenKappa([{ assessorA: 0, assessorB: 0 }, { assessorA: 3, assessorB: 3 }]).value, 1);
  assert.equal(weightedCohenKappa([{ assessorA: 1, assessorB: 1 }, { assessorA: 1, assessorB: 1 }]).value, null);
  assert.deepEqual(weightedCohenKappa([]), { value: null, sampleSize: 0 });
});

test("local replica sync detects a changed second copy and requires explicit conflict resolution", () => {
  const assessment = {
    id: "CASE-1",
    revision: 1,
    syncState: "pending",
    baseRemoteRevision: null,
    declaration: { tasks: "Local declaration" }
  };
  const state = { cases: [assessment], demoReplica: {}, audit: [], activeCaseId: assessment.id };
  assert.equal(syncToLocalReplica(state, assessment.id, "2026-01-01T00:00:00.000Z"), "created");
  assessment.revision += 1;
  assessment.declaration.tasks = "New local declaration";
  assessment.syncState = "pending";
  assert.equal(editLocalReplicaForDemo(state, assessment.id, "2026-01-02T00:00:00.000Z"), true);
  assert.equal(syncToLocalReplica(state, assessment.id, "2026-01-03T00:00:00.000Z"), "conflict");
  assert.equal(assessment.declaration.tasks, "New local declaration");
  assert.equal(state.demoReplica[assessment.id].caseData.declaration.tasks, "Local declaration [Synthetic second-copy edit]");
  const resolved = resolveLocalReplicaConflict(state, assessment.id, "local", "2026-01-04T00:00:00.000Z");
  assert.equal(resolved.syncState, "synced_demo");
  assert.equal(state.demoReplica[assessment.id].caseData.declaration.tasks, "New local declaration");
  assert.equal(syncToLocalReplica(state, assessment.id, "2026-01-05T00:00:00.000Z"), "updated");
});

test("explicit remote conflict resolution uses the chosen copy", () => {
  const assessment = {
    id: "CASE-2",
    revision: 1,
    syncState: "conflict",
    declaration: { tasks: "Local" }
  };
  const state = {
    cases: [assessment],
    demoReplica: {
      "CASE-2": {
        revision: 2,
        updatedAt: "2026-01-01T00:00:00.000Z",
        caseData: { id: "CASE-2", revision: 2, declaration: { tasks: "Second copy" } }
      }
    },
    audit: [],
    activeCaseId: "CASE-2"
  };
  assert.equal(resolveLocalReplicaConflict(state, "CASE-2", "remote", "2026-01-02T00:00:00.000Z").declaration.tasks, "Second copy");
  assert.equal(state.cases[0].syncState, "synced_demo");
  assert.equal(state.cases[0].baseRemoteRevision, 3);
  assert.equal(state.demoReplica["CASE-2"].revision, 3);
});

test("deleting a case removes its local copy, replica, and audit entries", () => {
  const state = {
    cases: [{ id: "CASE-3" }],
    demoReplica: { "CASE-3": { revision: 1 } },
    audit: [{ caseId: "CASE-3" }],
    activeCaseId: "CASE-3"
  };
  assert.equal(deleteLocalCase(state, "CASE-3"), true);
  assert.deepEqual(state, { cases: [], demoReplica: {}, audit: [], activeCaseId: null });
});
