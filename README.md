# Kaushal Setu — SIH problem 26242 prototype

Kaushal Setu is a dependency-free, offline-capable web prototype for an **assessor-led** Recognition of Prior Learning (RPL) field workflow. It shows how a worker's practical experience can be recorded with consent, matched to illustrative criteria with an explainable rule, scored against visible rating anchors, and summarized for a human assessor. It does **not** issue certificates or make pass/fail decisions.

The SIH screenshot identifies problem **26242**, “AI-Assisted Skill Assessment Tool for Recognition of Prior Learning (RPL),” under the Ministry of Skill Development and Entrepreneurship. Its listed **Space Technology** theme appears inconsistent with the RPL title and description. This prototype follows the problem ID and RPL description; the theme discrepancy is not resolved here.

> **Prototype only.** Not an official NCVET/NSQF assessment or certification platform. All packs and sample ratings are synthetic. Do not enter real worker data.

## Run locally

Requires Node.js 18+. No packages to install, no build step.

```powershell
npm test
npm start
```

Open `http://localhost:4173` (set `PORT` to change it, e.g. `$env:PORT=4180; npm start`). Service-worker caching needs `localhost` or HTTPS.

## User journey

| Screen | Route | What it does |
| --- | --- | --- |
| **Cases** | `#/cases` | Searchable list (ID, trade, task text, assessor, pack), status filter chips with counts, origin filter (created here / synthetic / imported), a “continue where you left off” card, and per-case next action, duplicate, export and delete. |
| **New intake** | `#/new` | Mobile-first three-step form: trade & experience → work described (one task per line) → evidence notes & consent. Each step is validated before moving on. |
| **Case workspace** | `#/case/<id>/<step>` | Header with status, revision and a **Continue** button that goes to the next required step, plus a four-step stepper (Declaration → Pack match → Practical assessment → Assessor review). Assessment and review stay locked until a pack is confirmed. |
| Pack match | `…/match` | Side-by-side candidate comparison: phrase signal, *why suggested* (each matched phrase with the field and line it came from), phrases *not* matched, sector/level, units and criteria preview, source, version, effective date, review status. Confirm, correct (with a confirmation if ratings would be cleared), re-run after importing packs, or record that none fit. |
| Practical assessment | `…/assess` | Criteria grouped by unit. All six rating options are shown beside each criterion with their anchor text. Each rating/note saves immediately; a side panel shows per-unit progress, missing ratings and ratings without evidence notes. |
| Assessor review | `…/review` | Documentation-readiness check, then evidence grouped as missing ratings, rated-without-note, demonstrated (2+), gaps (<2), not observed, not applicable. The assessor records notes, an attestation and a next step. “Recommend further review” is only selectable when every criterion is rated and every numeric rating has an evidence note — a completeness check, not a competence decision. Full audit timeline and a deliberate delete flow. |
| **Consistency** | `#/quality` | Paired practice round and fabricated example, with selectable metric and exportable report (see below). |
| **Data & offline** | `#/data` | Device/offline status, storage recovery, simulated replica queue and conflict resolution, case import, pack import, export-all and reset. |

Choose **Open synthetic walkthrough** on the Cases screen to create a clearly labelled fictitious case.

## Code structure

```
index.html, styles.css      App shell (top nav / mobile tab bar, status pills, banners, dialog)
sw.js                        Versioned app-shell cache with user-triggered updates
src/main.js                  Entry point — calls startApp()
src/data.js                  Synthetic packs, rating scale with anchors, labelled sample ratings
src/domain.js                Compatibility barrel re-exporting the original API
src/core/                    Pure, DOM-free business logic (all unit-tested)
  intake.js                  Consent, intake step validation, declaration, case IDs
  cases.js                   Case creation, workflow progress/next action, search & filters,
                             duplication, audit trail, deletion impact, delete
  matching.js                Phrase matching with evidence and unmatched phrases; pack-file validation
  scoring.js                 Rubric scores, summaries, review readiness
  agreement.js               Weighted kappa (quadratic/linear), exact agreement, practice rounds, reports
  portability.js             Case JSON export, validated import with preview data and duplicate-ID handling
  storage.js                 Versioned local storage, migration, typed errors, quota handling
  sync.js                    Simulated in-browser replica, conflict diff, conflict-safe resolution
src/ui/
  app.js                     State owner, hash router, event delegation, save/offline indicators, dialogs
  html.js                    Escaping and small render helpers
  views/*.js                 One module per screen: render(ctx) + action handlers
tests/                       Node built-in test runner (no dependencies)
```

Views are pure functions that return HTML strings from a context object; interactive elements use `data-action`, `data-submit`, `data-change` or `data-input` attributes handled by delegation in `app.js`. A smoke test renders every screen in Node and fails if any hook lacks a handler.

## Matching and pack provenance

- Inputs (trade, tasks, tools) are split into phrases on line breaks and `, ; . ! ?`. Each pack keyword is matched as a **whole word** with an optional plural ending (“brick” matches “bricks”, not “brickyard”; “lay” never matches “laying”). Repeated words count once. Ties keep pack order, so results are deterministic.
- Each candidate lists matched phrases with their source field and line, and the phrases that did not match. The signal is `Low` (0), `Possible` (1) or `Several phrases` (2+) — a count, **not a probability or confidence score**.
- The built-in masonry-helper and kitchen-helper packs are **synthetic illustrations** (`reviewStatus: "illustrative"`). Their levels, units and criteria are invented and must not be presented as NSQF/NCVET data.

### Pack import format

```json
{
  "format": "kaushal-setu-pack",
  "formatVersion": 1,
  "pack": {
    "id": "lowercase-id-v1",
    "title": "…", "sector": "…", "level": "…",
    "source": "Authoritative source name/URL",
    "version": "…",
    "effectiveDate": "YYYY-MM-DD",
    "reviewStatus": "whatever the source says",
    "description": "optional",
    "keywords": ["phrase", "…"],
    "units": [{ "id": "unit-id", "title": "…", "criteria": [{ "id": "criterion-id", "description": "…", "indicators": ["…"] }] }]
  }
}
```

`"packs": [ … ]` is accepted for several packs. Validation rejects missing provenance fields, invalid dates/IDs, empty units or criteria, duplicate criterion IDs and IDs that already exist. **Every imported pack is stored as `unverified`**; the file's own `reviewStatus` is kept only as `claimedReviewStatus`. The app has no way to confirm that an authorized person reviewed a pack, so it never marks one verified. Download a template from Data & offline.

## Case export / import format

```json
{
  "format": "kaushal-setu-case",
  "formatVersion": 1,
  "warning": "SYNTHETIC / DEMO PROTOTYPE DATA. Not an official NCVET/NSQF record, not a certificate, not encrypted. …",
  "synthetic": true,
  "exportedAt": "ISO timestamp",
  "case": { "id": "RPL-…", "trade": "…", "consent": { "declaration": true, "evidence": false, … },
            "declaration": { "tasks": "…", "tools": "…", "experience": "…", "evidence": "…" },
            "confirmedPackId": "…|null", "scores": { "<criterionId>": { "rating": "0|1|2|3|not_observed|not_applicable", "note": "…" } },
            "review": null, … },
  "audit": [ { "action": "…", "detail": "…", "createdAt": "…" } ]
}
```

Import validates the format, ID shape, declaration, recorded consent (evidence notes require evidence consent), ratings and review outcome, then shows a **preview** with warnings (unknown pack, file not marked synthetic, imported review not re-verified). If the ID already exists, the case is imported as a **new copy with a new ID**; existing cases are never overwritten. Unknown fields are dropped.

## Scoring consistency

- The Consistency screen reports quadratic weighted Cohen's kappa, linear weighted kappa or exact percent agreement (selectable).
- **Practice round:** six synthetic scenarios are shown only by anonymized sample ID (`S-01…`) in a seeded shuffled order. Rater A submits under an anonymous code; their ratings stay hidden until Rater B submits under a different code. The scenario mapping can be revealed afterwards.
- The bundled eight pairs are **fabricated** and labelled synthetic in data and UI.
- Reports export as JSON with metric, value, sample size, pairs, a `SYNTHETIC / PRACTICE DATA` label and listed limitations (small sample, unauthenticated raters, no guaranteed blinding, no baseline).
- No claim of improved real-world agreement is made. That would need an authorized, sufficiently sized dataset, independently assigned raters and a documented protocol.

## Offline, storage and sync

- **Offline app copy:** `sw.js` caches every app file on first load. The header pill shows *Preparing offline copy* (first load), *Offline copy ready* / *Available offline*, *unavailable* (e.g. `file://`) or *failed*. Updates do not take over silently: when a new version is cached, a banner offers **Reload now**. Bump `CACHE_VERSION` in `sw.js` when cached files change.
- **Local storage:** state is saved under `sih-rpl-demo-state-v1` with `schemaVersion: 2`. Version‑1 data (the original prototype) is migrated automatically and keeps every case. Data from a newer schema, unreadable JSON or a malformed structure is **not overwritten**: the app runs in memory, shows a recovery panel, and offers a raw backup download and a reset. Blocked storage (private mode, policies) and full storage (quota) produce explicit messages saying the change was not saved. The header shows *Saved locally HH:MM* after each successful save.
- **Not encrypted.** Local storage is readable by anyone with access to the browser profile and is cleared with site data. It is not suitable for real worker records.
- **Sync is simulated.** The “demo replica” is a second copy in the same browser. No network request is made and nothing crosses devices. The queue lists cases not yet copied. When both copies changed, the app shows a field-by-field diff and offers *keep this browser's version*, *use second copy* or *keep both as separate cases*. The version not kept is always saved to a **conflict archive** (restorable as a new case). Concurrent edits in another tab are handled the same way.
- **Delete / reset:** deleting a case lists exactly what is removed (ratings, notes, review, audit entries, replica copy, archived versions). Reset requires typing `RESET` and lists everything it clears.

## Tests

```powershell
npm test
```

`tests/domain.test.js` (original, unchanged), `tests/core.test.js` (case list search/filters, duplication, deletion impact, export/import validation and duplicate IDs, storage migration/corruption/quota, matching edge cases, pack import, review readiness, intake validation, agreement metrics and synthetic labelling, practice rounds, conflict resolution preserving both versions) and `tests/ui-smoke.test.js` (route parsing, every UI hook has a handler, safeguard text present, HTML escaping).

## Boundary between prototype and real assessment

This prototype **can**: demonstrate a consent-first intake, explainable pack suggestions, anchored scoring, evidence completeness checks, a human-recorded next step with an audit trail, local persistence and conflict-safe handling of two copies.

It **cannot and does not**: issue certificates, decide competence or pass/fail, verify assessor identity or authorization, use official NSQF/NCVET qualification data, encrypt data, sync to a server or across devices, capture or analyse audio/video/images, or provide reviewed translations. Ratings must describe observed actions only — never appearance, accent, disability or demographic traits.

A real deployment would need authoritative, permitted pack data with a review process; authenticated users and server-side authorization; encrypted transport and storage; retention and deletion enforcement; reviewed consent text and translations; a tested synchronization protocol; and an evaluation protocol before any claim about assessor consistency.

## Limitations

- English only.
- Synthetic packs only; imported packs remain unverified.
- No model-based AI, media analysis, transcription or file upload beyond small JSON imports.
- No backend, authentication, encrypted storage or real sync.
- Offline support depends on browser service-worker and local-storage support; clearing site data removes everything.
