// JSON export/import of single cases, with schema validation and preview.
import { RATING_VALUES } from "./scoring.js";

export const CASE_FORMAT = "kaushal-setu-case";
export const CASE_FORMAT_VERSION = 1;
export const EXPORT_WARNING = "SYNTHETIC / DEMO PROTOTYPE DATA. Not an official NCVET/NSQF record, not a certificate, not encrypted. Do not use for real worker records.";
const CASE_ID_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,39}$/;
const REVIEW_OUTCOMES = ["recommend_review", "request_more_evidence"];

export function exportCase(state, caseId, now = new Date().toISOString()) {
  const item = state.cases.find(record => record.id === caseId);
  if (!item) throw new Error(`Assessment case ${caseId} was not found.`);
  const { conflict, ...record } = structuredClone(item);
  return {
    format: CASE_FORMAT,
    formatVersion: CASE_FORMAT_VERSION,
    warning: EXPORT_WARNING,
    synthetic: true,
    exportedAt: now,
    case: record,
    audit: state.audit.filter(entry => entry.caseId === caseId).map(entry => ({ ...entry }))
  };
}

function isString(value, max = 4000) {
  return typeof value === "string" && value.length <= max;
}

function validateRecord(record, errors, warnings) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    errors.push('"case" must be an object.');
    return null;
  }
  if (!CASE_ID_PATTERN.test(record.id || "")) errors.push('"case.id" must be 3–40 uppercase letters, digits or dashes.');
  if (!isString(record.trade, 120) || !record.trade.trim()) errors.push('"case.trade" is required.');
  const declaration = record.declaration;
  if (!declaration || typeof declaration !== "object") errors.push('"case.declaration" is required.');
  else {
    if (!isString(declaration.tasks) || !declaration.tasks.trim()) errors.push('"case.declaration.tasks" is required text.');
    for (const field of ["experience", "tools", "evidence"]) {
      if (declaration[field] !== undefined && !isString(declaration[field])) errors.push(`"case.declaration.${field}" must be text.`);
    }
  }
  if (record.consent?.declaration !== true) errors.push('"case.consent.declaration" must be true — a case cannot be imported without recorded consent.');
  if (record.consent && declaration?.evidence && record.consent.evidence !== true) {
    errors.push("Evidence notes are present without evidence consent.");
  }
  if (record.confirmedPackId !== null && record.confirmedPackId !== undefined && !isString(record.confirmedPackId, 80)) {
    errors.push('"case.confirmedPackId" must be text or null.');
  }
  const scores = record.scores ?? {};
  if (typeof scores !== "object" || Array.isArray(scores)) errors.push('"case.scores" must be an object.');
  else {
    for (const [criterionId, score] of Object.entries(scores)) {
      if (!score || !RATING_VALUES.includes(score.rating)) errors.push(`Score for "${criterionId}" has an invalid rating.`);
      else if (score.note !== undefined && !isString(score.note)) errors.push(`Score note for "${criterionId}" must be text.`);
    }
  }
  if (record.review) {
    if (!REVIEW_OUTCOMES.includes(record.review.outcome)) errors.push('"case.review.outcome" is not a recognized next step.');
    if (!isString(record.review.assessor, 120)) errors.push('"case.review.assessor" must be text.');
    warnings.push("The imported assessor review is shown for reference; it was recorded elsewhere and is not re-verified here.");
  }
  if (errors.length) return null;
  return {
    id: record.id,
    trade: record.trade.trim(),
    consent: {
      declaration: true,
      evidence: record.consent.evidence === true,
      recordedAt: isString(record.consent.recordedAt, 40) ? record.consent.recordedAt : null,
      version: isString(record.consent.version, 60) ? record.consent.version : "unknown"
    },
    declaration: {
      experience: declaration.experience || "",
      tasks: declaration.tasks.trim(),
      tools: declaration.tools || "",
      evidence: declaration.evidence || ""
    },
    matches: Array.isArray(record.matches) ? record.matches.filter(match => match && isString(match.packId, 80)) : [],
    confirmedPackId: record.confirmedPackId || null,
    scores: Object.fromEntries(Object.entries(scores).map(([criterionId, score]) => [criterionId, {
      rating: score.rating,
      note: score.note || "",
      evidenceRef: score.note ? `criterion:${criterionId}` : null,
      assessor: isString(score.assessor, 120) ? score.assessor : "Unknown",
      timestamp: isString(score.timestamp, 40) ? score.timestamp : null
    }])),
    review: record.review ? {
      outcome: record.review.outcome,
      notes: isString(record.review.notes) ? record.review.notes : "",
      assessor: record.review.assessor,
      timestamp: isString(record.review.timestamp, 40) ? record.review.timestamp : null,
      attested: record.review.attested === true
    } : null,
    assessorName: isString(record.assessorName, 120) ? record.assessorName : undefined,
    demo: record.demo === true,
    createdAt: isString(record.createdAt, 40) ? record.createdAt : null,
    updatedAt: isString(record.updatedAt, 40) ? record.updatedAt : null
  };
}

// Validates an exported case file. Never mutates state.
// Returns { ok, errors, warnings, record, audit, idCollision }.
export function validateCaseImport(text, { existingIds = [], packIds = [] } = {}) {
  const errors = [];
  const warnings = [];
  let json;
  try {
    json = typeof text === "string" ? JSON.parse(text) : text;
  } catch (error) {
    return { ok: false, errors: [`The file is not valid JSON: ${error.message}`], warnings, record: null, audit: [], idCollision: false };
  }
  if (!json || json.format !== CASE_FORMAT) errors.push(`"format" must be "${CASE_FORMAT}".`);
  if (json?.formatVersion !== CASE_FORMAT_VERSION) errors.push(`Unsupported "formatVersion" (expected ${CASE_FORMAT_VERSION}).`);
  const record = errors.length ? null : validateRecord(json.case, errors, warnings);
  const audit = Array.isArray(json?.audit)
    ? json.audit.filter(entry => entry && isString(entry.action, 80) && isString(entry.detail ?? "", 4000)).map(entry => ({
      action: entry.action, detail: entry.detail || "", createdAt: isString(entry.createdAt, 40) ? entry.createdAt : null
    }))
    : [];
  if (json?.synthetic !== true) warnings.push("The file is not marked synthetic. This prototype must not hold real worker records.");
  const idCollision = Boolean(record && existingIds.includes(record.id));
  if (idCollision) warnings.push(`A case with ID ${record.id} already exists here. It will be imported as a new copy with a new ID; the existing case is not changed.`);
  if (record?.confirmedPackId && !packIds.includes(record.confirmedPackId)) {
    warnings.push(`The confirmed pack "${record.confirmedPackId}" is not available in this browser. Scores are kept but cannot be shown against criteria until a matching pack is imported.`);
  }
  return { ok: errors.length === 0, errors, warnings, record: errors.length ? null : record, audit, idCollision };
}

export function applyCaseImport(state, result, { newId, now = new Date().toISOString(), makeAuditId = () => crypto.randomUUID() } = {}) {
  if (!result?.ok || !result.record) throw new Error("Only a validated import can be applied.");
  const record = structuredClone(result.record);
  const originalId = record.id;
  if (state.cases.some(item => item.id === record.id)) {
    if (!newId || state.cases.some(item => item.id === newId)) throw new Error("A new unique case ID is required for a duplicate import.");
    record.id = newId;
  }
  Object.assign(record, {
    importedFrom: { originalId, importedAt: now },
    revision: 1,
    baseRemoteRevision: null,
    syncState: "pending",
    createdAt: record.createdAt || now,
    updatedAt: now
  });
  if (record.assessorName === undefined) delete record.assessorName;
  state.cases.push(record);
  for (const entry of result.audit) {
    state.audit.push({ id: makeAuditId(), caseId: record.id, action: entry.action, detail: `[imported] ${entry.detail}`, createdAt: entry.createdAt || now });
  }
  state.audit.push({
    id: makeAuditId(), caseId: record.id, action: "case_imported",
    detail: originalId === record.id ? "Imported from a JSON export." : `Imported from a JSON export of ${originalId} as a new copy.`, createdAt: now
  });
  return record;
}
