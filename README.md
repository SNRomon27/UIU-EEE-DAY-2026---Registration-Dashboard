# UIU EEE Day 2026 — Live Registration Dashboard

A public, mobile-friendly dashboard for **UIU EEE Day 2026 (26 December 2026)**: event poster, live countdown,
total registrations, trimester-wise turnout (1st–12th) and registrations for each of the seven competitions —
updating automatically as the Google Sheets fill up.

| Section | What it shows |
|---|---|
| Event overview | Poster, date, countdown (days · hours · minutes · seconds, Bangladesh time), total registrations |
| By trimester | Column chart for 1st–12th trimester, with hover/keyboard tooltips and a table view |
| By competition | Soccer Bot · Line Following Race · MATLAB · VLSI Design · Nano Battlebot · Mobile Photography · Circuit Design — teams or participants |

> **Status:** the site is complete and tested, but ships showing clearly-labelled **preview data** until you connect your
> Google Sheets and add the real poster. Follow **[docs/SETUP.md](docs/SETUP.md)** (~20 min).

## How it works

```
Google Sheets (private)          Google Apps Script (yours)              Static website
┌────────────────────┐  read-only ┌───────────────────────────┐   JSON    ┌──────────────────┐
│ registration rows  │ ─────────▶ │ apps-script/Code.gs       │ ────────▶ │ index.html       │
│ names, IDs, phones │            │ counts rows → totals only │  counts   │ js/app.js polls  │
└────────────────────┘            └───────────────────────────┘   only    │ every 30 s       │
                                                                          └──────────────────┘
```

- **Privacy by design.** The sheets are never published. The script returns only counts, so participants' personal information cannot reach the public page — not even in the browser's network tab.
- **No backend to run, no build step, no third-party requests** (the font is self-hosted). Plain HTML/CSS/JS.
- **Resilient.** If a refresh fails, the last numbers stay on screen and a status pill shows *Reconnecting*; polling pauses in background tabs and backs off on errors. The last good numbers are cached for an instant repeat visit.

## Repository layout

```
index.html              page structure
css/styles.css          design system (dark navy "lab bench", electric-blue data, amber accent)
js/config.js            ← site settings: DATA_URL, event date, competitions, poster path
js/app.js               fetching, validation, polling, countdown, charts
js/demo-data.js         made-up numbers for the labelled preview mode
assets/                 favicon, poster placeholder, self-hosted font  (put poster.jpg here)
apps-script/Code.gs     the stats endpoint (paste into script.google.com)
tests/                  unit tests for the endpoint and config consistency
.github/workflows/      test + GitHub Pages deployment
docs/SETUP.md           step-by-step setup & troubleshooting
```

## Run it locally

```bash
npm run serve        # then open http://localhost:8080  (add ?demo to force preview data)
npm test             # 16 tests; no dependencies to install (tested on Node 22)
```

## Customising

Everything on the website side is in [`js/config.js`](js/config.js): refresh interval, event start/end, poster path, and the
competition list (display name, `teams` vs `participants`, icon). Colours and spacing are CSS variables at the top of
[`css/styles.css`](css/styles.css). On the data side, [`apps-script/Code.gs`](apps-script/Code.gs) describes your sheets and column names.

If you add or rename a competition, change its `id` in **both** `js/config.js` and `apps-script/Code.gs` — `npm test` fails if they drift apart.

## Accessibility & performance

Semantic landmarks, skip link, keyboard-focusable chart columns with the same tooltip as hover, a table view of the chart,
WCAG AA contrast (lowest text ratio 5.8 : 1), `prefers-reduced-motion` respected, no horizontal scroll from 320 px to 1920 px.
The whole site is about 71 KB (≈ 39 KB gzipped) before the poster image.
