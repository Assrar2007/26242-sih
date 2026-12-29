// Rubric scoring and review-readiness. Nothing here decides pass/fail.

export const NUMERIC_RATINGS = ["0", "1", "2", "3"];
export const RATING_VALUES = [...NUMERIC_RATINGS, "not_observed", "not_applicable"];
export const DEMONSTRATED_THRESHOLD = 2;

export function allCriteria(pack) {
  return pack ? pack.units.flatMap(unit => unit.criteria) : [];
}

export function summarizeScores(criteria, scores) {
  const numericScores = criteria
    .map(criterion => scores[criterion.id])
    .filter(score => score && NUMERIC_RATINGS.includes(score.rating));
  const notObserved = criteria.filter(criterion => scores[criterion.id]?.rating === "not_observed").length;
  const notApplicable = criteria.filter(criterion => scores[criterion.id]?.rating === "not_applicable").length;
  const applicable = criteria.length - notApplicable;
  const rated = numericScores.length + notObserved;
  const demonstrated = numericScores.filter(score => Number(score.rating) >= DEMONSTRATED_THRESHOLD).length;
  const below = numericScores.filter(score => Number(score.rating) < DEMONSTRATED_THRESHOLD).length;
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
  const evidenceNote = String(note ?? "").trim();
  return {
    rating,
    note: evidenceNote,
    evidenceRef: evidenceNote ? `criterion:${criterionId}` : null,
    assessor,
    timestamp
  };
}

// Groups every criterion of a pack by what the assessor still needs to see.
// "Missing evidence" = a numeric rating with no observation note.
export function reviewReadiness(pack, scores = {}) {
  const groups = { missingScore: [], missingEvidence: [], demonstrated: [], gaps: [], notObserved: [], notApplicable: [] };
  const criteria = pack ? pack.units.flatMap(unit => unit.criteria.map(criterion => ({ ...criterion, unitId: unit.id, unitTitle: unit.title }))) : [];
  for (const criterion of criteria) {
    const score = scores[criterion.id];
    if (!score?.rating) { groups.missingScore.push(criterion); continue; }
    if (score.rating === "not_observed") { groups.notObserved.push(criterion); continue; }
    if (score.rating === "not_applicable") { groups.notApplicable.push(criterion); continue; }
    if (Number(score.rating) >= DEMONSTRATED_THRESHOLD) groups.demonstrated.push(criterion);
    else groups.gaps.push(criterion);
    if (!score.note) groups.missingEvidence.push(criterion);
  }
  const blockers = [];
  if (groups.missingScore.length) blockers.push(`${groups.missingScore.length} ${groups.missingScore.length === 1 ? "criterion has" : "criteria have"} no rating yet.`);
  if (groups.missingEvidence.length) blockers.push(`${groups.missingEvidence.length} rated ${groups.missingEvidence.length === 1 ? "criterion has" : "criteria have"} no evidence note.`);
  return {
    ...groups,
    total: criteria.length,
    blockers,
    // Completeness gate for recording a "recommend further review" step.
    // This is a documentation check, not a competence decision.
    readyForRecommendation: criteria.length > 0 && blockers.length === 0
  };
}
