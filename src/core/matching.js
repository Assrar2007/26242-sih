// Deterministic, explainable phrase matching between a worker declaration and
// qualification packs. The output is a qualitative signal, never a probability.

export const SIGNALS = {
  low: { label: "Low", description: "No indicative phrases matched." },
  possible: { label: "Possible", description: "One indicative phrase matched." },
  strong: { label: "Several phrases", description: "Two or more indicative phrases matched." }
};

export const FIELD_LABELS = { trade: "Trade area", tasks: "Tasks described", tools: "Tools / materials" };

export function signalFor(count) {
  return count === 0 ? "low" : count === 1 ? "possible" : "strong";
}

// Split free text into phrases on line breaks and common separators so that
// multi-line or comma-separated task descriptions are handled consistently.
export function splitPhrases(text) {
  return String(text ?? "")
    .split(/[\n\r,;.!?]+/)
    .map(part => part.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Whole-word match with an optional plural ending ("brick" matches "bricks",
// not "brickyard"; "lay" never matches "laying").
export function keywordPattern(keyword) {
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(keyword.toLocaleLowerCase())}(?:e?s)?(?=$|[^\\p{L}\\p{N}])`, "u");
}

function normalizeInput(input) {
  if (typeof input === "string") return { tasks: input };
  return input && typeof input === "object" ? input : {};
}

export function matchPacks(input, packs) {
  const fields = normalizeInput(input);
  const phrases = Object.entries(fields).flatMap(([field, text]) =>
    splitPhrases(text).map(phrase => ({ field, phrase, lower: phrase.toLocaleLowerCase() })));
  return packs
    .map((pack, order) => {
      const matchedPhrases = [];
      const unmatchedPhrases = [];
      const evidence = [];
      const seen = new Set();
      for (const keyword of pack.keywords || []) {
        const key = keyword.toLocaleLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const pattern = keywordPattern(keyword);
        const hits = phrases.filter(entry => pattern.test(entry.lower));
        if (hits.length) {
          matchedPhrases.push(keyword);
          evidence.push({ keyword, sources: hits.map(hit => ({ field: hit.field, phrase: hit.phrase })) });
        } else {
          unmatchedPhrases.push(keyword);
        }
      }
      return {
        packId: pack.id,
        matchedPhrases,
        unmatchedPhrases,
        evidence,
        strength: signalFor(matchedPhrases.length),
        order
      };
    })
    .sort((a, b) => b.matchedPhrases.length - a.matchedPhrases.length || a.order - b.order)
    .map(({ order, ...result }) => result);
}

export function declarationMatchInput(caseItem) {
  return {
    trade: caseItem.trade || "",
    tasks: caseItem.declaration?.tasks || "",
    tools: caseItem.declaration?.tools || ""
  };
}

// ---------------------------------------------------------------------------
// Qualification-pack file import (schema-validated, always marked unverified)

export const PACK_FORMAT = "kaushal-setu-pack";
export const PACK_FORMAT_VERSION = 1;
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,79}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function nonEmptyString(value, max = 300) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

function validatePack(raw, index, errors) {
  const where = `Pack ${index + 1}`;
  if (!raw || typeof raw !== "object") {
    errors.push(`${where}: must be an object.`);
    return null;
  }
  if (!ID_PATTERN.test(raw.id || "")) errors.push(`${where}: "id" must be lowercase letters, digits and dashes (2–80 chars).`);
  for (const field of ["title", "sector", "level", "source", "version"]) {
    if (!nonEmptyString(raw[field])) errors.push(`${where}: "${field}" is required text.`);
  }
  if (!DATE_PATTERN.test(raw.effectiveDate || "") || Number.isNaN(Date.parse(raw.effectiveDate))) {
    errors.push(`${where}: "effectiveDate" must be a YYYY-MM-DD date.`);
  }
  if (!nonEmptyString(raw.reviewStatus, 60)) errors.push(`${where}: "reviewStatus" is required (it will be recorded but the pack is still marked unverified).`);
  if (!Array.isArray(raw.keywords) || raw.keywords.length === 0 || !raw.keywords.every(k => nonEmptyString(k, 60))) {
    errors.push(`${where}: "keywords" must be a non-empty list of short phrases.`);
  }
  if (!Array.isArray(raw.units) || raw.units.length === 0) {
    errors.push(`${where}: "units" must be a non-empty list.`);
    return null;
  }
  const criterionIds = new Set();
  const units = raw.units.map((unit, u) => {
    const uw = `${where}, unit ${u + 1}`;
    if (!unit || typeof unit !== "object") { errors.push(`${uw}: must be an object.`); return null; }
    if (!ID_PATTERN.test(unit.id || "")) errors.push(`${uw}: "id" is invalid.`);
    if (!nonEmptyString(unit.title)) errors.push(`${uw}: "title" is required.`);
    if (!Array.isArray(unit.criteria) || unit.criteria.length === 0) { errors.push(`${uw}: "criteria" must be a non-empty list.`); return null; }
    const criteria = unit.criteria.map((criterion, c) => {
      const cw = `${uw}, criterion ${c + 1}`;
      if (!criterion || typeof criterion !== "object") { errors.push(`${cw}: must be an object.`); return null; }
      if (!ID_PATTERN.test(criterion.id || "")) errors.push(`${cw}: "id" is invalid.`);
      else if (criterionIds.has(criterion.id)) errors.push(`${cw}: duplicate criterion id "${criterion.id}".`);
      criterionIds.add(criterion.id);
      if (!nonEmptyString(criterion.description, 500)) errors.push(`${cw}: "description" is required.`);
      const indicators = Array.isArray(criterion.indicators) ? criterion.indicators : [];
      if (!indicators.every(i => nonEmptyString(i, 300))) errors.push(`${cw}: "indicators" must be a list of text.`);
      return { id: criterion.id, description: String(criterion.description || "").trim(), indicators: indicators.map(String) };
    });
    return { id: unit.id, title: String(unit.title || "").trim(), criteria };
  });
  return {
    id: raw.id,
    title: String(raw.title || "").trim(),
    sector: String(raw.sector || "").trim(),
    level: String(raw.level || "").trim(),
    source: String(raw.source || "").trim(),
    version: String(raw.version || "").trim(),
    effectiveDate: raw.effectiveDate,
    claimedReviewStatus: String(raw.reviewStatus || "").trim(),
    reviewStatus: "unverified",
    builtIn: false,
    description: nonEmptyString(raw.description, 1000) ? raw.description.trim() : "Imported pack. Not reviewed by an authorized person in this app.",
    keywords: (raw.keywords || []).map(k => String(k).trim()),
    units
  };
}

// Returns { ok, errors, packs }. Imported packs are always reviewStatus
// "unverified" regardless of what the file claims.
export function validatePackFile(text, existingPackIds = [], now = new Date().toISOString()) {
  const errors = [];
  let json;
  try {
    json = typeof text === "string" ? JSON.parse(text) : text;
  } catch (error) {
    return { ok: false, errors: [`The file is not valid JSON: ${error.message}`], packs: [] };
  }
  if (!json || json.format !== PACK_FORMAT) errors.push(`"format" must be "${PACK_FORMAT}".`);
  if (json?.formatVersion !== PACK_FORMAT_VERSION) errors.push(`"formatVersion" must be ${PACK_FORMAT_VERSION}.`);
  const rawPacks = Array.isArray(json?.packs) ? json.packs : json?.pack ? [json.pack] : [];
  if (rawPacks.length === 0) errors.push('Provide a "pack" object or a non-empty "packs" list.');
  const packs = rawPacks.map((raw, index) => validatePack(raw, index, errors)).filter(Boolean);
  const ids = new Set(existingPackIds);
  for (const pack of packs) {
    if (ids.has(pack.id)) errors.push(`Pack id "${pack.id}" already exists. Change the id or version suffix before importing.`);
    ids.add(pack.id);
    pack.importedAt = now;
  }
  return { ok: errors.length === 0, errors, packs: errors.length ? [] : packs };
}

export function packIsVerified(pack) {
  return pack?.reviewStatus === "reviewed";
}

export function packStatusLabel(pack) {
  if (!pack) return "Unknown pack";
  if (pack.reviewStatus === "illustrative") return "Synthetic · illustrative only";
  if (pack.reviewStatus === "unverified") return "Imported · unverified";
  return pack.reviewStatus;
}
