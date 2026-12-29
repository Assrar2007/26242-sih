// SIMULATED sync to a "replica" stored in the same browser. No network request
// is ever made and nothing leaves the device. This exists only to demonstrate
// conflict detection and conflict-safe resolution.

export function syncQueue(state) {
  return state.cases.filter(item => item.syncState === "pending" || item.syncState === "conflict");
}

export function syncToLocalReplica(state, caseId, now = new Date().toISOString()) {
  const item = state.cases.find(record => record.id === caseId);
  if (!item) throw new Error(`Assessment case ${caseId} was not found.`);
  const remote = state.demoReplica[caseId];
  if (!remote) {
    state.demoReplica[caseId] = { revision: 1, caseData: structuredClone(item), updatedAt: now };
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

function archive(state, caseId, side, data, revision, now) {
  if (!Array.isArray(state.conflictArchive)) state.conflictArchive = [];
  const { conflict, ...copy } = structuredClone(data);
  state.conflictArchive.push({ caseId, side, revision, archivedAt: now, caseData: copy });
}

// Field-level differences shown side by side before the user chooses.
export function conflictDiff(local, remote) {
  const fields = [
    ["Trade", item => item.trade],
    ["Tasks described", item => item.declaration?.tasks],
    ["Tools / materials", item => item.declaration?.tools],
    ["Evidence notes", item => item.declaration?.evidence],
    ["Confirmed pack", item => item.confirmedPackId || "None"],
    ["Ratings recorded", item => String(Object.keys(item.scores || {}).length)],
    ["Assessor review", item => item.review ? `${item.review.outcome} by ${item.review.assessor}` : "None"]
  ];
  return fields.map(([label, read]) => {
    const a = read(local) ?? "";
    const b = read(remote) ?? "";
    return { label, local: a, remote: b, differs: a !== b };
  });
}

// choice: "local" | "remote" | "both".
// The version that is not kept as the live case is ALWAYS preserved — either
// in state.conflictArchive ("local"/"remote") or as a separate case ("both").
export function resolveLocalReplicaConflict(state, caseId, choice, now = new Date().toISOString(), { copyId } = {}) {
  const item = state.cases.find(record => record.id === caseId);
  const remote = state.demoReplica[caseId];
  if (!item || !remote || item.syncState !== "conflict") {
    throw new Error("There is no pending conflict for this assessment case.");
  }
  if (!["local", "remote", "both"].includes(choice)) throw new Error(`Unsupported conflict choice: ${choice}`);
  const revision = Math.max(item.revision || 0, remote.revision) + 1;

  if (choice === "remote") {
    archive(state, caseId, "local", item, item.revision, now);
    const remoteData = structuredClone(remote.caseData);
    remote.revision = revision;
    remote.updatedAt = now;
    remoteData.revision = revision;
    remoteData.baseRemoteRevision = revision;
    remoteData.syncState = "synced_demo";
    remoteData.updatedAt = now;
    delete remoteData.conflict;
    remote.caseData = structuredClone(remoteData);
    const index = state.cases.findIndex(record => record.id === caseId);
    state.cases[index] = { ...remoteData, baseRemoteRevision: revision, syncState: "synced_demo", updatedAt: now };
    return state.cases[index];
  }

  if (choice === "both") {
    if (!copyId || state.cases.some(record => record.id === copyId)) throw new Error("A new unique case ID is required to keep both versions.");
    const copy = structuredClone(remote.caseData);
    Object.assign(copy, {
      id: copyId, duplicatedFrom: caseId, conflictCopyOf: { caseId, remoteRevision: remote.revision },
      revision: 1, baseRemoteRevision: null, syncState: "pending", review: null, createdAt: now, updatedAt: now
    });
    delete copy.conflict;
    state.cases.push(copy);
  } else {
    archive(state, caseId, "remote", remote.caseData, remote.revision, now);
  }

  remote.revision = revision;
  item.revision = revision;
  item.baseRemoteRevision = revision;
  item.syncState = "synced_demo";
  item.updatedAt = now;
  delete item.conflict;
  remote.caseData = structuredClone(item);
  remote.updatedAt = now;
  return item;
}
