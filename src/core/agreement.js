// Inter-rater agreement for paired ordinal ratings (0–3).

export const AGREEMENT_METRICS = {
  quadratic_kappa: { label: "Quadratic weighted Cohen's kappa", short: "κ (quadratic)" },
  linear_kappa: { label: "Linear weighted Cohen's kappa", short: "κ (linear)" },
  exact_agreement: { label: "Exact percent agreement", short: "% exact" }
};

export const MIN_RECOMMENDED_SAMPLE = 30;

export function weightedCohenKappa(pairs, categories = [0, 1, 2, 3], { weights = "quadratic" } = {}) {
  if (pairs.length === 0) return { value: null, sampleSize: 0 };
  const span = categories.length - 1;
  const weight = weights === "linear"
    ? (a, b) => 1 - Math.abs(a - b) / span
    : (a, b) => 1 - ((a - b) ** 2 / (span ** 2));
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

export function exactAgreement(pairs) {
  if (pairs.length === 0) return { value: null, sampleSize: 0 };
  return { value: pairs.filter(pair => pair.assessorA === pair.assessorB).length / pairs.length, sampleSize: pairs.length };
}

export function computeAgreement(pairs, metric = "quadratic_kappa") {
  if (metric === "linear_kappa") return weightedCohenKappa(pairs, undefined, { weights: "linear" });
  if (metric === "exact_agreement") return exactAgreement(pairs);
  if (metric !== "quadratic_kappa") throw new Error(`Unknown agreement metric: ${metric}`);
  return weightedCohenKappa(pairs);
}

export function formatAgreement(result, metric) {
  if (result.value === null) return "N/A";
  return metric === "exact_agreement" ? `${Math.round(result.value * 100)}%` : result.value.toFixed(2);
}

// ---------------------------------------------------------------------------
// Paired practice round with anonymized sample IDs and independent submissions.

function seededOrder(length, seed) {
  // Small deterministic LCG shuffle so a round's sample order is reproducible.
  const order = Array.from({ length }, (_, index) => index);
  let value = seed >>> 0 || 1;
  for (let i = length - 1; i > 0; i -= 1) {
    value = (value * 1664525 + 1013904223) >>> 0;
    const j = value % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function createPracticeRound(scenarios, seed, now = new Date().toISOString()) {
  const order = seededOrder(scenarios.length, seed);
  return {
    id: `ROUND-${String(seed).padStart(6, "0").slice(-6)}`,
    seed,
    createdAt: now,
    synthetic: true,
    samples: order.map((scenarioIndex, position) => ({
      sampleId: `S-${String(position + 1).padStart(2, "0")}`,
      scenarioId: scenarios[scenarioIndex].id
    })),
    submissions: {}
  };
}

export function submitPracticeRatings(round, slot, label, ratings, now = new Date().toISOString()) {
  if (!["A", "B"].includes(slot)) throw new Error("Rater slot must be A or B.");
  if (round.submissions[slot]) throw new Error(`Rater ${slot} has already submitted. Start a new round to re-rate.`);
  const cleanLabel = String(label || "").trim();
  if (!cleanLabel) throw new Error("Enter an anonymous rater code.");
  const other = round.submissions[slot === "A" ? "B" : "A"];
  if (other && other.label.toLocaleLowerCase() === cleanLabel.toLocaleLowerCase()) {
    throw new Error("Use a distinct rater code for the second submission.");
  }
  const clean = {};
  for (const sample of round.samples) {
    const value = Number(ratings[sample.sampleId]);
    if (!Number.isInteger(value) || value < 0 || value > 3) throw new Error(`Rate sample ${sample.sampleId} on the 0–3 scale.`);
    clean[sample.sampleId] = value;
  }
  return { ...round, submissions: { ...round.submissions, [slot]: { label: cleanLabel, ratings: clean, submittedAt: now } } };
}

export function practiceRoundComplete(round) {
  return Boolean(round?.submissions?.A && round?.submissions?.B);
}

export function practicePairs(round) {
  if (!practiceRoundComplete(round)) return [];
  return round.samples.map(sample => ({
    criterion: sample.sampleId,
    assessorA: round.submissions.A.ratings[sample.sampleId],
    assessorB: round.submissions.B.ratings[sample.sampleId]
  }));
}

export function buildConsistencyReport({ pairs, metric = "quadratic_kappa", source, synthetic, raters = ["A", "B"], now = new Date().toISOString() }) {
  const result = computeAgreement(pairs, metric);
  const limitations = [
    "Synthetic or practice data only; not evidence of real-world assessor consistency.",
    `Sample size ${result.sampleSize} is below the ${MIN_RECOMMENDED_SAMPLE}+ paired ratings typically needed for a stable estimate.`,
    "Rater identities are self-entered codes and are not authenticated.",
    "Independence relies on the raters not viewing each other's screen; a shared browser cannot guarantee blinding.",
    "No unassisted baseline exists, so no improvement claim can be made."
  ];
  if (result.sampleSize >= MIN_RECOMMENDED_SAMPLE) limitations.splice(1, 1);
  return {
    format: "kaushal-setu-consistency-report",
    formatVersion: 1,
    generatedAt: now,
    synthetic: Boolean(synthetic),
    dataLabel: synthetic ? "SYNTHETIC / PRACTICE DATA — NOT A REAL EVALUATION" : "UNLABELED DATA",
    source,
    metric,
    metricLabel: AGREEMENT_METRICS[metric]?.label,
    value: result.value,
    sampleSize: result.sampleSize,
    raters,
    scale: "Ordinal 0–3",
    pairs: pairs.map(pair => ({ sampleId: pair.criterion, raterA: pair.assessorA, raterB: pair.assessorB })),
    limitations
  };
}
