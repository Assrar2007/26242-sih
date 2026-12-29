# Kaushal Setu — SIH problem 26242 prototype

Kaushal Setu is a dependency-free, offline-capable web prototype for an assessor-led Recognition of Prior Learning (RPL) workflow. It demonstrates how a worker's practical experience can be documented, matched to illustrative task criteria, reviewed by an assessor, and summarized without automating a certification decision.

The SIH screenshot identifies problem **26242**, “AI-Assisted Skill Assessment Tool for Recognition of Prior Learning (RPL),” under the Ministry of Skill Development and Entrepreneurship. Its listed **Space Technology** theme appears inconsistent with the RPL title and description. This prototype treats the problem ID and supplied RPL description as its requirements; the theme discrepancy is not resolved here.

> **Prototype only.** This is not an official NCVET/NSQF assessment or certification platform. Do not enter real worker data.

## Run locally

Requires Node.js 18 or later. No package installation is needed.

```powershell
npm test
npm start
```

Open `http://localhost:4173` in a browser. The included development server uses only Node built-ins; use a static web server of your choice for deployment. Service-worker caching requires `localhost` or HTTPS. After the first successful load, the app shell can be opened offline. Case data is saved to this browser's local storage.

## Demo journey

1. Start an assessment and enter a trade, work tasks, tools, and optional evidence notes.
2. Record consent for the declaration; evidence notes have a separate optional consent.
3. Review phrase-based pack suggestions, supporting phrases, uncertainty, source, and version.
4. Confirm or correct the match.
5. Record criterion ratings and optional assessor evidence notes.
6. Review demonstrated competencies, gaps, unobserved criteria, and uncertainty.
7. Record an assessor recommendation or request more evidence. The form does not issue a certification.
8. Visit the offline & sync view to inspect local save status and try the explicitly simulated conflict workflow.

From the overview, choose **Try synthetic walkthrough** to create a clearly labeled fictitious record for demonstration.

## Architecture

- `index.html`, `styles.css`: accessible responsive app shell and UI.
- `src/main.js`: intake, mapping, rubric, review, local persistence, audit history, and simulated sync flow.
- `src/domain.js`: explainable keyword matching, deterministic rubric summary, consent validation, and weighted Cohen's kappa.
- `src/data.js`: synthetic qualification-pack examples, rubric scale, and labeled paired ratings.
- `sw.js`: cache-first app shell and offline navigation fallback.
- `tests/domain.test.js`: focused tests using Node's built-in test runner.

The UI is language-ready in structure but only English text is implemented and reviewed. The demo uses no external service or AI model: pack suggestions are phrase matching, rubric summaries are deterministic, and assessor judgement remains human.

## Data provenance and trade configuration

There is no verified public qualification-pack data in this repository. The masonry-helper and kitchen-helper packs in `src/data.js` are **synthetic illustrative fixtures**, including their level labels, criteria, indicators, and version stamps. They must not be represented as official NSQF/NCVET qualifications. To configure trades, update `qualificationPacks` with properly sourced, versioned, and permitted data and review the criteria before use.

Matching returns all candidates, matched phrases, and a qualitative signal (`low`, `possible`, or `strong`). That signal is not a calibrated probability or an AI confidence score. Worker/facilitator confirmation is required, and corrections are recorded in a local audit trail.

## Offline behavior, privacy, and sync

- The service worker caches the static app shell and reference fixtures after the app's first successful load over localhost/HTTPS.
- Case data, consent, scores, and notes persist in browser local storage and remain available after refresh in that browser.
- Local storage is **not encrypted at rest**. It is not a backup or a secure shared-user store. No real personal or sensitive records should be entered.
- Declaration consent is required before saving. Optional evidence notes require separate consent. No media capture or upload is implemented.
- A user can delete a case and its associated local notes from assessor review.
- Sync status is explicit. The “demo sync” only copies to a simulated replica stored in the same browser; it does not make a network request or move data across devices.
- The conflict demonstration creates a synthetic second-copy edit. A detected mismatch shows both versions and requires an explicit choice; it never silently overwrites.
- No production authentication or role-based access is implemented. The assessor view is a demonstration, not an authenticated role.

For a real deployment, add an authenticated backend, server-side authorization, an encrypted transport and storage design, retention/deletion enforcement, reviewed consent text, and a tested conflict-safe synchronization protocol.

## Assessor consistency example

The scoring-quality view reports **quadratic weighted Cohen's kappa** for two raters on an ordinal 0–3 scale. It includes eight fabricated example pairs and a sequential practice round where a second assessor rates the same four synthetic scenarios while the first ratings are hidden. The round is stored locally and does not authenticate assessors or guarantee real-world blinding. These exercises demonstrate a reporting method only; they are not evidence of actual assessor consistency or rubric impact. There is no paired unassisted baseline, so no improvement claim is made. A real evaluation needs a sufficiently sized, authorized and representative sample with independently assigned raters and a documented protocol.

## Limitations

- English only; no reviewed translations.
- Synthetic pack data only; no public qualification source has been verified.
- No model-based AI, media analysis, audio transcription, or file upload.
- No remote API, production sync, cross-device transfer, encrypted local storage, authentication, or deployment backend.
- Offline persistence depends on the browser's local storage and service-worker support; clearing browser data removes local cases.
- The assessor recommendation is not a certification decision.
