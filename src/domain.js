// Compatibility barrel: business logic now lives in focused modules under
// src/core/. Existing imports from "./domain.js" keep working.
export { STORAGE_KEY } from "./core/storage.js";
export { createCaseId, recordConsent } from "./core/intake.js";
export { matchPacks } from "./core/matching.js";
export { createRubricScore, summarizeScores } from "./core/scoring.js";
export { weightedCohenKappa } from "./core/agreement.js";
export { deleteLocalCase } from "./core/cases.js";
export { editLocalReplicaForDemo, resolveLocalReplicaConflict, syncToLocalReplica } from "./core/sync.js";
