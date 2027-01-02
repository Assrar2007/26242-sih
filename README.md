# Kaushal Setu

An offline field workspace for assessors running Recognition of Prior Learning (RPL): record a worker's experience with consent, match it to a skill pack, rate what you observe, and hand a clear summary to a human reviewer.

Built for Smart India Hackathon, problem statement 26242: "AI-Assisted Skill Assessment Tool for Recognition of Prior Learning (RPL)" (Ministry of Skill Development and Entrepreneurship). The SIH listing files it under the Space Technology theme, which doesn't fit the RPL description; we followed the problem ID and description.

**Live demo:** https://assrar2007.github.io/26242-sih/  ·  On the Cases screen, choose **Open synthetic walkthrough** to load a labelled fictitious case.

> Prototype only. Not an official NCVET/NSQF assessment or certification platform. All skill packs and sample ratings are synthetic. Do not enter real worker data. The app never issues certificates or makes pass/fail decisions.

## Why

Many workers learn a trade on the job and have no paper to show for it. RPL assessment is meant to fix that, but it often happens at a work site with patchy connectivity, and a score is hard to trust unless you can see how it was reached. So this tool works offline, explains every suggestion it makes, and leaves the decision with the assessor.

## What you can do

- **Cases** – search and filter cases by status and origin, pick up where you left off, duplicate, export or delete a case.
- **New intake** – a three-step mobile form: trade and experience, tasks (one per line), then evidence notes and consent.
- **Pack match** – compare suggested skill packs side by side. Each suggestion shows which of the worker's phrases matched, where they came from, and which didn't match. Confirm a pack, pick another, or record that none fit.
- **Practical assessment** – rate each criterion on a six-option scale (0 to 3, plus "not observed" and "not applicable"), each with its anchor text on screen. Ratings and notes save as you go.
- **Assessor review** – see missing ratings, ratings without evidence notes, demonstrated criteria and gaps, then record notes, an attestation and a next step. The full audit trail is kept.
- **Consistency** – run a blind practice round between two raters and get weighted Cohen's kappa (quadratic or linear) or exact agreement, with an exportable report.
- **Data & offline** – check offline status, recover storage, import cases or packs, export everything, and try out the simulated sync and conflict handling.

## How it works

- Matching is rule-based, not a model. Pack keywords are matched as whole words (plurals allowed), and the result is a phrase count labelled Low, Possible or Several phrases. It is not a confidence score.
- "Recommend further review" is only available when every criterion is rated and every numeric rating has an evidence note. That is a completeness check, not a competence decision.
- State lives in `localStorage` with a schema version. Older data migrates automatically, and corrupt or newer data is never overwritten: the app offers a backup download and a reset instead.
- Imported packs are always stored as unverified. An imported case whose ID already exists comes in as a new copy.
- Sync is simulated. The "replica" is a second copy in the same browser. When both copies change, you get a field-by-field diff, and the version you don't keep goes to a conflict archive.
- `sw.js` caches the app on first load. When a new version is cached, a banner offers a reload instead of swapping silently.

Views are plain functions that return HTML strings; `src/ui/app.js` handles routing and events. Business logic in `src/core/` has no DOM code and is unit-tested.

## Tech stack

Vanilla JavaScript (ES modules) · HTML · CSS · service worker · Node's built-in test runner. No dependencies, no build step.

## Run locally

Needs Node.js 18+. Nothing to install.

```bash
npm test     # node --test
npm start    # serves on http://localhost:4173
```

Set `PORT` to use another port. The service worker needs `localhost` or HTTPS. GitHub Pages serves the repo root from `main`.

## Project layout

```
index.html, styles.css, sw.js   app shell and offline cache
src/data.js                     synthetic packs, rating scale, sample ratings
src/core/                       intake, cases, matching, scoring, agreement, storage, sync
src/ui/                         router, render helpers, one view per screen
tests/                          core, domain and UI smoke tests
tools/serve.mjs                 small static server for npm start
```

## Status and limits

- English only. The built-in masonry-helper and kitchen-helper packs are invented, not NSQF data.
- No AI model, no audio, video or image capture, and no uploads beyond small JSON files.
- No backend, login, encryption or real cross-device sync. Local storage is readable by anyone with the browser profile, and clearing site data wipes it.
- Kappa on synthetic practice data says nothing about real assessor consistency.
- A real rollout would need official pack data, authenticated users, encrypted storage, reviewed consent text and translations, and a tested sync protocol.

Ratings should describe observed actions only, never appearance, accent, disability or other personal traits.

## Author

Mohammed Assrarullah ([@Assrar2007](https://github.com/Assrar2007)), B.Tech AI & Data Science, BSA Crescent Institute, Chennai.
