// Versioned local persistence with explicit error kinds.
// Local storage is NOT encrypted and is not suitable for real worker records.

export const STORAGE_KEY = "sih-rpl-demo-state-v1";
export const SCHEMA_VERSION = 2;

export class StorageError extends Error {
  constructor(kind, message, cause) {
    super(message);
    this.name = "StorageError";
    this.kind = kind; // "unavailable" | "corrupt" | "unsupported" | "quota" | "write"
    this.cause = cause;
  }
}

export const RECOVERY_GUIDANCE = {
  unavailable: "Browser storage is blocked (private mode, disabled site data, or a storage policy). The app can be viewed, but nothing will be kept after you close the tab. Allow site data for this page, or use a normal browser window.",
  corrupt: "Saved data could not be read. Download the raw backup first, then reset local data to start again. The raw data has not been changed.",
  unsupported: "Saved data was written by a newer version of this prototype. Download the raw backup and open it with the matching version, or reset local data.",
  quota: "Browser storage is full. Export cases you need, delete old cases or imported packs, then try saving again. The last change was NOT saved.",
  write: "The browser refused to save. Export cases you need and check browser storage settings. The last change was NOT saved."
};

export function emptyState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    cases: [],
    activeCaseId: null,
    audit: [],
    demoReplica: {},
    conflictArchive: [],
    importedPacks: [],
    consistencyRound: null
  };
}

// v1 (no schemaVersion) → v2. Adds conflict archive and imported packs; keeps
// every existing case, audit entry and replica copy.
export function migrateState(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new StorageError("corrupt", "Saved data is not an object.");
  }
  const version = raw.schemaVersion ?? 1;
  if (!Number.isInteger(version) || version < 1) throw new StorageError("corrupt", "Saved data has an invalid schema version.");
  if (version > SCHEMA_VERSION) {
    throw new StorageError("unsupported", `Saved data uses schema v${version}; this app supports up to v${SCHEMA_VERSION}.`);
  }
  if (!Array.isArray(raw.cases) || !Array.isArray(raw.audit)) {
    throw new StorageError("corrupt", "Saved data is missing its case or audit lists.");
  }
  const state = { ...emptyState(), ...raw, schemaVersion: SCHEMA_VERSION };
  if (version === 1) {
    // v1 practice rounds used a different shape; drop them rather than misread them.
    state.consistencyRound = null;
  }
  state.demoReplica = state.demoReplica && typeof state.demoReplica === "object" ? state.demoReplica : {};
  state.conflictArchive = Array.isArray(state.conflictArchive) ? state.conflictArchive : [];
  state.importedPacks = Array.isArray(state.importedPacks) ? state.importedPacks : [];
  state.cases = state.cases.filter(item => item && typeof item.id === "string").map(item => ({
    scores: {}, matches: [], review: null, revision: 1, syncState: "pending", ...item
  }));
  return { state, migrated: version !== SCHEMA_VERSION };
}

export function loadState(backend) {
  let stored;
  try {
    if (!backend) throw new Error("No storage backend.");
    stored = backend.getItem(STORAGE_KEY);
  } catch (error) {
    throw new StorageError("unavailable", `Browser storage is unavailable: ${error.message}`, error);
  }
  if (stored === null || stored === undefined) return { state: emptyState(), status: "empty" };
  let parsed;
  try {
    parsed = JSON.parse(stored);
  } catch (error) {
    throw new StorageError("corrupt", `Saved data is not valid JSON: ${error.message}`, error);
  }
  const { state, migrated } = migrateState(parsed);
  return { state, status: migrated ? "migrated" : "loaded" };
}

export function isQuotaError(error) {
  return Boolean(error) && (
    error.name === "QuotaExceededError" ||
    error.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    error.code === 22 || error.code === 1014
  );
}

export function saveState(backend, state) {
  let serialized;
  try {
    serialized = JSON.stringify({ ...state, schemaVersion: SCHEMA_VERSION });
  } catch (error) {
    return { ok: false, kind: "write", message: `Could not serialize data: ${error.message}` };
  }
  try {
    backend.setItem(STORAGE_KEY, serialized);
    return { ok: true, bytes: serialized.length };
  } catch (error) {
    const kind = isQuotaError(error) ? "quota" : "write";
    return { ok: false, kind, message: RECOVERY_GUIDANCE[kind] };
  }
}

export function readRaw(backend) {
  try {
    return backend.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearState(backend) {
  try {
    backend.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
