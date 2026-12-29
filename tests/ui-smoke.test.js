// Renders every view with a fake context (no DOM needed) and checks that every
// interactive hook in the markup has a handler, and that key safeguards appear.
import test from "node:test";
import assert from "node:assert/strict";
import { qualificationPacks } from "../src/data.js";
import { createCase } from "../src/core/cases.js";
import { emptyState } from "../src/core/storage.js";
import { allActions, parseRoute, views } from "../src/ui/app.js";
import { renderWorkspace } from "../src/ui/views/workspace.js";

function fakeCtx(state, route) {
  return {
    state,
    route,
    ui: { filters: { query: "", status: "all", origin: "all" }, intakeDraft: {}, qualityMetric: "quadratic_kappa" },
    env: { online: true, storage: { ok: true, persistent: true }, offline: { status: "ready", updateReady: true } },
    packs: () => [...qualificationPacks, ...state.importedPacks],
    currentCase: () => state.cases.find(item => item.id === route.caseId) || null,
    rawStorage: () => JSON.stringify(state)
  };
}

function hooks(html) {
  return [...html.matchAll(/data-(action|submit|change|input)="([^"]+)"/g)].map(match => match[2]);
}

function sampleState() {
  const state = emptyState();
  const item = createCase({ id: "RPL-UI01", packs: qualificationPacks, now: "2026-01-01T00:00:00Z", values: { trade: "Masonry", tasks: "Lay bricks\nMix mortar", tools: "trowel", consentDeclaration: true } });
  item.confirmedPackId = qualificationPacks[0].id;
  item.scores = { "site-check": { rating: "3", note: "" } };
  const conflicted = { ...structuredClone(item), id: "RPL-UI02", syncState: "conflict" };
  state.cases.push(item, conflicted);
  state.demoReplica["RPL-UI02"] = { revision: 2, caseData: structuredClone(item), updatedAt: "2026-01-01T00:00:00Z" };
  state.conflictArchive.push({ caseId: "RPL-UI01", side: "remote", revision: 1, archivedAt: "2026-01-01T00:00:00Z", caseData: structuredClone(item) });
  state.consistencyRound = null;
  return state;
}

test("routes parse to views and case steps", () => {
  assert.deepEqual(parseRoute("#/new"), { name: "intake", mode: "new" });
  assert.deepEqual(parseRoute("#/case/RPL-1/assess#criterion-x"), { name: "case", caseId: "RPL-1", step: "assess", anchor: "criterion-x" });
  assert.equal(parseRoute("#/case/RPL-1/bogus").step, "match");
  assert.equal(parseRoute("").name, "cases");
  assert.equal(parseRoute("#/data").name, "data");
});

test("every rendered button, form and input hook has a working handler", () => {
  const state = sampleState();
  const pages = [
    views.cases.render(fakeCtx(state, { name: "cases" })),
    views.cases.render(fakeCtx(emptyState(), { name: "cases" })),
    views.intake.render(fakeCtx(state, { name: "intake" })),
    views.data.render(fakeCtx(state, { name: "data" })),
    views.quality.render(fakeCtx(state, { name: "quality" }))
  ];
  for (const step of ["details", "match", "assess", "review"]) {
    const ctx = fakeCtx(state, { name: "case", caseId: "RPL-UI01", step });
    const item = ctx.currentCase();
    const inner = step === "details" ? views.intake.render(ctx, item) : views[step].render(ctx, item);
    pages.push(renderWorkspace(ctx, item, inner));
  }
  const missing = [...new Set(pages.flatMap(hooks))].filter(name => !allActions[name] && name !== "apply-update");
  assert.deepEqual(missing, []);
});

test("key screens show safeguards and the new review and matching structure", () => {
  const state = sampleState();
  const ctx = step => fakeCtx(state, { name: "case", caseId: "RPL-UI01", step });
  const match = views.match.render(ctx("match"), state.cases[0]);
  assert.match(match, /not a probability/);
  assert.match(match, /Not matched/);
  assert.match(match, /Synthetic · illustrative only/);
  assert.match(match, /Version · effective/);
  const assess = views.assess.render(ctx("assess"), state.cases[0]);
  assert.match(assess, /Completed the task correctly and safely without prompts/, "anchors visible");
  assert.match(assess, /Do not record appearance, accent, disability or demographic traits/);
  const review = views.review.render(ctx("review"), state.cases[0]);
  assert.match(review, /Documentation incomplete/);
  assert.match(review, /Rated without evidence note/);
  assert.match(review, /does not award, deny or determine a qualification/);
  assert.match(review, /name="outcome" value="recommend_review" required\s+disabled/, "recommendation gated until documentation is complete");
  const data = views.data.render(fakeCtx(state, { name: "data" }));
  assert.match(data, /no server and no cross-device sync/);
  assert.match(data, /Keep both as separate cases/);
  assert.match(data, /Conflict archive/);
  const quality = views.quality.render(fakeCtx(state, { name: "quality" }));
  assert.match(quality, /Synthetic data only/);
});

test("user-entered text is escaped in rendered views", () => {
  const state = emptyState();
  state.cases.push(createCase({ id: "RPL-XSS1", packs: qualificationPacks, values: { trade: "Masonry", tasks: "<img src=x onerror=alert(1)> bricks", consentDeclaration: true } }));
  const html = views.cases.render(fakeCtx(state, { name: "cases" }));
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x/);
});
