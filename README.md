# CommMed Pulse

An editorial, zero-dependency website tracking **recent updates in Community Medicine & Public Health** (`India & Global`).

## Features
- **Lead Briefing & Updates Feed** — Filterable by scope (`India` / `Global`), topic category, sort order, and live search (`/` shortcut).
- **Active Outbreak Watch** — Verified WHO Disease Outbreak News (`Nov–Dec 2026`) covering Telangana Nipah (`2026-DON634`), DRC Bundibugyo Ebola, China MERS-CoV, African Region Yellow fever, Germany mpox clade Ia, global arboviral surge, US H5N1, and Syria cVDPV1.
- **High-Impact Journal Digest** — 10 PubMed-verified 2025–2026 studies from *NEJM*, *The Lancet*, *JAMA*, *Nature Medicine*, *BMJ Global Health*, and *BMC Public Health* with exact PMIDs, DOIs, and Vancouver citations.
- **National Health Programmes of India** — 18 flagship programmes (AB PM-JAY & AAM, NTEP, UIP, NCVBDC, NACP-V → VI, NLEP, NP-NCD, NMHP/Tele-MANAS, RMNCAH+N, AMB/POSHAN 2.0, NPCBVI, NTCP/PMNDP, ABDM/eSanjeevani, NSCAEM, NPCCHH, NPHCE, NVHCP, NIDDCP) with dedicated **Objectives**, **Strategies**, dated **2024–2026 Recent Updates** tabs, and a **printable/CSV comparison table**.
- **Slide-Over Article Reader** — Structured takeaways, verified figures table, high-yield exam/policy notes, one-click citation copy, and primary source links.
- **Interactive Data Explorer (SVG Charts)** — NFHS-5 vs NFHS-6, SRS Vital Rates (2014–2024), HPV State Coverage (Nov 2026), and India vs Global TB progress.
- **Guidelines Timeline & High-Yield Quiz** — Chronological milestones (`2024–2027`) and 10 source-cited MCQs.
- **Offline-First Revision Tools** — Local bookmarks (`localStorage`), Dark Mode, custom note logger, and print-ready one-page revision sheet.

## Structure
```
index.html                  Semantic HTML5 page
styles.css                  Editorial design system (Light / Dark / Print)
app.js                      Vanilla JS UI, filters, charts, reader, quiz
data/updates.json           Single source of truth for live site content
data/pending_drafts.json    Draft candidates queued for human review
assets/                     Editorial photographs
scripts/fetch_updates.py    Stdlib fetcher (WHO DON, PubMed, PIB RSS)
.github/workflows/
  deploy-pages.yml          Auto-deploys to GitHub Pages on push to main
  weekly-check.yml          Runs weekly and opens a PR with new drafts
```

## Keeping Facts Updated
Every Monday at **03:00 UTC (08:30 AM IST)**, `.github/workflows/weekly-check.yml` runs `scripts/fetch_updates.py` against:
1. **WHO Disease Outbreak News (DON)** JSON API
2. **PubMed E-utilities** (`community medicine`, `NTEP`, `NFHS-6`, `UIP`, `SRS` in India)
3. **PIB Press Releases RSS** (health keywords)

New candidates are written to `data/pending_drafts.json` and submitted via a **Pull Request**—never auto-published into `data/updates.json`—so numbers can be verified before merging. To promote a draft:
1. Verify figures against the issuing circular or publication.
2. Move/adapt the entry into `data/updates.json` under `updates[]` and update `meta.lastVerified`.
3. Commit/merge to `main` — GitHub Pages redeploys automatically.

## Local Preview
```bash
python3 -m http.server 8090
```
Open `http://localhost:8090`.

> **Note:** Opening `index.html` directly via `file://` blocks `fetch('data/updates.json')` in browsers; serve it over HTTP locally or via GitHub Pages.
