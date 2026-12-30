// Case workspace frame: case header, guided stepper and "continue" action.
import { WORKFLOW_STEPS, caseProgress, stepAvailable } from "../../core/cases.js";
import { badge, caseHref, esc, formatDate } from "../html.js";

export function nextHref(item, progress) {
  return progress.next.step === "sync" ? "#/data" : caseHref(item.id, progress.next.step);
}

export function renderWorkspace(ctx, item, inner) {
  const progress = caseProgress(item, ctx.packs());
  const current = ctx.route.step;
  const steps = WORKFLOW_STEPS.map((step, index) => {
    const available = stepAvailable(step.id, progress);
    const done = progress.done[step.id];
    const state = step.id === current ? "current" : done ? "done" : "todo";
    const label = `<span class="step-index" aria-hidden="true">${done ? "✓" : index + 1}</span><span class="step-text"><span class="step-title">${esc(step.title)}</span><span class="step-state">${done ? "Done" : step.id === current ? "In view" : available ? "To do" : "Locked"}</span></span>`;
    return `<li class="step step-${state}">${available
      ? `<a href="${caseHref(item.id, step.id)}" ${step.id === current ? 'aria-current="step"' : ""}>${label}</a>`
      : `<span class="step-locked" aria-disabled="true" title="Confirm a pack match first">${label}</span>`}</li>`;
  }).join("");
  const continueTarget = nextHref(item, progress);
  const onNext = continueTarget === caseHref(item.id, current);
  return `
    <div class="workspace">
      <header class="case-header">
        <div class="case-header-main">
          <a class="back-link" href="#/cases">← All cases</a>
          <h1 class="case-title">${esc(item.id)} <span>${esc(item.trade)}</span></h1>
          <p class="case-meta">${badge(progress.statusLabel, progress.tone)} ${item.demo ? badge("Synthetic walkthrough", "amber") : ""} ${item.importedFrom ? badge(`Imported from ${item.importedFrom.originalId}`, "neutral") : ""} ${item.duplicatedFrom ? badge(`Copy of ${item.duplicatedFrom}`, "neutral") : ""}
            <span class="muted">Updated ${esc(formatDate(item.updatedAt))} · revision ${item.revision || 1}</span></p>
        </div>
        <div class="case-header-actions">
          ${onNext ? `<span class="next-hint">Next step: <strong>${esc(progress.next.label)}</strong></span>` : `<a class="button button-primary" href="${continueTarget}">${esc(progress.next.label)} →</a>`}
          <button class="button button-quiet button-small" data-action="case-export" data-case-id="${esc(item.id)}" type="button">Export JSON</button>
          <button class="button button-quiet button-small" data-action="case-duplicate" data-case-id="${esc(item.id)}" type="button">Duplicate</button>
        </div>
      </header>
      <nav class="stepper" aria-label="Assessment steps"><ol>${steps}</ol></nav>
      ${item.syncState === "conflict" ? `<div class="notice notice-danger" role="alert"><div><strong>Two versions of this case need review.</strong><p>Editing is paused. Nothing was overwritten.</p></div><a class="button button-danger button-small" href="#/data">Review conflict</a></div>` : ""}
      <div class="workspace-body">${inner}</div>
    </div>`;
}
