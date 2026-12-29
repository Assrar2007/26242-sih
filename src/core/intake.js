// Worker intake, declaration and consent.

export const CONSENT_VERSION = "prototype-consent-v1";

export const TRADE_OPTIONS = [
  { value: "Masonry", label: "Masonry / construction" },
  { value: "Kitchen work", label: "Kitchen / food preparation" },
  { value: "Other", label: "Another trade (no suitable demo pack)" }
];

export const EXPERIENCE_OPTIONS = ["Less than 1 year", "1–3 years", "4–7 years", "8+ years"];

export const INTAKE_STEPS = [
  { id: "trade", title: "Trade & experience" },
  { id: "work", title: "Work described" },
  { id: "consent", title: "Evidence & consent" }
];

export function recordConsent(formData, now = new Date().toISOString()) {
  if (!formData.consentDeclaration) {
    throw new Error("Consent is required before saving a worker declaration.");
  }
  return {
    declaration: true,
    evidence: Boolean(formData.consentEvidence),
    recordedAt: now,
    version: CONSENT_VERSION
  };
}

// Per-step validation for the mobile intake flow. Returns a list of messages.
export function validateIntakeStep(stepId, values) {
  const errors = [];
  if (stepId === "trade") {
    if (!TRADE_OPTIONS.some(option => option.value === values.trade)) errors.push("Choose a trade area.");
  }
  if (stepId === "work") {
    const tasks = String(values.tasks || "").trim();
    if (tasks.length < 10) errors.push("Describe the work in at least a few words (10+ characters).");
    if (tasks.length > 2000) errors.push("Keep the task description under 2000 characters.");
  }
  if (stepId === "consent") {
    if (!values.consentDeclaration) errors.push("The worker's consent to save this declaration is required.");
  }
  return errors;
}

export function buildDeclaration(values) {
  return {
    experience: values.experience || "",
    tasks: String(values.tasks || "").trim(),
    tools: String(values.tools || "").trim(),
    // Evidence notes are kept only with their separate optional consent.
    evidence: values.consentEvidence ? String(values.evidence || "").trim() : ""
  };
}

export function createCaseId(randomUUID = () => crypto.randomUUID()) {
  return `RPL-${randomUUID().slice(0, 8).toUpperCase()}`;
}
