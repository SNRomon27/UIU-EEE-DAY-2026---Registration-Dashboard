# Setup guide

Two things take the dashboard from "preview" to live: **connect the sheets** and **publish the site**.
Allow ~20 minutes. Nothing here needs a server or a paid service.
The official poster is already included (`assets/poster.jpg`).

> **Why it works this way** — and a security checklist for the sheets, forms and script — is in [SECURITY.md](SECURITY.md).

## 1 · Connect the Google Sheets

The dashboard never reads your sheets directly. A small Google Apps Script, owned by you, reads them
privately and publishes **only counts**. Your sheets stay private; names, IDs and phone numbers never reach the website.

> ⚠️ Do **not** use *File → Share → Publish to web* on the registration sheets. That would make every
> participant's row public. The script below makes it unnecessary.

### 1.1 Gather what the script needs

For each registration sheet:

- its **spreadsheet ID** — the long string in the URL: `docs.google.com/spreadsheets/d/`**`<THIS PART>`**`/edit`
- the **tab name** (or leave blank for the first tab)
- the exact **header text** of the column(s) holding the student's trimester (e.g. `Trimester`, `Member 2 Trimester`)
- optionally the header(s) of the **student ID** column(s), so a student who joins several competitions is counted once in the trimester chart

The Google account that will own the script needs at least **Viewer** access to every sheet.

### 1.2 Create the script

1. Open <https://script.google.com> → **New project** → name it `EEE Day 2026 stats`.
   Create it there, as a **standalone** project — *not* via Extensions → Apps Script inside a sheet: a script bound
   to a sheet can be edited by every editor of that sheet, and whoever edits the script controls what it publishes.
2. Replace the contents of `Code.gs` with [`apps-script/Code.gs`](../apps-script/Code.gs).
3. *(Recommended)* Project Settings (⚙) → tick **Show "appsscript.json" manifest file** → replace its contents with
   [`apps-script/appsscript.json`](../apps-script/appsscript.json). It limits the script to spreadsheet access only: no email, Drive or
   other Google permissions. (Google asks to *see, edit, create and delete* spreadsheets because its spreadsheet service needs that
   to open a sheet by ID; the script itself only reads.) Put this file **only** in the stats project, never in another script's project.
4. **Total registrations (one cell).** In `CONFIG.TOTAL_CELL`, paste the ID of the spreadsheet that holds the
   event's total, and check the tab name and cell. The template is set to tab **`Final Registration`**, cell **`I8`**.
   Only that one cell is read. It must hold a whole number, such as a `COUNTA` or `SUM` formula.
   You can connect just this first: the website then shows the total, and the competition and trimester sections
   say *Not reported yet* until their sheets are connected.
5. **Trimester chart (one summary table).** In `CONFIG.TRIMESTER_TABLE`, paste the same spreadsheet ID and check the
   tab name and `range`. The template is set to tab **`Final Registration`**, columns **`L:M`**. The table needs a header
   cell reading **`Trimester`** with the counts in the column to its right, then twelve rows `1st` … `12th` in order:

   | Trimester | Count |
   |---|---|
   | 1st | 0 |
   | 2nd | 3 |
   | … | … |
   | 12th | 0 |

   The script finds the header anywhere inside `range`, so the table can move up or down. Only the 12 counts are read
   out; an empty count is read as 0. When this is set it replaces the trimester counting from `SOURCES`.
6. **Segment cards (one summary table).** In `CONFIG.COMPETITION_TABLE`, paste the same spreadsheet ID and check the
   tab name and `range`. The template is set to tab **`Final Registration`**, columns **`I:J`** (under the total).
   The table needs a header cell reading **`Segment`**
   (or `Competition`) with the counts in the column to its right, then one row per segment, in any order:

   | Segment | Count |
   |---|---|
   | Rob Kicks | 5 |
   | Line Follower Robot | 3 |
   | Nano Bot Warzone | 4 |
   | VLSI Champs | 2 |
   | MATLAB: Simulate & Innovate | 9 |
   | Circuit Master | 6 |
   | Frame & Focus | 11 |

   Rows are recognised by name, so the official title or the category both work (*Rob Kicks* or *Soccer Bot*). The table
   ends at the first empty row or a **Total** row. A segment you leave out shows *Not reported yet*. Typical formulas for
   the counts: `=COUNTA('Form Responses 1'!A2:A)` (responses in another tab of the same file) or
   `=COUNTA(IMPORTRANGE("<form responses sheet URL>", "Form Responses 1!A2:A"))` (another file; click **Allow access** once).
   The card says *teams* or *participants* per `unit` in `js/config.js`, so count one row per team for team segments.
7. Edit the `CONFIG.SOURCES` block at the top of `Code.gs` (one entry per competition sheet; an entry left with
   `PASTE_SPREADSHEET_ID_HERE` is simply skipped and shown as *Not reported yet*):
   - **One sheet per competition** (the default template): fill in `spreadsheetId` (and `sheetName` if needed) for each of the seven entries.
     Each entry is labelled with its official title — e.g. *Circuit Master (Circuit Solving)* uses the internal id `circuit-design`.
   - **One combined sheet** with a "Competition" column: delete the seven entries and use the commented *Layout B* example.
   - Adjust `trimesterColumns` / `idColumns` to your header names. They are case-insensitive regular expressions, so
     `'trimester'` matches `Trimester`, `Member 1 Trimester`, `Member 2 Trimester`… and each member counts as one student.

   > Keep real spreadsheet IDs **in the Apps Script editor, not in this repository.**

### 1.3 Check it before publishing

1. Choose the function **`debugRun`** → **Run**. Approve the permission prompt (spreadsheet access; the script only reads).
2. Open **Execution log**. For every source you'll see which headers matched and how many registrations/students were counted — headers and numbers only, never row data.
3. Read any `WARNING:` lines (e.g. *no trimester column matched*) and fix the header patterns. Re-run until the numbers match the sheets.

### 1.4 Deploy

1. **Deploy → New deployment** → ⚙ **Web app**.
2. **Execute as: Me** · **Who has access: Anyone**.
3. **Deploy**, then copy the **Web app URL** (ends in `/exec`).
4. Open that URL in a browser. You should see JSON like
   `{"ok":true,"version":1,"total":123,"trimesters":[…],"competitions":{…},"updatedAt":"…"}` — and no personal data.

> If your organisation's Google Workspace forbids **Anyone**, deploy from a personal Google account that has Viewer access to the sheets.
>
> **Changed `Code.gs` later?** The URL keeps serving the old version until you do **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**.

### 1.5 Point the website at it

In [`js/config.js`](../js/config.js):

```js
DATA_URL: 'https://script.google.com/macros/s/XXXXXXXX/exec',
```

The URL is public by design (it only returns totals), so it is fine to commit.
Reload the page: the amber *Preview data* banner disappears and the real total appears.

## 2 · The poster

The official poster is `assets/poster.jpg` (2000 × 1125) with a 1200 px copy, `assets/poster-1200.jpg`, that phones download instead.
To replace it, overwrite **both** files (keep the names). If the image ever fails to load, a matching placeholder is shown.

## 3 · Publish a public link

### Option A — GitHub Pages (free; same setup as the information site)

1. **Make the repository public**: *Settings → General → Danger Zone → Change visibility*. On a free GitHub plan,
   Pages only works for public repositories. Nothing here is secret: the spreadsheet IDs live only in the Apps Script
   editor, and the `/exec` URL returns nothing but totals (see "What is public" below).
2. *Settings → Pages → Build and deployment*:
   **Source:** Deploy from a branch · **Branch:** `claude/eloquent-bohr-dy78p7` · **Folder:** `/ (root)` → **Save**.
3. After about a minute the dashboard is live at
   `https://snromon27.github.io/UIU-EEE-DAY-2026---Registration-Dashboard/` (also shown in *Settings → Pages*).
   Every later commit to that branch republishes it.

GitHub Actions also runs `npm test` after every push (*Actions → Tests*). A red ✗ means something in `js/config.js`
or `apps-script/Code.gs` needs fixing; it does not stop the site from publishing.

### Option B — Netlify, Cloudflare Pages, Vercel…

It's a static site with no build step. Use build command `mkdir _site && cp -r index.html css js assets _site/` and publish directory `_site`
(this keeps `apps-script/`, `tests/` and `docs/` off the public site).

## What is public

| | |
|---|---|
| Public | everything in this repository (once it is public), the totals returned by the script, and the script's URL |
| Private | the Google Sheets and every participant detail in them; the script source/IDs (if you keep them in the Apps Script editor) |

## Keeping the numbers honest — definitions

- **Total registrations** = the number in `TOTAL_CELL` (e.g. *Final Registration* → `I8`) when it is set. Otherwise it is the sum of the seven competition counts: one per **team** (team competitions) or per **participant** (individual competitions), so one person in two competitions adds two registrations.
- **Each segment card** shows only that segment's count (teams or participants). Its bar is relative to the most popular segment.
- **Trimester chart** = the 12 counts of `TRIMESTER_TABLE` when it is set. Otherwise, every student named in the trimester column(s). If you configure `idColumns`, a student in several competitions is counted **once**; otherwise each appearance counts.
- Rows that are completely blank are ignored; rows whose trimester isn't a number 1–12 still count as a registration but not in the trimester chart.
- Whether a competition counts *teams* or *participants* is set per competition in `js/config.js` (`unit`): Rob Kicks, Line Follower Robot, Nano Bot Warzone, VLSI Champs and MATLAB: Simulate & Innovate are **team** competitions; Circuit Master and Frame & Focus are **individual** (participants).
- Official titles (*Rob Kicks*, *Circuit Master*…), the display order, the prize pool (`PRIZE_POOL`) and the number of competitions shown under the total and on the prize card (`COMPETITION_COUNT`, 6) are also set in `js/config.js`.
  Rename titles freely, but don't change an `id` — it links the card to the script's counts.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Page still shows *Preview data* | `DATA_URL` in `js/config.js` is empty, or the page URL has `?demo` |
| Red/amber *Can't load the latest numbers* | The `/exec` URL is wrong, the deployment isn't **Anyone**, or the script errored — open the URL directly; `{"ok":false}` means check **Executions** in Apps Script |
| Browser console shows a CORS error | Deployment access isn't **Anyone**, or you're using the `/dev` URL instead of `/exec` |
| A competition shows `—` / *Not reported yet* | Its sheet isn't connected yet (`spreadsheetId` still `PASTE_…`), or the ids in `Code.gs` and `js/config.js` differ (`npm test` checks this) |
| Script returns `{"ok":false}` after setting `TOTAL_CELL` | Run `debugRun`: it says if the tab name is wrong, the cell is empty or not a whole number, or the number is implausibly large (wrong cell) |
| Script returns `{"ok":false}` after setting `TRIMESTER_TABLE` | Run `debugRun`: it says if the tab name or `range` is wrong, no `Trimester` header was found, the rows aren't 1st–12th in order, or a count isn't a whole number |
| Segment cards say *Not reported yet* after setting `COMPETITION_TABLE` | Run `debugRun`: a `WARNING:` line says if no `Segment` header was found, a row isn't one of the seven segment names, a segment is listed twice, or a count isn't a whole number |
| Trimester chart is all zeros | No trimester header matched — run `debugRun` and read the warnings |
| New registrations appear after ~1 minute | Normal: the script caches for 20 s and the page polls every 30 s (`CACHE_SECONDS`, `REFRESH_SECONDS`) |
