export const STORAGE_KEY = "sih-rpl-demo-state-v1";

export function matchPacks(text, packs) {
  const normalized = text.toLocaleLowerCase();
  return packs.map(pack => {
    const matched = pack.keywords.filter(keyword => normalized.includes(keyword.toLocaleLowerCase()));
    return {
      packId: pack.id,
      matchedPhrases: matched,
      strength: matched.length === 0 ? "low" : matched.length === 1 ? "possible" : "strong"
    };
  }).sort((a, b) => b.matchedPhrases.length - a.matchedPhrases.length);
}

export function summarizeScores(criteria, scores) {
  const numericScores = criteria
    .map(criterion => scores[criterion.id])
    .filter(score => score && ["0", "1", "2", "3"].includes(score.rating));
  const notObserved = criteria.filter(criterion => scores[criterion.id]?.rating === "not_observed").length;
  const notApplicable = criteria.filter(criterion => scores[criterion.id]?.rating === "not_applicable").length;
  const applicable = criteria.length - notApplicable;
  const rated = numericScores.length + notObserved;
  const demonstrated = numericScores.filter(score => Number(score.rating) >= 2).length;
  const below = numericScores.filter(score => Number(score.rating) < 2).length;
  return {
    total: criteria.length,
    rated,
    applicable,
    demonstrated,
    below,
    notObserved,
    notApplicable,
    unscored: criteria.filter(criterion => !scores[criterion.id]).length,
    completion: applicable === 0 ? (criteria.length === 0 ? 0 : 100) : Math.round((rated / applicable) * 100)
  };
}

export function createRubricScore(criterionId, rating, note, assessor, timestamp) {
  const evidenceNote = note.trim();
  return {
    rating,
    note: evidenceNote,
    evidenceRef: evidenceNote ? `criterion:${criterionId}` : null,
    assessor,
    timestamp
  };
}

export function weightedCohenKappa(pairs, categories = [0, 1, 2, 3]) {
  if (pairs.length === 0) return { value: null, sampleSize: 0 };
  const weight = (a, b) => 1 - ((a - b) ** 2 / ((categories.length - 1) ** 2));
  const observed = pairs.reduce((sum, pair) => sum + weight(pair.assessorA, pair.assessorB), 0) / pairs.length;
  const countsA = categories.map(category => pairs.filter(pair => pair.assessorA === category).length / pairs.length);
  const countsB = categories.map(category => pairs.filter(pair => pair.assessorB === category).length / pairs.length);
  let expected = 0;
  categories.forEach((a, i) => {
    categories.forEach((b, j) => {
      expected += countsA[i] * countsB[j] * weight(a, b);
    });
  });
  return {
    value: expected === 1 ? null : (observed - expected) / (1 - expected),
    sampleSize: pairs.length
  };
}

export function recordConsent(formData, now = new Date().toISOString()) {
  if (!formData.consentDeclaration) {
    throw new Error("Consent is required before saving a worker declaration.");
  }
  return {
    declaration: true,
    evidence: Boolean(formData.consentEvidence),
    recordedAt: now,
    version: "prototype-consent-v1"
  };
}

export function createCaseId(randomUUID = () => crypto.randomUUID()) {
  return `RPL-${randomUUID().slice(0, 8).toUpperCase()}`;
}

export function syncToLocalReplica(state, caseId, now = new Date().toISOString()) {
  const item = state.cases.find(record => record.id === caseId);
  if (!item) throw new Error(`Assessment case ${caseId} was not found.`);
  const remote = state.demoReplica[caseId];
  if (!remote) {
    state.demoReplica[caseId] = {
      revision: 1,
      caseData: structuredClone(item),
      updatedAt: now
    };
    item.baseRemoteRevision = 1;
    item.syncState = "synced_demo";
    return "created";
  }
  if (item.baseRemoteRevision !== remote.revision) {
    item.syncState = "conflict";
    item.conflict = { localRevision: item.revision, remoteRevision: remote.revision };
    return "conflict";
  }
  remote.revision += 1;
  remote.caseData = structuredClone(item);
  remote.updatedAt = now;
  item.baseRemoteRevision = remote.revision;
  item.syncState = "synced_demo";
  delete item.conflict;
  return "updated";
}

export function editLocalReplicaForDemo(state, caseId, now = new Date().toISOString()) {
  const remote = state.demoReplica[caseId];
  if (!remote) return false;
  remote.revision += 1;
  remote.updatedAt = now;
  remote.caseData.declaration.tasks += " [Synthetic second-copy edit]";
  return true;
}

export function resolveLocalReplicaConflict(state, caseId, choice, now = new Date().toISOString()) {
  const item = state.cases.find(record => record.id === caseId);
  const remote = state.demoReplica[caseId];
  if (!item || !remote || item.syncState !== "conflict") {
    throw new Error("There is no pending conflict for this assessment case.");
  }
  if (choice === "remote") {
    const remoteData = structuredClone(remote.caseData);
    const revision = Math.max(item.revision || 0, remote.revision) + 1;
    remote.revision = revision;
    remote.updatedAt = now;
    remoteData.revision = revision;
    remoteData.baseRemoteRevision = revision;
    remoteData.syncState = "synced_demo";
    remoteData.updatedAt = now;
    remote.caseData = structuredClone(remoteData);
    const index = state.cases.findIndex(record => record.id === caseId);
    state.cases[index] = {
      ...remoteData,
      baseRemoteRevision: revision,
      syncState: "synced_demo",
      updatedAt: now
    };
    return state.cases[index];
  }
  if (choice !== "local") throw new Error(`Unsupported conflict choice: ${choice}`);
  const revision = Math.max(item.revision || 0, remote.revision) + 1;
  remote.revision = revision;
  item.revision = revision;
  item.baseRemoteRevision = revision;
  item.syncState = "synced_demo";
  item.updatedAt = now;
  remote.caseData = structuredClone(item);
  remote.updatedAt = now;
  delete item.conflict;
  return item;
}

export function deleteLocalCase(state, caseId) {
  const exists = state.cases.some(item => item.id === caseId);
  if (!exists) return false;
  state.cases = state.cases.filter(item => item.id !== caseId);
  delete state.demoReplica[caseId];
  state.audit = state.audit.filter(entry => entry.caseId !== caseId);
  if (state.activeCaseId === caseId) state.activeCaseId = state.cases[0]?.id || null;
  return true;
}
