# UIU EEE Day 2026 — Live Registration Dashboard

A public, mobile-friendly dashboard for **UIU EEE Day 2026 (26 December 2026)**: the official poster, a live countdown,
total registrations, the **BDT 55K** prize pool, trimester-wise turnout (1st–12th) and registrations for each of the
seven competitions — updating automatically as the Google Sheets fill up. The design follows the poster's identity:
petrol and teal surfaces, gold event titles, orange/red energy accents.

| Section | What it shows |
|---|---|
| Event overview | Official poster, date, countdown (days · hours · minutes · seconds, Bangladesh time), total registrations, total prize pool |
| By trimester | Column chart for 1st–12th trimester, with hover/keyboard tooltips and a table view |
| By competition | Rob Kicks (Soccer Bot) · Line Follower Robot (Line Following Race) · Nano Bot Warzone (Nano Battlebot) · VLSI Champs (VLSI Design) · MATLAB: Simulate & Innovate · Circuit Master (Circuit Solving) · Frame & Focus (Mobile Photography) — teams or participants |

> **Status:** connected. `DATA_URL` in `js/config.js` points at the Apps Script web app, which publishes the total
> registrations from the *Final Registration* tab (cell I8) and, once `TRIMESTER_TABLE` is set, the trimester counts
> from the summary table in columns L:M of the same tab. Segment (competition) counts come from a "Segment | Count"
> table in columns I:J of the same tab once `COMPETITION_TABLE` is set; until then they show *Not reported yet* (see **[docs/SETUP.md](docs/SETUP.md)**). Add `?demo` to the page URL to see
> sample numbers. How the sheets stay private: **[docs/SECURITY.md](docs/SECURITY.md)**.

## How it works

```
Google Sheets (private)          Google Apps Script (yours)              Static website
┌────────────────────┐    reads   ┌───────────────────────────┐   JSON    ┌──────────────────┐
│ registration rows  │ ─────────▶ │ apps-script/Code.gs       │ ────────▶ │ index.html       │
│ names, IDs, phones │            │ counts rows → totals only │  counts   │ js/app.js polls  │
└────────────────────┘            └───────────────────────────┘   only    │ every 30 s       │
                                                                          └──────────────────┘
```

- **Privacy by design.** The sheets are never published. The script returns only counts — built by an allowlist that can carry nothing but whole numbers — so participants' personal information cannot reach the public page, not even in the browser's network tab.
- **No backend to run, no build step, no third-party requests** (the font is self-hosted). Plain HTML/CSS/JS.
- **Locked down.** A Content Security Policy lets the page load only its own files and fetch only from Google Apps Script, so injected third-party code is refused by the browser.
- **Resilient.** If a refresh fails, the last numbers stay on screen and a red banner says it is retrying; polling pauses in background tabs and backs off on errors. The last good numbers are cached for an instant repeat visit.

## Repository layout

```
index.html              page structure
css/styles.css          design system taken from the poster (petrol/teal, gold titles, orange data)
js/config.js            ← site settings: DATA_URL, event date, prize pool, competitions & official titles
js/app.js               fetching, validation, polling, countdown, charts
js/demo-data.js         made-up numbers for the labelled preview mode
assets/                 poster (+ 1200 px copy for phones), fallback, event logo, segment logos, self-hosted fonts
apps-script/Code.gs     the stats endpoint (paste into script.google.com)
tests/                  unit tests for the endpoint and config consistency
.github/workflows/      runs the tests after every push
docs/SETUP.md           step-by-step setup & troubleshooting
docs/SECURITY.md        why the sheets stay private, options compared, organiser checklist
```

## Run it locally

```bash
npm run serve        # then open http://localhost:8080  (add ?demo to force preview data)
npm test             # 25 tests; no dependencies to install (tested on Node 22)
```

## Batch Ambassador card maker

`ambassador/` is a small page (`/ambassador/` on the live site) where each batch ambassador makes their own social-media
post: upload a photo, type the name, batch and referral code, drag/zoom the photo into place and download a
PNG in either **portrait 1080 × 1350** (Instagram/Facebook feed size) or **square 1080 × 1080**. Everything is drawn on a canvas in the browser, so the photo
is never uploaded anywhere. Artwork lives in `assets/ambassador/` (event logo, background, Dept. of EEE and UIU EEC logos).

`ambassador/EEE-Day-2026-Ambassador-Card-Maker.html` is the same card maker as **one self-contained file** (fonts and
artwork built in): double-click it to make a card offline, with no server or internet. After changing anything in
`ambassador/` or `assets/ambassador/`, rebuild it with `python3 ambassador/build-standalone.py`.

## Customising

Everything on the website side is in [`js/config.js`](js/config.js): refresh interval, event start/end, prize pool, and the
competition list (official title, category name, `teams` vs `participants`, icon, order). Colours and spacing are CSS variables at the top of
[`css/styles.css`](css/styles.css). On the data side, [`apps-script/Code.gs`](apps-script/Code.gs) describes your sheets and column names.

If you add or rename a competition, change its `id` in **both** `js/config.js` and `apps-script/Code.gs` — `npm test` fails if they drift apart.

## Accessibility & performance

Semantic landmarks, skip link, keyboard-focusable chart columns with the same tooltip as hover, a table view of the chart,
WCAG AA contrast (lowest text ratio 4.98 : 1), `prefers-reduced-motion` respected, no horizontal scroll from 320 px to 1920 px.
The site itself is about 139 KB (≈ 100 KB transferred with gzip), plus 133 KB for the seven segment logos; the poster adds 123 KB on phones and 284 KB on desktop.
